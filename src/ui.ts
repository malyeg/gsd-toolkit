// src/ui.ts — the UI quality gates (port of lib/ui.sh; see docs/ui-quality-plan.md
// and docs/plan-ui-check.md). One definition for gsdt-flow-next, the guard,
// finishGates, gsdt-doctor and gsdt-ui; `uiGate` is the ONE answer to "which UI
// step is open". The bash file stays while unported commands source it
// (tests/ts/p4-ui.test.ts runs both side by side).
//
// Conventions: see the top of src/common.ts. Functions return the strings the
// bash functions printed, WITHOUT the newline `$( )` would strip. A bash
// function that printed lines of a list returns string[] (one entry per line).
// `uiFinishGate` returns the stderr text instead of printing it.
//
// Bash quirks kept on purpose:
//  - uiField/uiFm read the FIRST `key:` line, even when its value is empty;
//    only trailing whitespace is dropped (flow-next's fm() drops all of it);
//  - uiLookState compares answer text by BYTE length (`LC_ALL=C awk length`);
//  - awk's `==` on two numeric-looking strings is numeric (lookKeys widths).
import { inspectReview, ownersWord, reviewRequired, settledText } from './design-review.ts';
import { designPutOffDigest, newOnSheet, putOffDigest } from './ui-loop.ts';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WIN, relUnder } from './spawn.ts';
import { base, commandOnPath, confGet, findMain, git, isDir, isExec, isFile, lf, phaseDir, plansHash, run, SCREEN_CHANGES, SCREENS_NO, screensNo, type ScreensNo, type Gate } from './common.ts';
import { domainHashFile, domainToday, fileKey, gitIgnored } from './domain.ts';
import { frontmatterValues } from './planning.ts';
// accept.ts imports ui.ts too: codexMcpNames is only called inside a function, so the cycle is safe
import { galleryIsCurrent, galleryPicturesSame } from './gallery.ts';
import { CHANGES_LOST, uiChanged, uiChangesProblem } from './ui-changes.ts';
import { codexMcpNames } from './accept.ts';

export const UI_STUB = '<!-- gsd:design-stub';
/** GSD_UI_WIDTHS (read by bin/gsdt-ui) */
export const UI_WIDTHS = '375 768 1440';
/** GSD_UI_RULES — `R<n>|<rule>` lines, no trailing newline */
export const UI_RULES = `R1|One main focus per screen
R2|The main button is on the first screen, never covered
R3|More than ~12 items → search, filters or tabs
R4|One alignment system per page
R5|Consistent title casing
R6|Header and footer are lighter than the content
R7|No large empty areas; cards in a row have equal structure
R8|Images: same shape and treatment; no blank or near-empty images
R9|Nothing wraps alone onto its own row at any size
R10|Matches the chosen sketch: same sections, same order`;
/** `E<n>|<rule>` lines — the ease rules a walked job is held against (docs/plan-ux.md) */
export const UX_RULES = `E1|A first-time user finds each next action without help
E2|Plain words the user would say; no inside or tech terms
E3|Every action shows a result the user can see
E4|An error says what is wrong and how to fix it, and keeps what was typed
E5|Asks only what the job needs: no extra fields, steps or choices
E6|The user can go back, cancel or undo at every step; a wrong click loses nothing
E7|Mistakes are stopped before they happen: pick instead of type; what cannot work is not offered
E8|The same thing has the same name, look and place on every screen
E9|A wait shows that something is happening`;
/** the step verbs of a task (`- <verb>: <what>`); every verb but `see` is an action */
export const TASK_VERBS = ['click', 'fill', 'select', 'press', 'see'];
/** the widths a task is walked at when it has no `at:` line */
export const TASK_WIDTHS = [375, 1440];

// ── small helpers ───────────────────────────────────────────────────────────

const SP = '[ \\t\\n\\r\\f\\v]'; // [[:space:]]
const TRAIL_SP = new RegExp(`${SP}+$`);

function readText(p: string): string | null {
  try {
    return lf(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}
/** The lines sed/awk would see: split on \n, no phantom last record. */
function lines(text: string): string[] {
  const l = text.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
}
/** `sed -n '/^---$/,/^---$/p'` — the lines inside every --- … --- range (a later pair starts a new range) */
function dashRanges(ls: string[]): string[] {
  const out: string[] = [];
  let inRange = false;
  for (const line of ls) {
    if (!inRange) {
      if (line === '---') {
        inRange = true;
        out.push(line);
      }
    } else {
      out.push(line);
      if (line === '---') inRange = false;
    }
  }
  return out;
}
/** `sed -n -E "s/^KEY:[[:space:]]*//p"` over lines — every match, value after the prefix */
function keyMatches(ls: string[], key: string): string[] {
  const re = new RegExp(`^${key}:${SP}*`);
  const out: string[] = [];
  for (const l of ls) {
    const m = re.exec(l);
    if (m) out.push(l.slice(m[0].length));
  }
  return out;
}
/** `sort` of directory entries for `dir/*` (dotfiles skipped), byte order */
function globDir(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((n) => !n.startsWith('.'))
      .sort();
  } catch {
    return [];
  }
}
/** awk's `a == b`: numeric when both look like numbers, else string */
export function awkEq(a: string, b: string): boolean {
  const num = /^[ \t]*[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?[ \t]*$/;
  if (num.test(a) && num.test(b)) return Number(a) === Number(b);
  return a === b;
}
/** awk -F' [|] ' split */
function splitPipe(s: string): string[] {
  return s.split(' | ');
}

/** the widths of UI_WIDTHS as numbers */
const SIZES_W: number[] = UI_WIDTHS.split(' ').map(Number);

// ── gates, design, layout ───────────────────────────────────────────────────

/** The visual review follows the capture, so unchanged screenshots keep their review. */
export function uiReviewProblem(pdir: string, p: string, check: CheckState): string {
  const review = `${pdir}/${p}-UI-REVIEW.md`;
  if (!isFile(review)) return 'the visual review has not been done';
  if (check !== 'passed') return '';
  const capture = uiFm(`${pdir}/${p}-UI-CHECK.md`, 'capture');
  const reviewed = uiFm(review, 'capture');
  if (reviewed === '' && !uiFm(`${pdir}/${p}-UI-APPROVAL.md`, 'gallery') && uiApprovalState(pdir, p) === 'ok') return ''; // Legacy approved review.
  if (capture !== '' && reviewed === capture) return '';
  return reviewed === '' ? 'the visual review does not name this capture' : 'the visual review describes older pictures';
}

/** gsd_ui_gates — any checkout → warn | strict | off */
export function uiGates(checkout: string, env?: NodeJS.ProcessEnv): 'warn' | 'strict' | 'off' {
  let v = confGet(findMain(checkout, env), 'ui_gates');
  if (v === '') v = confGet(checkout, 'ui_gates');
  return v === 'strict' || v === 'off' ? v : 'warn';
}

/** gsd_ui_design_file */
export function uiDesignFile(checkout: string): string {
  return `${checkout}/.planning/design/DESIGN.md`;
}

/**
 * The design system's state. The look is chosen by eye before it is written down: `style:` in
 * DESIGN.md names a /gsd-sketch folder with three style options and a winner (or says
 * `existing <where>` for a look the project already has). The style states come before `stub`:
 * the user picks first, then the file is filled from the winner. A DESIGN.md with no `style:` line
 * at all is from before 0.18.0 and is judged as it was: stub or ok.
 */
export type DesignState = 'missing' | 'nostyle' | 'badstyle' | 'fewstyles' | 'nowinner' | 'stub' | 'ok';

/** how many style options the user chooses from */
export const UI_STYLE_OPTIONS = 3;

/** gsd_ui_design_state */
export function uiDesignState(checkout: string): DesignState {
  const t = readText(uiDesignFile(checkout));
  if (t === null) return isFile(uiDesignFile(checkout)) ? 'ok' : 'missing'; // unreadable file: grep fails → ok in bash
  const style = uiDesignKey(checkout, 'style');
  if (style !== null && !/^existing(\s|$)/.test(style)) {
    if (style === '') return 'nostyle';
    if (!isDir(`${checkout}/${style}`)) return 'badstyle';
    if (uiSketchVariants(`${checkout}/${style}`) < UI_STYLE_OPTIONS) return 'fewstyles';
    if (uiWinner(`${checkout}/${style}`) === '') return 'nowinner';
  }
  return t.includes(UI_STUB) ? 'stub' : 'ok';
}

/** The value of the first `key:` line of DESIGN.md; '' = the line is empty, null = there is no such line (or no file). */
export function uiDesignKey(checkout: string, key: string): string | null {
  const t = readText(uiDesignFile(checkout));
  if (t === null) return null;
  const m = keyMatches(lines(t), key);
  return m.length > 0 ? (m[0] as string).replace(TRAIL_SP, '') : null;
}

/** What is open in the design system, in words, for a message that starts "DESIGN.md is …". */
export function uiDesignWhat(state: DesignState): string {
  switch (state) {
    case 'nostyle':
      return `without a chosen style (style: is empty — the user picks one of ${UI_STYLE_OPTIONS} built style options first)`;
    case 'badstyle':
      return 'naming a style sketch that is not there (style:)';
    case 'fewstyles':
      return `short of ${UI_STYLE_OPTIONS} style options in its style sketch`;
    case 'nowinner':
      return 'waiting for the user to pick one of the style options';
    case 'stub':
      return 'not filled yet (still the stub)';
    default:
      return state;
  }
}

/** The variants a /gsd-sketch folder's README lists under `## Variants` (`- **A: name** — …`). */
export function uiSketchVariants(sketchDir: string): number {
  const t = readText(`${sketchDir}/README.md`);
  if (t === null) return 0;
  let on = false;
  let n = 0;
  for (const l of lines(t)) {
    if (/^##\s/.test(l)) on = /^##\s+Variants\s*$/i.test(l);
    else if (on && /^\s*[-*]\s+\*\*[^*]+\*\*/.test(l)) n++;
  }
  return n;
}

/** gsd_ui_field — the value of the first `key: value` line ('' = none) */
export function uiField(file: string, key: string): string {
  const t = readText(file);
  if (t === null || !isFile(file)) return '';
  const m = keyMatches(lines(t), key);
  return m.length > 0 ? (m[0] as string).replace(TRAIL_SP, '') : '';
}

/** gsd_ui_winner — the winner from a sketch dir's README frontmatter ('' = none) */
export function uiWinner(sketchDir: string): string {
  const t = readText(`${sketchDir}/README.md`);
  if (t === null) return '';
  const m = keyMatches(dashRanges(lines(t)), 'winner');
  const w = (m[0] ?? '').replace(/["'\s]/g, '');
  return w === '' || w === 'null' || w === '~' || w === 'none' ? '' : w;
}

export type LayoutState = 'missing' | 'nosketch' | 'badsketch' | 'nowinner' | 'nopages' | 'skip' | 'nouser' | 'notasks' | 'badtasks' | 'ok';

/** The phase's `<P>-NN-PLAN.md` files. */
function uiPlanFiles(pdir: string, p: string): string[] {
  const re = new RegExp(`^${p.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  return globDir(pdir).filter((n) => re.test(n) && isFile(`${pdir}/${n}`));
}

function uiHasPlan(pdir: string, p: string): boolean {
  return uiPlanFiles(pdir, p).length > 0;
}

/**
 * gsd_ui_layout_state — the user and the jobs come before the sketch (docs/plan-ux.md).
 * `sketch: skip <reason>` drops only the sketch states (nosketch, badsketch, nowinner): the user,
 * the jobs and the pages are still asked for, and a complete file says `skip`. A skip file of a
 * phase already past the layout step (a UI-SPEC or a plan is there) is judged as it always was:
 * `skip` at once, whatever else it holds — an old file never fails.
 */
export function uiLayoutState(checkout: string, pdir: string, p: string): LayoutState {
  const f = `${pdir}/${p}-LAYOUT.md`;
  if (!isFile(f)) return 'missing';
  const s = uiField(f, 'sketch');
  const skip = s === 'skip' || new RegExp(`^skip${SP}`).test(s);
  if (skip && (isFile(`${pdir}/${p}-UI-SPEC.md`) || uiHasPlan(pdir, p))) return 'skip';
  const t = uiTasks(f);
  if (uiField(f, 'user') === '') return 'nouser';
  if (t.none === '' && t.tasks.length === 0) return 'notasks';
  if (!skip) {
    if (s === '') return 'nosketch';
    if (!isDir(`${checkout}/${s}`)) return 'badsketch';
    if (uiWinner(`${checkout}/${s}`) === '') return 'nowinner';
  }
  if (uiField(f, 'pages') === '') return 'nopages';
  if (t.problems.length > 0) return 'badtasks';
  return skip ? 'skip' : 'ok';
}

// ── the user's yes to the screens, before the plan (<P>-UI-AGREED.md) ──────

/** missing → ignored → changed → ok; `nospec` = no <P>-UI-SPEC.md, nothing to agree */
export type AgreeState = 'nospec' | 'missing' | 'ignored' | 'changed' | 'ok';

/** the state of the record of the user's yes to the screens of <P>-UI-SPEC.md */
export function uiAgreeState(checkout: string, pdir: string, p: string): AgreeState {
  const spec = `${pdir}/${p}-UI-SPEC.md`;
  const rec = `${pdir}/${p}-UI-AGREED.md`;
  if (!isFile(spec)) return 'nospec';
  if (!isFile(rec)) return 'missing';
  if (gitIgnored(checkout, rec)) return 'ignored';
  const h = fileKey(rec, 'spec');
  return h !== '' && h === domainHashFile(spec) && fileKey(rec, 'later') === designPutOffDigest(pdir, p) ? 'ok' : 'changed';
}

/** the plans that change the agreed screens, and what they change: the part about it (a table without its task numbers, else its words).
    A plan without that part (gsd-core): only the revision it departs from; a new change departs from the one agreed last. Never the whole plan: a ticked task is no change of a screen. */
function uiPlanChanges(pdir: string, p: string): { name: string; from: string; marked: boolean; what: string; /** the rows with the word whether anybody asked for them */ said: string }[] {
  return uiPlanFiles(pdir, p).flatMap((name) => {
    const text = lf(readText(`${pdir}/${name}`) ?? '');
    const metadata = frontmatterValues(lines(text));
    const from = metadata.get('ui_deviation_from');
    if (from === undefined) return [];
    const part = text.split(`\n${SCREEN_CHANGES}\n`)[1]?.split(/^(?:## |<)/m)[0]?.trim() ?? '';
    const table = part.split('\n').filter((l) => l.startsWith('|')), rows = table.slice(2), task = /^\|\s*Task\s*\|/i.test(table[0] ?? ''), marks = /\|\s*Asked for\s*\|\s*$/i.test(table[0] ?? '');
    const row = (l: string): string => (task ? l.replace(/^\|\s*[\d.]*\s*\|/, '') : l), what = (ls: string[]): string => (rows.length > 0 ? ls.map(row).join('\n') : part || from);
    // the mark in the plan itself: phases from before the agreement named the changes
    return [{ name, from, marked: metadata.get('ui_deviation_resolved') === 'true', what: what(marks ? rows.map((l) => l.replace(/\|[^|]*\|\s*$/, '|')) : rows), said: what(marks ? rows.map((l) => l.replace(/\|\s*\|\s*$/, '|')) : rows) }];
  });
}
/** the plan files that change the agreed screens */
export const uiChangingPlans = (pdir: string, p: string): string[] => uiPlanChanges(pdir, p).filter((x) => !x.marked).map((x) => x.name);
/** each change a plan names, for the question: what was agreed, and what the plan does; '' = none is named in a part of its own */
export function uiPlanChangeWords(pdir: string, p: string): string {
  const flat = (t: string): string => t.replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
  const all = uiPlanChanges(pdir, p).filter((x) => !x.marked && x.what !== x.from).flatMap((x) => x.said.split('\n')).map((l) => flat(l.replace(/\s*\|\s*$/, ''))).filter((l) => l !== '');
  return all.length === 0 ? '' : `Ask about each change (agreed | this plan): ${all.map((l, i) => `(${i + 1}) ${l}`).join('; ')}. Say which of them nobody asked for, and recommend to leave those out. `;
}
/** the owner's no to exactly what the plans change now ('' = none): asked again, it is said */
export function uiSaidNo(pdir: string, p: string): string {
  const now = uiPlanChangesDigest(pdir, p);
  return now === '' ? '' : (screensNo(pdir, p).filter((x) => x.changes === now && x.by !== DESIGN_NO).at(-1)?.by ?? '');
}
export const DESIGN_NO = 'the design review';
/** how often the design review may send a plan back before the owner decides; the owner's own no starts the count again */
export const DESIGN_NO_LIMIT = 2;
export function designNoRounds(pdir: string, p: string, ids: string[] = []): number {
  const all = screensNo(pdir, p), own = all.map((x) => x.by !== DESIGN_NO).lastIndexOf(true), rounds = all.slice(own + 1);
  // findings that waited for their groups: each has its own rounds, at another time
  return ids.length === 0 ? rounds.length : Math.max(...ids.map((id) => rounds.filter((x) => noIsAbout(x, [id])).length));
}
/** does this no hold each of these findings of the design review? */
export const noIsAbout = (no: ScreensNo | undefined, ids: string[]): boolean => no !== undefined && ids.every((id) => no.items.some((x) => x.text.startsWith(`${id}, `)));
/** the design review's no to these very plans stands already: killed between its writes, it is finished, and is no new round */
export function designNoHalf(pdir: string, p: string): boolean {
  const last = screensNo(pdir, p).at(-1);
  return last !== undefined && last.by === DESIGN_NO && last.plans === plansHash(pdir, p);
}
/** <P>-UI-NO.md with one no more; the same no about the same plans is one. `due`: a finding whose group has its turn, so no yes to the change settles it */
export function uiNoText(pdir: string, n: string, p: string, by: string, items: string[], due = false): string {
  const file = `${pdir}/${p}-${SCREENS_NO}`, all = screensNo(pdir, p), last = all.at(-1), plans = plansHash(pdir, p);
  const was = isFile(file) ? lf(readText(file) ?? '') : `# Phase ${n}: a change of the agreed screens that goes back to the planner\n\nWritten by gsdt-ui agree. While the plans are still the ones a no is about, the planner has it as a finding and nothing is built.\n`;
  if (last !== undefined && last.by === by && last.plans === plans && (!due || items.every((x) => last.items.some((y) => y.text === x)))) return was;
  const from = 201 + all.reduce((s, x) => s + x.items.length, 0);
  return `${was}\n## No ${all.length + 1}, ${domainToday()}\n\nby: ${by}\nplans: ${plans}\nchanges: ${due ? '' : uiPlanChangesDigest(pdir, p)}\n\n${items.map((x, i) => `- F${from + i}: ${x}`).join('\n')}\n`;
}
/** What the plans change in the agreed screens, as one hash; '' = nothing. <P>-UI-AGREED.md keeps it: the yes is for these changes, and nobody writes it into a plan. */
export function uiPlanChangesDigest(pdir: string, p: string): string {
  const all = uiPlanChanges(pdir, p).filter((x) => !x.marked).map((x) => x.what);
  return all.length === 0 ? '' : createHash('sha256').update(JSON.stringify(all)).digest('hex');
}
/** A plan names the agreed revision that its change of the screens departs from. Settled: the owner agreed to exactly these changes. `agreeing`: that yes is being written now. */
export function uiPlanDeviationProblem(pdir: string, p: string, agreeing = false): string {
  const revision = domainHashFile(`${pdir}/${p}-UI-SPEC.md`);
  const settled = fileKey(`${pdir}/${p}-UI-AGREED.md`, 'changes') === uiPlanChangesDigest(pdir, p);
  for (const x of uiPlanChanges(pdir, p)) {
    if (!/^[0-9a-f]{64}$/.test(x.from)) return `${x.name} has an invalid ui_deviation_from value — use the spec hash from ${p}-UI-AGREED.md`;
    if (settled && !x.marked) continue;
    if (revision === '' || x.from === revision || (!x.marked && !agreeing)) {
      return `${x.name} proposes a material change to the agreed screens — reconcile ${p}-UI-SPEC.md with the plan and its acceptance criteria`;
    }
  }
  return '';
}

/**
 * Require agreement before planning and keep an existing agreement tied to the current UI spec.
 * Older planned phases without an agreement retain their existing flow.
 */
export function uiAgree(checkout: string, pdir: string, p: string, existingOnly = false): { open: boolean; state: AgreeState | 'deviation'; why: string } {
  const state = uiAgreeState(checkout, pdir, p);
  const deviation = uiPlanDeviationProblem(pdir, p);
  if (deviation) return { open: true, state: 'deviation', why: deviation };
  const recorded = isFile(`${pdir}/${p}-UI-AGREED.md`);
  if (state === 'ok' || (!recorded && (existingOnly || uiHasPlan(pdir, p)))) return { open: false, state, why: '' };
  if (state === 'nospec') {
    if (recorded) return { open: true, state, why: `${p}-UI-AGREED.md exists but ${p}-UI-SPEC.md is missing — restore or update the UI-SPEC first` };
    if (uiScreensAnswer(pdir, p) !== 'yes') return { open: false, state, why: '' };
    return { open: true, state, why: `the phase has screens (${p}-SCREENS.md) and no ${p}-UI-SPEC.md yet: /gsd-ui-phase first (gsdt-flow-next names the design-system and layout steps before it), then gsdt-ui agree` };
  }
  const specRel = `${relUnder(checkout, pdir)}/${p}-UI-SPEC.md`;
  const recRel = `${relUnder(checkout, pdir)}/${p}-UI-AGREED.md`;
  let why = `no ${p}-UI-AGREED.md: the user has not agreed the screens yet`;
  if (state === 'ignored') why = `${p}-UI-AGREED.md is git-ignored: it counts for nothing, it would be lost with the worktree`;
  else if (state === 'changed' && fileKey(`${pdir}/${p}-UI-AGREED.md`, 'spec') === domainHashFile(`${pdir}/${p}-UI-SPEC.md`)) why = `the findings put off in ${p}-DESIGN-REVIEW.md changed after the user agreed the screens: show them, and record the answer`;
  else if (state === 'changed') why = `${p}-UI-SPEC.md changed after the user agreed it: show what changed (git diff $(git log -1 --format=%h -- ${recRel}) -- ${specRel}) and record authorization for the revision`;
  return { open: true, state, why };
}

/** the text of <P>-UI-AGREED.md */
export function uiAgreeText(n: string, p: string, specHash: string, by: string, later = '', changes = ''): string {
  return `spec: ${specHash}\n${later && `later: ${later}\n`}${changes && `changes: ${changes}\n`}by: ${by}\ndate: ${domainToday()}\n\n# Phase ${n}: the screens are agreed\n\nThis record covers the screens described in this revision of ${p}-UI-SPEC.md.\n`;
}

// ── does the phase have screens? (<P>-SCREENS.md) ───────────────────────────

/** the answer `gsdt-ui screens` recorded: 'yes' | 'no' | '' (none) */
export function uiScreensAnswer(pdir: string, p: string): 'yes' | 'no' | '' {
  const v = fileKey(`${pdir}/${p}-SCREENS.md`, 'screens').toLowerCase();
  return v === 'yes' || v === 'no' ? v : '';
}

/** the text of <P>-SCREENS.md */
export function uiScreensText(n: string, answer: 'yes' | 'no', by: string): string {
  return `screens: ${answer}\nby: ${by}\ndate: ${domainToday()}\n\n# Phase ${n}: does it have screens?\n\n${answer === 'yes' ? 'Yes' : 'No'}. gsdt-flow-next reads this answer when it is given no --ui or --no-ui.\n`;
}

// ── the jobs of a phase: `## Sign in` and `## Tasks` in <P>-LAYOUT.md ─────────

export interface TaskStep { verb: string; arg: string }
export interface TaskDef {
  id: string; name: string; start: string; budget: number | null; at: number[]; height?: number; steps: TaskStep[];
  /** accept mode only: the requirement a scenario tests (`req:`) */
  req?: string;
}
export interface Tasks {
  /** `## Sign in` — run once before the pages and the tasks (null = none) */
  signin: TaskDef | null;
  tasks: TaskDef[];
  /** the reason of a `tasks: none <reason>` line ('' = no such line) */
  none: string;
  /** why the jobs cannot be walked as written, one line each */
  problems: string[];
}

/** the number of actions in a task: every step but `see` */
export function taskActions(t: TaskDef): number {
  return t.steps.filter((x) => x.verb !== 'see').length;
}

/** the jobs written in a LAYOUT (or a `gsdt-ui walk` file). Lines inside an HTML comment are skipped. */
export function uiTasks(file: string): Tasks {
  const text = readText(file);
  if (text === null || !isFile(file)) return { signin: null, tasks: [], none: '', problems: [] };
  return uiTasksText(text);
}

/**
 * The jobs of a text. `accept` = the owner test's scenarios (docs/plan-acceptance.md §2): headings
 * `### A<n>: <name>` from the first line on (or under `## Scenarios`), a `req:` line, no `budget:`
 * (one is ignored, never checked), no `at:` (the caller gives the one width), no `## Sign in` and no
 * `{env:NAME}` (the reviewer never signs in), and a scenario of `see:` steps only is fine. The
 * LAYOUT's own rules (a budget for every job, an action in every job) do not loosen: they hold
 * whenever `accept` is not set.
 */
export function uiTasksText(text: string, opts: { accept?: boolean } = {}): Tasks {
  const out: Tasks = { signin: null, tasks: [], none: '', problems: [] };
  const accept = opts.accept === true;
  const bad = (m: string): void => void out.problems.push(m);
  const widths = SIZES_W;
  let section: '' | 'signin' | 'tasks' = accept ? 'tasks' : '';
  let cur: TaskDef | null = null;
  let comment = false;
  for (const raw of lines(text)) {
    // an HTML comment may hold examples: nothing inside one counts, the text around it does
    let l0 = raw;
    if (comment) {
      const e = l0.indexOf('-->');
      if (e < 0) continue;
      l0 = l0.slice(e + 3);
      comment = false;
    }
    for (;;) {
      const a = l0.indexOf('<!--');
      if (a < 0) break;
      const e = l0.indexOf('-->', a + 4);
      if (e < 0) {
        l0 = l0.slice(0, a);
        comment = true;
        break;
      }
      l0 = l0.slice(0, a) + l0.slice(e + 3);
    }
    const l = l0.replace(TRAIL_SP, '');
    const none = accept ? null : /^tasks:[ \t]*none(?:[ \t]+(.*))?$/.exec(l);
    if (none) {
      out.none = (none[1] ?? '').trim();
      if (out.none === '') bad('tasks: none needs a reason (tasks: none <why these screens have no job>)');
      continue;
    }
    if (/^## /.test(l)) {
      const h = l.slice(3).trim().toLowerCase();
      cur = null;
      if (accept) {
        if (h === 'sign in') bad('a scenario answer has no ## Sign in: the toolkit signs in before the walk');
        section = h === 'scenarios' || h === 'tasks' ? 'tasks' : '';
        continue;
      }
      section = h === 'sign in' ? 'signin' : h === 'tasks' ? 'tasks' : '';
      if (section === 'signin') {
        if (out.signin !== null) bad('two ## Sign in sections');
        cur = { id: 'sign-in', name: 'Sign in', start: '', budget: null, at: [], steps: [] };
        out.signin = cur;
      }
      continue;
    }
    if (section === '') continue;
    if (/^### /.test(l)) {
      if (section !== 'tasks') continue; // a sub-heading inside ## Sign in changes nothing
      cur = null;
      const m = (accept ? /^### (A[0-9]+):[ \t]*(.*)$/ : /^### (T[0-9]+):[ \t]*(.*)$/).exec(l);
      if (!m || (m[2] as string) === '') {
        bad(accept ? `a scenario heading must be "### A<n>: <name>": ${l}` : `a task heading must be "### T<n>: <name>": ${l}`);
        continue;
      }
      const id = m[1] as string;
      if (out.tasks.some((x) => x.id === id)) bad(accept ? `two scenarios are called ${id}` : `two tasks are called ${id}`);
      cur = { id, name: m[2] as string, start: '', budget: null, at: [], steps: [] };
      if (accept) cur.req = '';
      out.tasks.push(cur);
      continue;
    }
    if (cur === null) continue;
    const who = cur.id === 'sign-in' ? 'Sign in' : cur.id;
    const kv = (accept ? /^(start|budget|at|req):[ \t]*(.*)$/ : /^(start|budget|at|height):[ \t]*(.*)$/).exec(l);
    if (kv) {
      const v = kv[2] as string;
      if (kv[1] === 'start') cur.start = v;
      else if (accept) {
        if (kv[1] === 'req') cur.req = v.trim();
      } else if (kv[1] === 'height') {
        if (cur.height === undefined && /^\d+$/.test(v) && Number(v) >= 320 && Number(v) <= 1600 && who !== 'Sign in') cur.height = Number(v);
        else bad(`${who}: height: use one whole number from 320 to 1600 per task`);
      } else if (kv[1] === 'budget') {
        if (/^[0-9]+$/.test(v) && Number(v) >= 1) cur.budget = Number(v);
        else bad(`${who}: budget: must be a number of actions (1 or more), not "${v}"`);
      } else {
        for (const w of v.replace(/,/g, ' ').split(/[ \t]+/).filter((x) => x !== '')) {
          const n = Number(w.replace(/px$/, ''));
          if (widths.includes(n)) { if (!cur.at.includes(n)) cur.at.push(n); } else bad(`${who}: at: ${w} is not a width (${widths.join(', ')})`);
        }
      }
      continue;
    }
    const st = /^- ([A-Za-z]+):[ \t]*(.*)$/.exec(l);
    if (!st) continue;
    const verb = (st[1] as string).toLowerCase();
    const arg = st[2] as string;
    const n = cur.steps.length + 1;
    if (!TASK_VERBS.includes(verb)) bad(`${who} step ${n}: "${verb}" is not a step (${TASK_VERBS.join(', ')})`);
    else if (arg === '') bad(`${who} step ${n}: ${verb}: needs a name`);
    else if ((verb === 'fill' || verb === 'select') && !/[^ \t][ \t]+=[ \t]*/.test(arg)) bad(`${who} step ${n}: ${verb}: needs "<field> = <value>"`);
    else if (accept && /\{env:/.test(arg)) bad(`${who} step ${n}: no {env:…} in a scenario — you are signed in already, and nothing secret is typed`);
    cur.steps.push({ verb, arg });
  }
  const whole = (t: TaskDef, signin: boolean): void => {
    const who = signin ? 'Sign in' : t.id;
    if (t.start === '') bad(`${who} has no start: (the URL path where it begins, e.g. start: /visits)`);
    else if (!t.start.startsWith('/')) bad(`${who}: start: must be a URL path that begins with / (not "${t.start}")`);
    if (accept) {
      if (t.steps.length === 0) bad(`${who} has no step (a "- click: …", "- fill: … = …", "- select: … = …", "- press: …" or "- see: …" line)`);
      if ((t.req ?? '') === '') bad(`${who} has no req: (the requirement it tests, quoted)`);
      return;
    }
    if (taskActions(t) === 0) bad(`${who} has no action (a "- click: …", "- fill: … = …", "- select: … = …" or "- press: …" line)`);
    if (!signin) {
      if (t.budget === null && !out.problems.some((x) => x.startsWith(`${who}: budget:`))) bad(`${who} has no budget: (the number of actions the user agreed to, from the chosen sketch)`);
      if (t.at.length === 0) t.at = [...TASK_WIDTHS];
      t.at.sort((a, b) => a - b);
    }
  };
  if (out.signin !== null) whole(out.signin, true);
  for (const t of out.tasks) whole(t, false);
  return out;
}

/** gsd_ui_shots_state — missing | skip | ok */
export function uiShotsState(pdir: string, p: string): 'missing' | 'skip' | 'ok' {
  const f = `${pdir}/${p}-SHOTS.md`;
  if (!isFile(f)) return 'missing';
  return uiField(f, 'skipped') !== '' ? 'skip' : 'ok';
}

/** gsd_ui_has_screens — true when any phase has a UI-SPEC or LAYOUT */
export function uiHasScreens(checkout: string): boolean {
  const phases = `${checkout}/.planning/phases`;
  for (const d of globDir(phases)) {
    for (const f of globDir(`${phases}/${d}`)) {
      if ((f.endsWith('-UI-SPEC.md') || f.endsWith('-LAYOUT.md')) && isFile(`${phases}/${d}/${f}`)) return true;
    }
  }
  return false;
}

/** the UI frameworks whose name as a package.json dependency says the code has screens */
const UI_FRAMEWORKS = ['react', 'react-dom', 'vue', 'svelte', '@angular/core', 'next', 'nuxt', 'solid-js', 'preact', 'astro', 'react-native', 'expo'];

/**
 * Why the PROJECT has screens, in words ('' = it does not), for doctor's design-system line (T080).
 * Wider than uiHasScreens (a phase with screens): `ui_gates` set to warn or strict (gsdt-init writes
 * it when the owner says the project has screens), or a UI framework in the code. First match wins.
 */
export function uiProjectScreens(checkout: string): string {
  if (uiHasScreens(checkout)) return 'phases have screens';
  const gates = confGet(findMain(checkout), 'ui_gates');
  if (gates === 'warn' || gates === 'strict') return 'ui_gates is set';
  const dirs = [checkout];
  for (const n of globDir(`${checkout}/apps`)) dirs.push(`${checkout}/apps/${n}`);
  for (const n of globDir(`${checkout}/packages`)) dirs.push(`${checkout}/packages/${n}`);
  for (const d of dirs) {
    const t = isFile(`${d}/package.json`) ? readText(`${d}/package.json`) : null;
    if (t === null) continue;
    let pkg: Record<string, unknown>;
    try {
      pkg = JSON.parse(t) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (pkg === null || typeof pkg !== 'object') continue;
    for (const k of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const deps = pkg[k];
      if (deps === null || typeof deps !== 'object') continue;
      const found = UI_FRAMEWORKS.find((f) => Object.hasOwn(deps, f));
      if (found !== undefined) return `the code has a UI (${found})`;
    }
  }
  const pub = readText(`${checkout}/pubspec.yaml`);
  if (pub !== null && /^\s*sdk:\s*["']?flutter["']?\s*$/m.test(pub)) return 'the code has a UI (flutter)';
  return '';
}

/**
 * gsd_ui_phase_screens — true when this phase has screens: a UI-SPEC or a LAYOUT, or the answer
 * `screens: yes` recorded in <P>-SCREENS.md (as gsdt-flow-next reads it). A recorded `no` never
 * makes a phase with a UI-SPEC or a LAYOUT screenless. <P>-SCREENS.md is newer than every released
 * phase, so an older phase is judged as before.
 */
export function uiPhaseScreens(pdir: string, p: string): boolean {
  return isFile(`${pdir}/${p}-UI-SPEC.md`) || isFile(`${pdir}/${p}-LAYOUT.md`) || uiScreensAnswer(pdir, p) === 'yes';
}

// ── Playwright (files only; nothing is run) ─────────────────────────────────

/** gsd_ui_playwright — the playwright CLI ('' = none); `app` is `app:` from LAYOUT ('' = none) */
export function uiPlaywright(checkout: string, app: string): string {
  const env = process.env.GSD_PLAYWRIGHT ?? '';
  if (env !== '') return env;
  const dirs: string[] = [];
  if (app !== '') dirs.push(`${checkout}/${app}`);
  dirs.push(checkout);
  for (const n of globDir(`${checkout}/apps`)) dirs.push(`${checkout}/apps/${n}`);
  for (const n of globDir(`${checkout}/packages`)) dirs.push(`${checkout}/packages/${n}`);
  for (const d of dirs) {
    const f = `${d}/node_modules/.bin/playwright`;
    if (isFile(f) && isExec(f)) return f;
  }
  return commandOnPath('playwright') ?? '';
}

/** gsd_ui_global_root — the global npm node_modules folder ('' = none); GSD_NPM_GLOBAL_ROOT overrides */
export function uiGlobalRoot(): string {
  const o = process.env.GSD_NPM_GLOBAL_ROOT;
  if (o !== undefined) return o;
  if (commandOnPath('npm') === null) return '';
  const r = run('npm', ['root', '-g']);
  if (r.status !== 0) return '';
  const root = r.stdout.replace(/\n+$/, '');
  return isDir(root) ? root : '';
}

/** gsd_ui_playwright_installed — where a Playwright package is: project | global | null (none) */
export function uiPlaywrightInstalled(checkout: string): 'project' | 'global' | null {
  const dirs: string[] = [];
  const root = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
  if (root !== '') dirs.push(root);
  dirs.push(checkout);
  for (const n of globDir(`${checkout}/apps`)) dirs.push(`${checkout}/apps/${n}`);
  for (const n of globDir(`${checkout}/packages`)) dirs.push(`${checkout}/packages/${n}`);
  for (const d of dirs) {
    if (existsSync(`${d}/node_modules/playwright/package.json`) || existsSync(`${d}/node_modules/@playwright/test/package.json`)) return 'project';
  }
  const g = uiGlobalRoot();
  if (g !== '' && (existsSync(`${g}/playwright/package.json`) || existsSync(`${g}/@playwright/test/package.json`))) return 'global';
  return null;
}

// ── the rendered-page check (gsdt-ui check / look / approve) ────────────────

/** `<letter><n>|<rule>` lines from DESIGN.md (`- R<n>: …`), else the defaults */
function designRules(checkout: string, letter: string, defaults: string): string[] {
  const t = readText(uiDesignFile(checkout));
  const out: string[] = [];
  if (t !== null) {
    const re = new RegExp(`^- (${letter}[0-9]+):${SP}*([^\\n]*[^ \\t\\n\\r\\f\\v])${SP}*$`);
    for (const l of lines(t)) {
      const m = re.exec(l);
      if (m) out.push(`${m[1]}|${m[2]}`);
    }
  }
  return out.length > 0 ? out : defaults.split('\n');
}

/** gsd_ui_rules — `R<n>|<rule>` lines: the project's (DESIGN.md `- R<n>: …`), else the defaults */
export function uiRules(checkout: string): string[] {
  return designRules(checkout, 'R', UI_RULES);
}

/** `E<n>|<rule>` lines — the ease rules: the project's (DESIGN.md `- E<n>: …`), else the defaults */
export function uxRules(checkout: string): string[] {
  return designRules(checkout, 'E', UX_RULES);
}

/** gsd_ui_fm — the value of `key` in the file's frontmatter */
export function uiFm(file: string, key: string): string {
  const t = readText(file);
  if (t === null) return '';
  const m = keyMatches(dashRanges(lines(t)), key);
  return m.length > 0 ? (m[0] as string).replace(TRAIL_SP, '') : '';
}

/** gsd_ui_fields — the value of EVERY `key: value` line (trailing blanks dropped, empty ones skipped) */
export function uiFields(file: string, key: string): string[] {
  const t = readText(file);
  if (t === null || !isFile(file)) return [];
  return keyMatches(lines(t), key)
    .map((v) => v.replace(TRAIL_SP, ''))
    .filter((v) => v !== '');
}

/** gsd_ui_page_hash — 6 hex (git's blob hash of the page path); picture names carry it */
export function uiPageHash(page: string): string {
  const data = Buffer.from(page, 'utf8');
  return createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex').slice(0, 6);
}

/** gsd_ui_min_font — ui_min_font (8–32), default 12 */
export function uiMinFont(checkout: string, env?: NodeJS.ProcessEnv): number {
  let v = confGet(findMain(checkout, env), 'ui_min_font');
  if (v === '') v = confGet(checkout, 'ui_min_font');
  if (v === '' || /[^0-9]/.test(v)) return 12;
  const n = BigInt.asIntN(64, BigInt(v)); // bash `$((10#$v))` wraps at 64 bits
  return n >= 8n && n <= 32n ? Number(n) : 12;
}

/**
 * The settings of .gsd.conf that no screen, picture, test or build depends on, by their full names.
 * A phase that takes in a newer base with only such lines keeps its checks. Never a pattern: a new
 * key counts by itself until somebody has looked at who reads it. In doubt it is not here (who
 * reviews, which model).
 */
const CONF_APART = new Set([
  'planner', 'study', 'start_mode', 'batch_finish', // how the work is planned and started
  'session_name', 'session_prefix', 'remote_control', 'compact_at', 'experimental_memory', // the session itself
  'flow_since', 'flow_skip', 'planning_size', 'planning_max_kib', 'phase_files', // reports about .planning/
  'full_run', 'full_run_limit', // how often a full test run may start
  'film', // is there a video at all; a film has its own state for it
  'foreman_model', 'foreman_files', 'foreman_hosts', 'foreman_check', 'foreman_until', 'foreman_job_minutes', 'foreman_silent_minutes', // read from the main checkout only
  'tracker', 'tracker_command', 'tracker_profile', 'tracker_status_start', 'tracker_status_finish', 'tracker_list', // gsdt-tracker only
]);

/** The text of a .gsd.conf without the lines of CONF_APART; null = a line in it is no `key = value`, comment or empty line. */
export function confScreens(text: string): string | null {
  const kept: string[] = [];
  const all = text.split('\n');
  if (all[all.length - 1] === '') all.pop();
  for (const l of all) {
    const key = /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)[ \t]*=/.exec(l)?.[1];
    if (key === undefined && !/^[ \t]*(#.*)?\r?$/.test(l)) return null;
    if (key === undefined || !CONF_APART.has(key)) kept.push(l);
  }
  return kept.map((l) => `${l}\n`).join('');
}

/**
 * Puts the short .gsd.conf (confScreens) into the index that `env` names, in place of the whole one.
 * Only for a throwaway index with a throwaway object folder. Whatever is not a plain readable file
 * stays whole: then every change in it counts. The one place for it: uiCodeState and commitCode share it.
 */
export function shortConfIn(repo: string, env: NodeJS.ProcessEnv): void {
  // exactly one entry with exactly this name: a folder called .gsd.conf has other ones
  const at = /^(100[0-7]{3}) ([0-9a-f]+) 0\t\.gsd\.conf\0$/.exec(git(repo, ['ls-files', '-s', '-z', '--full-name', '--', ':(top,literal).gsd.conf'], { env }).stdout);
  if (at === null) return;
  // a filter or another encoding: git holds other words than the file that is read. `-a` names only what is set, so a
  // filter called "unset" is seen too; `--cached`: the attributes of this very index
  const attr = git(repo, ['check-attr', '--cached', '-z', '-a', '--', '.gsd.conf'], { env });
  if (attr.status !== 0 || attr.stdout.split('\0').some((x, i) => i % 3 === 1 && ['filter', 'ident', 'working-tree-encoding'].includes(x))) return;
  // the file itself, not what `git replace` puts in its place
  const blob = git(repo, ['cat-file', 'blob', at[2] as string], { env: { ...env, GIT_NO_REPLACE_OBJECTS: '1' } });
  if (blob.status !== 0 || /[\0\uFFFD]/.test(blob.stdout)) return;
  const text = confScreens(blob.stdout);
  if (text === null) return;
  const w = run('git', ['-C', repo, 'hash-object', '-w', '--stdin'], { env, input: text });
  if (w.status === 0) run('git', ['-C', repo, 'update-index', '-z', '--index-info'], { env, input: `${at[1]} ${w.stdout.trim()} 0\t.gsd.conf\0` });
}

/**
 * gsd_ui_code_state — a hash of the working tree outside .planning/ ('' = unknown), .gsd.conf without
 * the settings no screen depends on. `exclude`: more paths (relative to the checkout's top) left out,
 * for a caller with its own inputs (the film's seed script); none by default, so every other caller
 * gets the same hash.
 */
export function uiCodeState(checkout: string, env0?: NodeJS.ProcessEnv, exclude: readonly string[] = []): string {
  return codeTrees(checkout, env0, exclude)[0];
}

/** uiCodeState, and the hash with the whole .gsd.conf, which checks up to 0.47.0 name */
function codeTrees(checkout: string, env0?: NodeJS.ProcessEnv, exclude: readonly string[] = []): [code: string, whole: string] {
  // The tree git would write for the files as they are on disk now. Built in a
  // throwaway index and object directory: the checkout, its index and its
  // object store are not touched.
  const topR = git(checkout, ['rev-parse', '--show-toplevel'], { env: env0 });
  if (topR.status !== 0) return ['', ''];
  const top = topR.stdout.replace(/\n+$/, '');
  const idxR = git(top, ['rev-parse', '--git-path', 'index'], { env: env0 });
  if (idxR.status !== 0) return ['', ''];
  const objR = git(top, ['rev-parse', '--git-path', 'objects'], { env: env0 });
  if (objR.status !== 0) return ['', ''];
  let idx = idxR.stdout.replace(/\n+$/, '');
  let objs = objR.stdout.replace(/\n+$/, '');
  if (!(idx.startsWith('/') || (WIN && /^[A-Za-z]:/.test(idx)))) idx = `${top}/${idx}`;
  if (!(objs.startsWith('/') || (WIN && /^[A-Za-z]:/.test(objs)))) objs = `${top}/${objs}`;
  let tmp: string;
  try {
    tmp = mkdtempSync(path.join(tmpdir(), 'gsd-ui-'));
    mkdirSync(`${tmp}/objects`, { recursive: true });
  } catch {
    return ['', ''];
  }
  let h = '', whole = '';
  try {
    // Keep the index's own mtime (cp -p): git re-reads a file whose mtime is
    // not older than the index's ("racy git"). A fresh mtime on the copy would
    // hide a same-size edit made in the second of the last index write.
    if (isFile(idx)) {
      copyFileSync(idx, `${tmp}/index`);
      const st = statSync(idx);
      utimesSync(`${tmp}/index`, st.atime, st.mtime);
    }
    const env = { ...(env0 ?? process.env), GIT_INDEX_FILE: `${tmp}/index`, GIT_OBJECT_DIRECTORY: `${tmp}/objects`, GIT_ALTERNATE_OBJECT_DIRECTORIES: objs };
    const steps: string[][] = [
      ['add', '-A', '--', '.', ':(exclude).planning', ...exclude.map((x) => `:(exclude,literal)${x}`)],
      ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', '.planning', ...exclude.map((x) => `:(literal)${x}`)],
    ];
    let ok = true;
    for (const a of steps) {
      if (run('git', a, { cwd: top, env }).status !== 0) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const tree = (): string => {
        const w = run('git', ['write-tree'], { cwd: top, env });
        return w.status === 0 ? w.stdout.replace(/\n+$/, '') : '';
      };
      whole = tree();
      shortConfIn(top, env);
      h = tree();
    }
  } catch {
    h = whole = '';
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return [h, whole];
}

/** gsd_ui_inputs_state — what a UI check is valid for: <code hash>+<LAYOUT hash> ('' = unknown); `exclude` as uiCodeState */
export function uiInputsState(checkout: string, pdir: string, p: string, env?: NodeJS.ProcessEnv, exclude: readonly string[] = []): string {
  const code = uiCodeState(checkout, env, exclude);
  return code === '' ? '' : `${code}+${layoutHash(pdir, p, env)}`;
}
// The LAYOUT says what is checked, and it lives in .planning/, outside the
// code hash: an edit to it must make an older check stale too.
function layoutHash(pdir: string, p: string, env?: NodeJS.ProcessEnv): string {
  const r = run('git', ['hash-object', `${pdir}/${p}-LAYOUT.md`], { env }); // cwd = the caller's, like bash
  return (r.status === 0 ? r.stdout.replace(/\n+$/, '') : '') || 'none';
}

/** The `code:` line of a check for the audit: a `moves:` line in the LAYOUT says nothing about the design, so it counts as if it were not there. */
export function codeForReview(pdir: string, p: string, code: string): string {
  let t = '';
  try { t = readFileSync(`${pdir}/${p}-LAYOUT.md`, 'utf8'); } catch { return code; }
  const bare = t.split('\n').filter((l) => !/^moves:/.test(l)).join('\n');
  if (bare === t || !code.includes('+')) return code;
  return `${code.slice(0, code.indexOf('+'))}+${run('git', ['hash-object', '--stdin'], { input: bare }).stdout.trim()}`;
}

/** Is `had` (a check's or a film's `code:` line) about the code and the LAYOUT of now? true also when git cannot tell. */
export function uiInputsSame(checkout: string, pdir: string, p: string, had: string, env?: NodeJS.ProcessEnv, exclude: readonly string[] = []): boolean {
  const now = codeTrees(checkout, env, exclude);
  if (now[0] === '') return true;
  // a check written before the LAYOUT was part of it holds the code hash only
  const lay = had.includes('+') ? `+${layoutHash(pdir, p, env)}` : '';
  return now.some((h) => h !== '' && had === h + lay);
}

/** Was this `code:` line written for the LAYOUT of now? A line without the layout's hash cannot say it: no. */
export const uiLayoutSame = (pdir: string, p: string, had: string, env?: NodeJS.ProcessEnv): boolean => had.includes('+') && had.slice(had.indexOf('+') + 1) === layoutHash(pdir, p, env);

/** gsd_ui_exempt — true when the phase's UI review is already on the base branch */
export function uiExempt(checkout: string, pdir: string, p: string, env?: NodeJS.ProcessEnv): boolean {
  if (uiFm(`${pdir}/${p}-UI-APPROVAL.md`, 'gallery')) return false;
  // Only a legacy review that was MERGED exempts a phase from the newer steps; one
  // written in the phase's own worktree exempts nothing.
  const main = findMain(checkout, env);
  const b = base(main !== '' ? main : checkout, env);
  const rel = `${relUnder(checkout, pdir)}/${p}-UI-REVIEW.md`;
  for (const ref of [`refs/remotes/origin/${b}`, `refs/heads/${b}`]) {
    if (git(checkout, ['cat-file', '-e', `${ref}:${rel}`], { env }).status === 0) return true;
  }
  return false;
}

export type CheckState = 'missing' | 'error' | 'failed' | 'skipped' | 'stale' | 'passed';

/** gsd_ui_check_state — `noStale` true (bash: $4 non-empty) skips the code comparison */
export function uiCheckState(checkout: string, pdir: string, p: string, noStale: string | boolean = '', env?: NodeJS.ProcessEnv): CheckState {
  const f = `${pdir}/${p}-UI-CHECK.md`;
  if (!isFile(f)) return 'missing';
  const st = uiFm(f, 'status');
  if (st === 'skipped') return 'skipped';
  if (st !== 'passed' && st !== 'failed') return 'error';
  const code = uiFm(f, 'code');
  if ((noStale === '' || noStale === false) && code !== '' && !uiInputsSame(checkout, pdir, p, code, env)) return 'stale';
  return st;
}

/** gsd_ui_check_list — the `- a | b | c` lines of a section (Shots, Questions, …), without the `- ` */
export function uiCheckList(file: string, section: string): string[] {
  const t = readText(file);
  if (t === null || !isFile(file)) return [];
  const out: string[] = [];
  let on = false;
  for (const l of lines(t)) {
    if (l.startsWith('## ')) {
      on = l === `## ${section}`;
      continue;
    }
    if (on && l.startsWith('- ')) out.push(l.slice(2));
  }
  return out;
}

/** gsd_ui_look_keys — the answers a complete look file holds: `page|width|id` lines */
export function uiLookKeys(checkout: string, pdir: string, p: string): string[] {
  const f = `${pdir}/${p}-UI-CHECK.md`;
  const rules = uiRules(checkout).map((r) => r.split('|')[0] as string);
  const out: string[] = [];
  const questions = uiCheckList(f, 'Questions');
  for (const line of uiCheckList(f, 'Shots')) {
    const parts = splitPipe(line);
    const page = parts[0] ?? '';
    const w = parts[1] ?? '';
    for (const r of rules) if (r !== '') out.push(`${page}|${w}|${r}`);
    for (const q of questions) {
      const qp = splitPipe(q);
      if (awkEq(qp[1] ?? '', page) && awkEq(qp[2] ?? '', w)) out.push(`${page}|${w}|${qp[0] ?? ''}`);
    }
  }
  // a walked job (`## Walks`: T1 | 375 | …) is held against the ease rules, once per walk
  const ease = uxRules(checkout).map((r) => r.split('|')[0] as string);
  for (const line of uiCheckList(f, 'Walks')) {
    const parts = splitPipe(line);
    const id = parts[0] ?? '';
    const w = parts[1] ?? '';
    for (const e of ease) if (e !== '') out.push(`${id}|${w}|${e}`);
    for (const q of questions) {
      const qp = splitPipe(q);
      if (awkEq(qp[1] ?? '', id) && awkEq(qp[2] ?? '', w)) out.push(`${id}|${w}|${qp[0] ?? ''}`);
    }
  }
  return out;
}

/** The questions of a check as `gsdt-ui look` writes them under their line: `asks (C2): …`. Which picture one is about: compare
    page and width with awkEq, as uiLookKeys does, or a line that has to be answered finds no question. */
export const uiQuestions = (check: string): { page: string; w: string; id: string; asks: string }[] => uiCheckList(check, 'Questions').map((l) => {
  const q = l.split(' | ');
  // `IFS=$'\t' read -r q qc qt`: tabs collapse, the last name keeps the rest
  let rest = `${q[0] ?? ''}\t${q[3] ?? ''}\t${q.slice(4).join(' | ')}`.replace(/^\t+/, '');
  const take = (): string => {
    const i = rest.indexOf('\t');
    const v = i < 0 ? rest : rest.slice(0, i);
    rest = i < 0 ? '' : rest.slice(i).replace(/^\t+/, '');
    return v;
  };
  const id = take(), c = take();
  return { page: q[1] ?? '', w: q[2] ?? '', id, asks: `asks (${c}): ${rest.replace(/\t+$/, '')}` };
});
/** Does the owner's word stand on a line whose question is another one in the check now, or on one that does not say what was asked?
    An older answer above a newer one says nothing any more. */
export function uiLookReused(check: string, look: string): boolean {
  const now = uiQuestions(check);
  return uiLookNewest(uiLookRead(look).answers).some((x) => x.verdict === 'bad' && ownersWord(x.text) && now.some((q) => awkEq(q.page, x.page) && awkEq(q.w, x.w) && q.id === x.id && q.asks.trim() !== x.asks));
}

/** `page` '' = it stands under no picture; `asks` = the question of the check that stands under it; `at` = its place in the lines of the text; `was` = an answer from before, kept under the line */
export type LookLine = { page: string; w: string; id: string; verdict: string; text: string; asks: string; at: number; was: boolean };
/** Every answer of a look file, also those kept under a line: the one reader of its headings and lines, for all who count, write or guard them. */
export function uiLookAll(t: string): LookLine[] {
  const out: LookLine[] = [];
  let page = '', w = '', id = '', asks = '';
  const all = lines(lf(t));
  for (const [at, l] of all.entries()) {
    if (l.startsWith('## ')) {
      const a = l.split(/[ \t]+/).filter((x) => x !== '');
      [page, w, id] = a.length === 4 && a[2] === 'at' && /^[0-9]+px$/.test(a[3] as string) ? [a[1] as string, (a[3] as string).replace(/px$/, ''), ''] : ['', '', ''];
      continue;
    }
    const own = /^- [RQE][0-9]+:[ \t]*(.*)$/.exec(l), said = own?.[1] ?? (id === '' ? undefined : /^\s+was:[ \t]*(.*)$/.exec(l)?.[1]);
    if (said === undefined) continue;
    if (own !== null) {
      id = (l.split(/[ \t]+/)[1] as string).replace(/:$/, ''); // `- R6:ok` with no space answers no R6
      // down to the next line of the look or the next picture, whatever stands between
      const end = all.findIndex((x, k) => k > at && /^(?:- [RQE][0-9]+:|## )/.test(x));
      asks = all.slice(at + 1, end < 0 ? undefined : end).find((x) => /^\s*asks \(/.test(x))?.trim() ?? '';
    }
    const verdict = said.replace(/[ \t].*$/, '');
    const text = said.replace(/^[^ \t]+[ \t]*/, '').replace(/^(—|--|-|:)[ \t]*/, '').replace(/[ \t]+$/, '');
    if (['ok', 'fixed', 'bad', 'n/a'].includes(verdict)) out.push({ page, w, id, verdict, text, asks, at, was: own === null });
  }
  return out;
}
/** every answered line of a look file; one under no picture answers nothing */
export const uiLookLines = (t: string): LookLine[] => uiLookAll(t).filter((x) => !x.was && x.page !== '');

/** `page|width` → the `seen:` line of that part of a look file: what its answers were given on */
export function uiLookSeen(t: string): Map<string, string> {
  const out = new Map<string, string>();
  let key = '';
  for (const l of lines(lf(t))) {
    const head = /^## (\S+) at ([0-9]+)px\s*$/.exec(l);
    if (l.startsWith('## ')) key = head === null ? '' : `${head[1]}|${head[2]}`;
    else if (l.startsWith('- ')) key = ''; // only above the first answer
    else if (key !== '' && l.startsWith('seen: ')) out.set(key, l.slice(6).trim());
  }
  return out;
}

/** the answers that count: one with a text, and of two to the same line the later one (uiLookState) */
export const uiLookNewest = (lines: LookLine[]): LookLine[] =>
  [...new Map(lines.filter((x) => Buffer.byteLength(x.text, 'utf8') >= 3).map((x) => [`${x.page}|${x.w}|${x.id}`, x])).values()];
export const uiLookLast = (t: string): LookLine[] => uiLookNewest(uiLookLines(t));

/** <P>-UI-LOOK-ok.md of a look: where src/look-split.ts moves the ok lines of a big one */
export const okFileOf = (look: string): string => look.replace(/\.md$/, '-ok.md');
/** THE answers of a look, for every reader: those moved to its side file first, so a line in the look itself counts over
 *  them. `lost` = the look names a side file that is not there as it was written. */
export function uiLookRead(look: string): { answers: LookLine[]; lost: boolean } {
  const want = uiFm(look, 'ok-file');
  const side = want === '' ? '' : readText(okFileOf(look)) ?? '';
  return { answers: [...uiLookAll(side), ...uiLookAll(readText(look) ?? '')].filter((x) => !x.was && x.page !== ''), lost: want !== '' && domainHashFile(okFileOf(look)) !== want };
}

/** gsd_ui_look_answers — `page|width|id|verdict|text` for every answered line */
export function uiLookAnswers(file: string): string[] {
  return isFile(file) ? uiLookRead(file).answers.map((x) => `${x.page}|${x.w}|${x.id}|${x.verdict}|${x.text}`) : [];
}

export type LookState = 'missing' | 'stale' | 'lost' | 'open' | 'bad' | 'repeated' | 'complete';

/**
 * The boilerplate test of a look file: one and the same answer text (trimmed, lower case) on more
 * than 40% of its counted `ok` lines, when there are at least 10. Short true answers to one rule on
 * many pages repeat a little; one text on almost every line means the pictures were not opened.
 * A tool cannot see that a picture was opened: this is a modest check, not a proof.
 * null = not flagged. A later answer to the same line wins, as in uiLookState.
 */
export function uiLookRepeat(file: string): { text: string; lines: number; oks: number } | null {
  const byKey = new Map<string, { verdict: string; text: string }>();
  for (const a of uiLookAnswers(file)) {
    const fl = `A|${a}`.split('|');
    const text = fl.slice(5).join('|');
    if (Buffer.byteLength(text, 'utf8') >= 3) byKey.set(`${fl[1]}|${fl[2]}|${fl[3]}`, { verdict: fl[4] ?? '', text });
  }
  const counts = new Map<string, number>();
  let oks = 0;
  for (const v of byKey.values()) {
    if (v.verdict !== 'ok') continue;
    oks++;
    const k = v.text.trim().toLowerCase();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  if (oks < 10) return null;
  let top = '';
  let n = 0;
  for (const [k, c] of counts) {
    if (c > n) {
      top = k;
      n = c;
    }
  }
  return n * 10 > oks * 4 ? { text: top, lines: n, oks } : null;
}

// Question numbers can be reused for different checks on identical pictures.
// Keep older captures without these advisory checks compatible.
export function uiProbeDigest(check: string): string {
  const rows = uiCheckList(check, 'Questions').filter(row => /^C1[2-9]$/.test(splitPipe(row)[3] ?? ''));
  return rows.length ? createHash('sha256').update(JSON.stringify(rows)).digest('hex') : '';
}

/** gsd_ui_look_state */
export function uiLookState(checkout: string, pdir: string, p: string): LookState {
  const f = `${pdir}/${p}-UI-LOOK.md`;
  if (!isFile(f)) return 'missing';
  const cap = uiFm(`${pdir}/${p}-UI-CHECK.md`, 'capture');
  if (cap === '' || uiFm(f, 'capture') !== cap) return 'stale';
  if (uiLookRead(f).lost) return 'lost'; // before the questions are compared: a changed answer can look like an old one
  if (uiFm(f, 'probes') !== uiProbeDigest(`${pdir}/${p}-UI-CHECK.md`) || uiLookReused(`${pdir}/${p}-UI-CHECK.md`, f)) return 'stale';
  const want = new Set<string>();
  let n = 0;
  for (const k of uiLookKeys(checkout, pdir, p)) {
    const fl = `K|${k}`.split('|'); // awk -F'|': a `|` inside a page shifts the fields, as in bash
    want.add(`${fl[1]}|${fl[2]}|${fl[3]}`);
    n++;
  }
  const got = new Map<string, string>();
  for (const a of uiLookAnswers(f)) {
    const fl = `A|${a}`.split('|');
    const text = fl.slice(5).join('|');
    // a bad line the owner accepted, or put off outside this phase, stays written as bad and no longer blocks
    if (Buffer.byteLength(text, 'utf8') >= 3) got.set(`${fl[1]}|${fl[2]}|${fl[3]}`, fl[4] === 'bad' && settledText(text) ? 'settled' : fl[4] ?? '');
  }
  if (n === 0) return 'open';
  let open = false;
  let bad = false;
  for (const k of want) {
    if (!got.has(k)) open = true;
    else if (got.get(k) === 'bad') bad = true;
  }
  if (open) return 'open';
  if (bad) return 'bad';
  // the boilerplate test holds only until the user's yes to this capture: an approved look is never reopened
  if (uiLookRepeat(f) !== null) {
    const approval = uiApprovalState(pdir, p);
    if (approval !== 'ok' && approval !== 'waived') return 'repeated';
  }
  return 'complete';
}

export type ApprovalState = 'missing' | 'stale' | 'ok' | 'waived';

/** gsd_ui_approval_state */
export function uiApprovalState(pdir: string, p: string): ApprovalState {
  const f = `${pdir}/${p}-UI-APPROVAL.md`;
  if (!isFile(f)) return 'missing';
  // the yes covers what was on the sheet when it was given. A yes that lists those points (`listed:`) covers no new
  // one; one from before knows only the digest of the findings that were put off
  const listed = uiFm(f, 'status') === 'approved' ? uiFm(f, 'listed') : '';
  const known = listed !== '' ? newOnSheet(pdir, p, listed).length === 0 : uiFm(f, 'later') === putOffDigest(pdir, p);
  switch (uiFm(f, 'status')) {
    case 'waived':
      return uiFm(f, 'reason') === '' ? 'missing' : known ? 'waived' : 'stale';
    case 'approved': {
      const cap = uiFm(f, 'capture');
      if (!known || !cap || cap !== uiFm(`${pdir}/${p}-UI-CHECK.md`, 'capture')) return 'stale';
      const record = uiFm(f, 'gallery');
      if (!record) return 'ok';
      try {
        // a listed yes also stays with another sheet (new code, reviews, audit) when not one picture changed
        return galleryIsCurrent(pdir, p, cap, record) || (listed !== '' && galleryPicturesSame(pdir, p, cap, record)) ? 'ok' : 'stale';
      } catch {
        return 'stale';
      }
    }
    default:
      return 'missing';
  }
}

/**
 * The points that came on the sheet after the yes, when that is all that stands against it: the same capture, not one
 * picture changed. Else none: then the screens as a whole are what has to be looked at.
 */
export function uiNewSinceYes(pdir: string, p: string): string[] {
  const f = `${pdir}/${p}-UI-APPROVAL.md`, cap = uiFm(f, 'capture'), listed = uiFm(f, 'listed'), record = uiFm(f, 'gallery');
  if (uiFm(f, 'status') !== 'approved' || listed === '' || record === '' || cap === '' || cap !== uiFm(`${pdir}/${p}-UI-CHECK.md`, 'capture')) return [];
  try {
    return galleryIsCurrent(pdir, p, cap, record) || galleryPicturesSame(pdir, p, cap, record) ? newOnSheet(pdir, p, listed) : [];
  } catch {
    return [];
  }
}
/** The yes holds although the sheet is another one now: the finish says so, nobody was asked about it. */
export function uiYesKept(pdir: string, p: string): boolean {
  const f = `${pdir}/${p}-UI-APPROVAL.md`;
  if (uiFm(f, 'listed') === '' || uiApprovalState(pdir, p) !== 'ok') return false;
  try {
    return !galleryIsCurrent(pdir, p, uiFm(f, 'capture'), uiFm(f, 'gallery'));
  } catch {
    return false;
  }
}

/** gsd_ui_gate — `step|state|what is open` for the first open UI step ('' = none) */
export function uiGate(checkout: string, pdir: string, p: string, noStale: string | boolean = '', env?: NodeJS.ProcessEnv): string {
  const cs = uiCheckState(checkout, pdir, p, noStale, env);
  const chk = `${pdir}/${p}-UI-CHECK.md`;
  switch (cs) {
    case 'missing':
      return `ui-check|missing|the rendered pages were never checked (no ${p}-UI-CHECK.md)`;
    case 'error':
      return `ui-check|error|the last check could not run: ${uiFm(chk, 'error')}`;
    case 'failed':
      return `ui-check|failed|the check found ${uiFm(chk, 'failures')} problem(s) — see ${p}-UI-CHECK.md`;
    case 'stale':
      return `ui-check|stale|the code or ${p}-LAYOUT.md changed after the last check`;
  }
  if (cs === 'passed') {
    switch (uiLookState(checkout, pdir, p)) {
      case 'complete':
        break;
      case 'missing':
        return `ui-look|missing|nobody wrote down what the pictures show (no ${p}-UI-LOOK.md)`;
      case 'stale':
        return `ui-look|stale|${p}-UI-LOOK.md describes older pictures`;
      case 'lost':
        return `ui-look|lost|${p}-UI-LOOK-ok.md is missing or was changed, and the ok lines of ${p}-UI-LOOK.md are in it — bring it back as it was committed (git log -- ${relUnder(checkout, `${pdir}/${p}-UI-LOOK-ok.md`)}), or run gsdt-ui look ${p.replace(/^0+(?=\d)/, '')} to answer them again`;
      case 'bad':
        return `ui-look|bad|${p}-UI-LOOK.md has a line marked bad — fix the page, then check again`;
      case 'repeated': {
        const r = uiLookRepeat(`${pdir}/${p}-UI-LOOK.md`);
        // the gate's parts are split on |: none in the quoted words
        const words = Array.from((r?.text ?? '').replace(/\|/g, '/')).slice(0, 60).join('');
        return `ui-look|repeated|${p}-UI-LOOK.md has the same words on ${r?.lines ?? 0} of its ${r?.oks ?? 0} ok lines ("${words}") — open each picture and write what is in it`;
      }
      default:
        return `ui-look|open|${p}-UI-LOOK.md has lines without an answer`;
    }
    // only where the code is compared too: a phase that landed is not asked about newer code
    const unsaid = noStale === '' || noStale === false ? uiChangesProblem(checkout, pdir, p) : '';
    if (unsaid) return `ui-look|changes|${unsaid}`;
    if (reviewRequired(pdir, p)) {
      const audit = inspectReview(checkout, pdir, p, 'audit');
      if (audit.problem) return 'ux-audit|open|' + audit.problem;
    }
  }
  if (cs === 'skipped' && reviewRequired(pdir, p) && isFile(`${pdir}/${p}-UX-AUDIT.md`)) {
    return 'ui-check|open|a previous audit needs a current check and retest';
  }
  if (uiFm(`${pdir}/${p}-UI-APPROVAL.md`, 'gallery')) {
    const review = uiReviewProblem(pdir, p, cs);
    if (review) return `ui-review|open|${review}`;
  }
  switch (uiApprovalState(pdir, p)) {
    case 'ok':
      // the commit it saw is not here any more (a rebase, another clone): what changed since cannot be said, so only a new yes helps
      return (noStale === '' || noStale === false) && uiChanged(checkout, pdir, p) === null ? `ui-approve|stale|${CHANGES_LOST}` : '';
    case 'waived':
      return '';
    case 'stale': {
      const f = `${pdir}/${p}-UI-APPROVAL.md`, listed = uiFm(f, 'listed');
      const fresh = listed !== '' && newOnSheet(pdir, p, listed).length > 0;
      // a listed yes may stand with a put-off list that got shorter: only a new point is said
      if ((listed === '' || fresh) && uiFm(f, 'later') !== putOffDigest(pdir, p)) return 'ui-approve|stale|the findings that were put off changed after the user\'s yes';
      return `ui-approve|stale|${fresh ? 'something is on the sheet that was not there at the user\'s yes' : 'the user approved older pictures'}`;
    }
    default:
      return 'ui-approve|missing|the user has not approved the pages';
  }
}

/** gsd_ui_step_cmd — the command that closes a step ('' for an unknown step) */
export function uiStepCmd(step: string, n: string): string {
  switch (step) {
    case 'design-validate':
      return `gsdt-screens validate ${n}`;
    case 'ux-audit':
      return `gsdt-screens audit ${n}`;
    case 'ui-check':
      return `gsdt-ui check ${n}`;
    case 'ui-look':
      return `gsdt-ui look ${n}, then answer every line`;
    case 'ui-review':
      return `/gsd-ui-review ${n}`;
    case 'ui-approve':
      return `show the user the sheet (gsdt-ui sheet ${n}); on a yes: gsdt-ui approve ${n}`;
    default:
      return '';
  }
}

/** gsd_ui_finish_gate — ok = false: refuse the finish (ui_gates = strict); `stderr` is what bash printed */
/** The open step of a phase's screens, the independent design review included ('' = none): the finish and the proof share it. */
export function uiEvidence(worktree: string, pd: string, p: string): string {
  const issue = reviewRequired(pd, p) ? inspectReview(worktree, pd, p, 'validate').problem : '';
  return issue ? 'design-validate|open|' + issue : uiGate(worktree, pd, p);
}

export function uiFinishGate(mainCheckout: string, branch: string, worktree: string, previouslyRequired = false): Gate {
  const gates = uiGates(mainCheckout);
  const strictFlow = confGet(mainCheckout, 'flow') === 'strict';
  if (gates === 'off' && !strictFlow) return { ok: true, stderr: '' };
  const ph = phaseDir(worktree, branch);
  if (ph === null) return { ok: true, stderr: '' };
  const { pd, p, n } = ph;
  // a finding that the owner wants mended before a group: their order, no matter of taste, so also a project that only warns does not merge without it
  const { stopped } = gates !== 'off' && reviewRequired(pd, p) ? inspectReview(worktree, pd, p, 'validate') : { stopped: '' };
  if (stopped !== '') {
    const msg = `phase ${n}: ${stopped}.\n  Run gsdt-flow-next ${n} in the phase worktree.\n`;
    if (process.env.GSD_SKIP_GUARD !== '1') return { ok: false, stderr: `✗ (mend before group) ${msg}` };
    return { ok: true, stderr: `⚠ ${msg}  (GSD_SKIP_GUARD=1 — finishing anyway)\n`, skipped: [{ gate: 'ui', why: stopped }] };
  }
  const agreement = uiAgree(worktree, pd, p, true);
  if (agreement.open) {
    const policy = strictFlow ? 'flow = strict' : gates === 'strict' ? 'ui_gates = strict' : '';
    const skip = process.env.GSD_SKIP_GUARD === '1';
    const guidance = `Run gsdt-flow-next ${n} in the phase worktree to resolve UI agreement.\n`;
    const msg = `phase ${n} has an open UI agreement step: ${agreement.why}.\n  ${guidance}`;
    if (policy && !skip) return { ok: false, stderr: `✗ (${policy}) ${msg}` };
    return {
      ok: true,
      stderr: `⚠ ${msg}${policy ? '  (GSD_SKIP_GUARD=1 — finishing anyway)\n' : ''}`,
      ...(policy ? { skipped: [{ gate: 'ui-agreement', why: agreement.why }] } : {}),
    };
  }
  if (gates === 'off') return { ok: true, stderr: '' };
  if (!uiPhaseScreens(pd, p)) return { ok: true, stderr: '' };
  if (!previouslyRequired && uiExempt(worktree, pd, p)) return { ok: true, stderr: '' };
  const gate = uiEvidence(worktree, pd, p);
  if (gate === '') return { ok: true, stderr: '' };
  const why = gate.slice(gate.lastIndexOf('|') + 1);
  const cmd = uiStepCmd(gate.slice(0, gate.includes('|') ? gate.indexOf('|') : undefined), n);
  if (gates === 'strict' && process.env.GSD_SKIP_GUARD !== '1') {
    return {
      ok: false,
      stderr:
        `✗ phase ${n} has screens and its UI steps are open (ui_gates = strict): ${why}.\n` +
        `  In the phase worktree: ${cmd}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`,
    };
  }
  const err = `⚠ phase ${n} has screens and its UI steps are open: ${why} — next: ${cmd}\n`;
  if (gates !== 'strict') return { ok: true, stderr: err };
  return { ok: true, stderr: `${err}  (GSD_SKIP_GUARD=1 — finishing anyway)\n`, skipped: [{ gate: 'ui', why }] };
}

// ── the app's stack, add-ons, scaffolding ───────────────────────────────────

/** gsd_ui_stack — words for what the app uses: tailwind shadcn react (files only) */
export function uiStack(checkout: string): string {
  const words = new Set<string>();
  const dirs = [checkout];
  for (const n of globDir(`${checkout}/apps`)) dirs.push(`${checkout}/apps/${n}`);
  for (const n of globDir(`${checkout}/packages`)) dirs.push(`${checkout}/packages/${n}`);
  for (const d of dirs) {
    const t = isFile(`${d}/package.json`) ? readText(`${d}/package.json`) : null;
    if (t === null) continue;
    if (t.includes('"tailwindcss"')) words.add('tailwind');
    if (t.includes('"react"')) words.add('react');
  }
  for (const d of dirs) if (isFile(`${d}/components.json`)) words.add('shadcn');
  return [...words].sort().join(' ');
}

/** gsd_ui_addon_present — true when impeccable | shadcn-mcp looks installed (files only) */
export function uiAddonPresent(checkout: string, addon: string): boolean {
  const home = (process.env.HOME ?? process.env.USERPROFILE ?? '');
  switch (addon) {
    case 'impeccable':
      for (const d of [`${checkout}/.claude/skills`, `${checkout}/.agents/skills`, `${home}/.claude/skills`, `${home}/.agents/skills`]) {
        if (existsSync(`${d}/impeccable`)) return true;
      }
      return false;
    case 'shadcn-mcp':
      for (const f of [`${checkout}/.mcp.json`, `${home}/.claude.json`, `${home}/.codex/config.toml`]) {
        const t = readText(f);
        if (t !== null && t.includes('shadcn')) return true;
      }
      return false;
    default:
      return false;
  }
}

/** true when the agent has a Playwright MCP server for this repo (deep verify drives it). Files only.
 * claude (the default): the repo's .mcp.json, or ~/.claude.json's user-wide servers or this project's.
 * codex: a `[mcp_servers.<name>]` of the user's Codex config ($CODEX_HOME/config.toml, default
 * ~/.codex/config.toml) whose NAME holds "playwright" — the same name test as Claude's; only the
 * names are read (codexMcpNames), never the values, never auth.json. Any other agent: false. */
export function uiPlaywrightMcp(checkout: string, main: string, agent = 'claude'): boolean {
  const home = (process.env.HOME ?? process.env.USERPROFILE ?? '');
  if (agent === 'codex') {
    const codexHome = process.env.CODEX_HOME || `${home}/.codex`;
    return codexMcpNames(readText(`${codexHome}/config.toml`) ?? '').some((n) => n.includes('playwright'));
  }
  if (agent !== 'claude') return false;
  const isPw = (servers: unknown): boolean =>
    servers !== null && typeof servers === 'object' &&
    Object.entries(servers as Record<string, unknown>).some(([k, v]) => k.includes('playwright') || JSON.stringify(v ?? '').includes('@playwright/mcp'));
  const read = (f: string): Record<string, unknown> | null => {
    const t = readText(f);
    if (t === null) return null;
    try {
      const j: unknown = JSON.parse(t);
      return j !== null && typeof j === 'object' ? (j as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  for (const d of [checkout, main]) if (isPw(read(`${d}/.mcp.json`)?.mcpServers)) return true;
  const cj = read(`${home}/.claude.json`);
  if (cj === null) return false;
  if (isPw(cj.mcpServers)) return true;
  const projects = cj.projects;
  if (projects === null || typeof projects !== 'object') return false;
  for (const d of [checkout, main]) if (isPw((projects as Record<string, { mcpServers?: unknown } | undefined>)[d]?.mcpServers)) return true;
  return false;
}

const DESIGN_STUB_TEXT = `# Design system

<!-- gsd:design-stub — delete this line once the sections below are filled -->

Every screen in this project uses what is listed here. Don't invent new
styles: add to this file first, then use it.

<!-- The look is chosen by eye, before anything below is filled.
     - style: the /gsd-sketch folder with three style options (its README
       lists them under "## Variants" and holds the winner:), for example
       .planning/sketches/001-style. A look the project already has (a brand
       book, a UI kit, screens in the code): "existing <where it is>".
     - style_page: the page of the app that shows this design system — every
       color, the type scale, the spacing and each base component with its
       states — for example /style. The phase that builds the design system
       builds it. gsdt-ui check holds the colors and fonts of every other
       page against this one (check C11). -->

style:
style_page:

## Style

The user picks the look by eye. Build one sample screen of this product (its
main job, with real words) three times, in three clearly different styles —
each with its own colors, type, spacing, shape and feel, not three shades of
one — with \`/gsd-sketch\`. Start each from a real design system, not a blank
page: https://styles.refero.design (real systems written for AI: colors,
type, spacing). The user opens them, picks one, or says which parts to mix
(build the mix as a new option and show it again). Then name the folder in
\`style:\` above and write here which option won and why.

## References

3–5 screenshots of real apps whose look you want, in \`.planning/design/refs/\`
(Mobbin, Refero, or apps you use). One line each: what to take from it.

## Tokens

Color, type scale, spacing, radius, shadow — and the file they live in.

Fonts: pick them on purpose — the default font is the first sign of an
AI-made page. Free: https://www.fontshare.com; pairs for headings and body:
https://fontjoy.com.

## Components

Name → file (seed from shadcn/Radix or the project's UI kit). Take a tested
part before drawing one: https://ui.shadcn.com, https://21st.dev,
https://reactbits.dev (React). Icons from one set only.

## Page templates

List, detail, form, dashboard, … → file. Each phase names the template its
screens use in \`<P>-LAYOUT.md\`.

## Layout rules

Every picture of a built page is held against these (\`gsdt-ui look\`). Edit
them for this project; keep the \`- R<n>: \` form.

`;

const DESIGN_EASE_TEXT = `
## Ease rules

Every job \`gsdt-ui check\` walks (\`## Tasks\` in \`<P>-LAYOUT.md\`) is held
against these, from the pictures of its steps. Edit them for this project's
users; keep the \`- E<n>: \` form.

`;

/** gsd_ui_scaffold_design — create the DESIGN.md stub + refs/ when missing; never overwrites */
export function uiScaffoldDesign(checkout: string): void {
  const d = `${checkout}/.planning/design`;
  try {
    mkdirSync(`${d}/refs`, { recursive: true });
    if (!existsSync(`${d}/refs/.gitkeep`)) writeFileSync(`${d}/refs/.gitkeep`, '');
    if (isFile(`${d}/DESIGN.md`)) return;
    const rules = UI_RULES.split('\n')
      .map((l) => l.replace(/^(R[0-9]+)\|/, '- $1: '))
      .join('\n');
    const ease = UX_RULES.split('\n')
      .map((l) => l.replace(/^(E[0-9]+)\|/, '- $1: '))
      .join('\n');
    writeFileSync(`${d}/DESIGN.md`, `${DESIGN_STUB_TEXT}${rules}\n${DESIGN_EASE_TEXT}${ease}\n`);
  } catch {
    // bash: mkdir/cat errors go to stderr and the function carries on
  }
}

/** gsd_ui_layout_template — write the LAYOUT template for phase `n`; never overwrites */
export function uiLayoutTemplate(file: string, n: string): void {
  if (isFile(file)) return;
  try {
    writeFileSync(
      file,
      `# Phase ${n} layout

<!-- gsd:layout — the layout contract for this phase's screens. gsdt-flow-next
     reads user:, the tasks, sketch: and pages:; gsdt-ui check reads the rest.
     - user: one line — who uses these screens, how often, on what, and what
       they already know. From .planning/PERSONAS.md (gsdt-personas show;
       the gsdt-ux skill says how), BEFORE the sketch.
     - url (optional): the app to open when the project has several, e.g.
       http://localhost:{port:3100} ({port:<base>} = this phase's port).
     - app (optional): the folder where Playwright is installed, e.g. apps/web.
     - main_button: one line per page — "/path = Button text", or
       "/path = css=<selector>", or "/path = none". Without "/path =" the
       line holds for every page.
     - expect (optional): "/path = text that must be visible on that page".
     - waive (only with the user's yes), one line per accepted finding:
       "<check> | <page> | <width> | <target> | <reason>"  (* = any).
     - moves (after the build): "<page> | <css selector> | <what>" — a clock or
       a record number, not compared from check to check.
     - tasks: none <reason> — only when these screens have no job to do and
       the user agrees. -->

design-review: required
user:
sketch:
pages:
url:
app:
template:
reference:
main_button:
expect:

## Tasks

<!-- The 1–3 jobs the user comes here to do, the most common first; one should
     be the way the main job most often goes wrong. Agreed with the user BEFORE
     the sketch (the gsdt-ux skill says how). gsdt-ui check walks each job and
     takes a picture after every step. One block per job, like this:

### T1: <the job, in the user's words>
start: /path
budget: 3
- click: New visit
- fill: Patient = Ada Lovelace
- click: Save
- see: Visit booked

     Steps: click: <name> · fill: <field> = <value> · select: <field> = <option>
     · press: <key> · see: <text>. A name is the text the user reads; use
     css=<selector> only when there is none. budget: is the number of actions
     (every step but see:) the user agreed to, from the chosen sketch.
     at: 375 (or 1440) walks the job at one width only; default: both.

     Screens behind a login: add a "## Sign in" section above this one, with
     start: and the steps that sign a test user in. It runs once, first.
     {env:NAME} in a value is read from the environment, never written down. -->

## Sections, top to bottom

1.

## Main focus

## Main button

## Notes
`,
    );
  } catch {
    // bash: the redirect error goes to stderr
  }
}
