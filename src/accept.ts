// src/accept.ts — the owner's test of a phase with screens (docs/plan-acceptance.md): the
// repo's reviewer plays the business owner, writes its own test scenarios from the
// requirements, the toolkit walks them in a browser, and the reviewer judges the pictures.
// It never sees the code.
//
// Here: the room (the throwaway folder outside the repo the reviewer works in), the files
// (`<P>-ACCEPTANCE.md`, `<P>-ACCEPTANCE-TESTS.md`, and the walk record `<P>-SHOTS/accept/WALK.md`),
// their one parser and writer each, and `acceptStep` — THE answer to "is the acceptance step
// open" (as `stackStep` is for the stack). `acceptanceProblem` (src/common.ts) is the one check
// whether the file counts. The command is `gsdt-accept` (src/commands/accept.ts); the walk is
// the `gsdt-ui check` runner in its `accept` mode (src/commands/ui.ts acceptWalk); the briefs are
// in src/accept-text.ts.
import { carried } from './carry.ts';
import type { SpawnSyncReturns } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { acceptanceProblem, chomp, codeLines, commandOnPath, confGet, findMain, git, GAP_USAGE_LIMIT_RE, isDir, isFile, lf, phaseDir } from './common.ts';
import { judgeBrief, sendBack, testsBrief } from './accept-text.ts';
import { comparedFile } from './capture.ts';
import { domainToday } from './domain.ts';
import { PERSONAS_FILE, personasState } from './personas.ts';
import { REVIEW_PROVIDER_AMBIGUOUS, reviewerRun, roomWallCheckArgv } from './provider.ts';
import type { ReviewerRoom } from './provider.ts';
import { relUnder, spawnSyncX as spawnSync } from './spawn.ts';
import { TASK_WIDTHS, uiCheckList, uiExempt, uiField, uiFm, uiGates, uiPhaseScreens, uiTasks, uiTasksText } from './ui.ts';
import type { TaskDef } from './ui.ts';

/** at most this many scenarios (docs/plan-acceptance.md §2) */
export const ACCEPT_MAX = 15;
export const ACCEPT_VERDICTS = ['pass', 'fail', 'retry', 'unclear'] as const;
export type AcceptVerdict = (typeof ACCEPT_VERDICTS)[number];

// ── the files ───────────────────────────────────────────────────────────────

export type AcceptFiles = {
  /** <P>-ACCEPTANCE.md — the results (committed) */
  acc: string;
  /** <P>-ACCEPTANCE-TESTS.md — the scenarios (committed) */
  tests: string;
  /** <P>-UI-CHECK.md — the check whose pictures the reviewer sees, and whose capture the test is for */
  check: string;
  /** <P>-LAYOUT.md — the user, the jobs, the app, the sign-in */
  layout: string;
  /** <P>-SHOTS/ (git-ignored) */
  shots: string;
  /** <P>-SHOTS/accept/ — the walk's pictures and WALK.md (git-ignored, inside SHOTS/) */
  walkDir: string;
  /** <P>-SHOTS/accept/WALK.md */
  walk: string;
};
export function acceptFiles(pd: string, p: string): AcceptFiles {
  const shots = `${pd}/${p}-SHOTS`;
  return {
    acc: `${pd}/${p}-ACCEPTANCE.md`,
    tests: `${pd}/${p}-ACCEPTANCE-TESTS.md`,
    check: `${pd}/${p}-UI-CHECK.md`,
    layout: `${pd}/${p}-LAYOUT.md`,
    shots,
    walkDir: `${shots}/accept`,
    walk: `${shots}/accept/WALK.md`,
  };
}

function readText(f: string): string | null {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}
/** one header line of a file ('' = none) */
function readHeader(file: string, key: string): string {
  const t = readText(file);
  return t === null ? '' : (headerOf(t.split('\n')).header.get(key) ?? '');
}
const sha = (s: string): string => createHash('sha256').update(lf(s), 'utf8').digest('hex');
/** one line, no `|` (the field separator of every list here) */
export const acceptCell = (s: string): string => s.replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/[ \t]+/g, ' ').trim();

/** `key: value` lines at the top of a text, up to the first other line (first copy wins) */
function headerOf(ls: string[]): { header: Map<string, string>; end: number } {
  const header = new Map<string, string>();
  let i = 0;
  for (; i < ls.length; i++) {
    const m = /^([a-z][a-z-]*):[ \t]*(.*?)[ \t]*$/.exec(ls[i] as string);
    if (!m) break;
    if (!header.has(m[1] as string)) header.set(m[1] as string, m[2] as string);
  }
  return { header, end: i };
}
/** the lines of `## <title>` up to the next `## ` heading ([] when there is no such section) */
function sectionLines(ls: string[], title: RegExp): string[] {
  const out: string[] = [];
  let on = false;
  for (const l of ls) {
    if (/^## /.test(l)) {
      on = title.test(l.slice(3).trim());
      continue;
    }
    if (on) out.push(l);
  }
  return out;
}

// ── <P>-ACCEPTANCE.md ───────────────────────────────────────────────────────

/** One result: `- A1 | pass | <scenario name> | <what the reviewer saw> (<picture>)` */
export type AcceptResult = { id: string; verdict: AcceptVerdict; name: string; saw: string; picture: string };
/** One owner line: `- A2: accepted 2026-12-09 Mohamed: past dates are for back-office entry` */
export type AcceptOwner = {
  id: string;
  text: string;
  /** the failure the owner was shown (acceptFailure), from `## Accepted failures`; unset = a file from before that section */
  seen?: string;
};
/**
 * What a verdict was judged on: `- A1 | <scenario hash> | <walk print>` under `## Walks judged`
 * (acceptWalkSig). A file from before the section has none: its verdicts are judged again once.
 */
export type AcceptJudgedWalk = { id: string; scen: string; sig: string };
export type AcceptDoc = {
  header: Map<string, string>;
  results: AcceptResult[];
  owner: AcceptOwner[];
  /** `## Walks judged` ([] = none: a file from before it, an audit, or only "cannot test" lines) */
  walks: AcceptJudgedWalk[];
  /** `## Requirements`: per requirement id, what the test says ([] = none: a file from before the ids) */
  reqs: AcceptReqLine[];
  /** result lines that could not be read, as written */
  bad: string[];
};

const RESULT_RE = /^-[ \t]+(A[0-9]+)[ \t]*\|[ \t]*([a-z]+)[ \t]*\|(.*)$/;
const OWNER_RE = /^-[ \t]+(A[0-9]+):[ \t]*(.*?)[ \t]*$/;

/** Read a <P>-ACCEPTANCE.md text (the one parser of the format). */
export function acceptParse(text: string): AcceptDoc {
  const ls = lf(text).split('\n');
  const { header } = headerOf(ls);
  const results: AcceptResult[] = [];
  const bad: string[] = [];
  for (const l of sectionLines(ls, /^Results$/i)) {
    if (!/^-[ \t]/.test(l)) continue;
    const m = RESULT_RE.exec(l);
    const verdict = m ? (m[2] as string) : '';
    if (!m || !(ACCEPT_VERDICTS as readonly string[]).includes(verdict)) {
      bad.push(l);
      continue;
    }
    const rest = (m[3] as string).split('|');
    const name = (rest[0] ?? '').trim();
    let saw = rest.slice(1).join('|').trim();
    let picture = '';
    const pm = /[ \t]*\(([^()\s]+\.png)\)$/i.exec(saw);
    if (pm) {
      picture = pm[1] as string;
      saw = saw.slice(0, pm.index).trim();
    }
    results.push({ id: m[1] as string, verdict: verdict as AcceptVerdict, name, saw, picture });
  }
  const owner: AcceptOwner[] = [];
  for (const l of sectionLines(ls, /^Owner$/i)) {
    const m = OWNER_RE.exec(l);
    if (m && (m[2] as string) !== '') owner.push({ id: m[1] as string, text: m[2] as string });
  }
  for (const l of sectionLines(ls, /^Accepted failures$/i)) {
    const m = /^-[ \t]+(A[0-9]+)[ \t]*\|[ \t]*(.*?)[ \t]*$/.exec(l);
    for (const o of owner) if (m && o.id === m[1]) o.seen = m[2] as string;
  }
  const walks: AcceptJudgedWalk[] = [];
  for (const l of sectionLines(ls, /^Walks judged$/i)) {
    const m = /^-[ \t]+(A[0-9]+)[ \t]*\|[ \t]*([0-9a-f]+)[ \t]*\|[ \t]*([0-9a-f]{64})[ \t]*$/.exec(l);
    if (m) walks.push({ id: m[1] as string, scen: m[2] as string, sig: m[3] as string });
  }
  const reqs: AcceptReqLine[] = [];
  for (const l of sectionLines(ls, /^Requirements$/i)) {
    const f = /^-[ \t]+(\S+)[ \t]*\|[ \t]*([a-z ]+?)[ \t]*\|[ \t]*([^|]*?)[ \t]*\|[ \t]*(.*?)[ \t]*$/.exec(l);
    if (!f || !(ACCEPT_REQ_STATES as readonly string[]).includes(f[2] as string)) continue;
    const by = (f[3] as string).split(/[ ,]+/).filter((x) => /^A[0-9]+$/.test(x));
    reqs.push({ id: f[1] as string, state: f[2] as AcceptReqState, by, text: f[4] as string });
  }
  return { header, results, owner, walks, reqs, bad };
}

/** a failure in words: its scenario and what was seen, of a result as the file gives it (its picture stands apart). An owner's yes is for exactly this one. */
export const acceptFailure = (r: Pick<AcceptResult, 'name' | 'saw'>): string => `${acceptCell(r.name)} | ${acceptCell(r.saw)}`.trimEnd();
/** The fail lines the owner accepted, id → their word: THE answer to "does this failure still count". A failure in other words is another one. */
export function acceptOverruled(d: Pick<AcceptDoc, 'results' | 'owner'>): Map<string, string> {
  return new Map(d.owner.filter((o) => d.results.some((r) => r.id === o.id && r.verdict === 'fail' && (o.seen === undefined || o.seen === acceptFailure(r)))).map((o) => [o.id, o.text]));
}

/** the result line, as written */
export function acceptResultLine(r: AcceptResult): string {
  return `- ${r.id} | ${r.verdict} | ${acceptCell(r.name)} | ${acceptCell(r.saw)}${r.picture !== '' ? ` (${r.picture})` : ''}`;
}

export type AcceptWrite = {
  /** the phase number as typed */
  n: string;
  p: string;
  reviewer: string;
  /** the reviewer is the builder's own AI: a `same-ai: yes` line (words, never a gate) */
  sameAi?: boolean;
  /** passed | failed | error | retry */
  status: 'passed' | 'failed' | 'error' | 'retry';
  capture?: string;
  /**
   * the `code:` of the UI check it ran against (its inputs hash, uiInputsState): a later check on
   * changed code makes it stale even when the pictures are byte-identical. ''/unset = no line (an
   * audit, or a file from before the line: read as current, acceptCodeSame)
   */
  code?: string;
  spec?: string;
  /** what the requirements were read from (<P>-SPEC.md, or the roadmap) */
  read?: string;
  /** status: error — why the test could not run, and the short reason */
  error?: string;
  reason?: string;
  date: string;
  results: AcceptResult[];
  owner: AcceptOwner[];
  /**
   * an audit (`gsdt-accept audit`, docs/plan-acceptance.md §8): the command line that wrote it. The
   * files are then named without the phase prefix, the text names this command, and there is no
   * ## Owner section (nothing is gated, so there is nothing to overrule). Unset = `gsdt-accept run <n>`.
   */
  by?: string;
  /** with `by`: what was tested ("phase 7", "these screens") */
  label?: string;
  /** what each verdict was judged on (`## Walks judged`; [] / unset = no section) */
  walks?: AcceptJudgedWalk[];
  /** per requirement id (`## Requirements`; [] / unset = no section: the scenarios name no ids) */
  reqs?: AcceptReqLine[];
  /**
   * the ids whose verdict was kept without a new judging, because their walk is the same as the one
   * judged (`kept:`), and the date of that last judging (`judged:`). Unset / [] = every line was
   * judged on `date:`.
   */
  kept?: string[];
  judged?: string;
};

/** The text of <P>-ACCEPTANCE.md (the one writer). Ends with a newline. */
export function acceptText(w: AcceptWrite): string {
  const h: [string, string][] = [['reviewer', w.reviewer]];
  if (w.sameAi === true) h.push(['same-ai', 'yes']);
  if (w.status !== 'error') {
    h.push(['capture', w.capture ?? '']);
    if ((w.code ?? '') !== '') h.push(['code', w.code as string]);
    h.push(['spec', w.spec ?? '']);
    h.push(['read', w.read ?? '']);
  }
  h.push(['status', w.status]);
  if (w.status === 'error') {
    h.push(['reason', w.reason ?? '']);
    h.push(['error', acceptCell(w.error ?? '')]);
  }
  h.push(['date', w.date]);
  const kept = w.status !== 'error' ? (w.kept ?? []) : [];
  if (kept.length > 0) {
    h.push(['kept', kept.join(' ')]);
    h.push(['judged', w.judged ?? '']);
  }
  if (w.by !== undefined) {
    const intro =
      w.status === 'error'
        ? `The owner test could not run, so nothing is known about these screens.\nFix the cause, then run \`${w.by}\` again.`
        : `The reviewer (${w.reviewer}) read the requirements, wrote the scenarios in ACCEPTANCE-TESTS.md, and judged the\npictures of the walk. It never saw the code. Written by \`${w.by}\` — an audit: it gates nothing,\nso it has no owner lines. FIXES.md beside it lists each fail line as a fix.` +
          (w.status === 'retry' ? '\n\nSome scenarios wait for their retry: the next stage of the audit walks and judges them.' : '');
    const res = w.results.length > 0 ? w.results.map(acceptResultLine).join('\n') : 'None.';
    return `${h.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n# Owner test (audit): ${w.label ?? `phase ${w.n}`}\n\n${intro}\n\n## Results\n\n${res}\n${reqSection(w)}`;
  }
  const tests = `${w.p}-ACCEPTANCE-TESTS.md`;
  const all = kept.length > 0 && w.results.length > 0 && w.results.every((r) => kept.includes(r.id));
  const keptLine =
    kept.length === 0
      ? ''
      : all
        ? `\n\nThe screens are the same as in the walk last judged on ${w.judged ?? '?'}: every scenario was walked again and\nits pictures are byte-for-byte the same, so the verdicts were kept — no reviewer call.`
        : `\n\n${kept.join(', ')} kept the verdict of the judging on ${w.judged ?? '?'}: walked again, the same pictures. The other\nlines were judged on ${w.date}.`;
  const intro =
    w.status === 'error'
      ? `The owner test could not run, so nothing is known about what was agreed.\nFix the cause, then run \`gsdt-accept run ${w.n}\` again.`
      : `The reviewer (${w.reviewer}) read the requirements, wrote the scenarios in ${tests}, and judged the\npictures of the walk. It never saw the code. Written by \`gsdt-accept run ${w.n}\` — do not edit.\nThe owner's word goes under ## Owner, only with \`gsdt-accept overrule ${w.n} <A-id> --by "<who>: <why>"\`.` +
        keptLine +
        (w.status === 'retry' ? `\n\nSome scenarios wait for their retry: \`gsdt-accept run ${w.n}\` walks and judges them.` : '');
  const res = w.results.length > 0 ? w.results.map(acceptResultLine).join('\n') : 'None.';
  const own = w.owner.length > 0 ? w.owner.map((o) => `- ${o.id}: ${acceptCell(o.text)}`).join('\n') : 'None.';
  const seen = w.owner.filter((o) => o.seen !== undefined);
  const acc = seen.length > 0 ? `\n## Accepted failures\n\nWhat each line under ## Owner is about. Judged again with other words, it is another failure, and the\nowner is asked again.\n\n${seen.map((o) => `- ${o.id} | ${o.seen}`).join('\n')}\n` : '';
  const wk = w.status !== 'error' && (w.walks ?? []).length > 0
    ? `\n## Walks judged\n\nWhat each verdict was judged on: the scenario and the print of its walk (the steps, where it\nstopped, each picture's content). A later walk with the same print keeps the verdict.\n\n${(w.walks as AcceptJudgedWalk[]).map((x) => `- ${x.id} | ${x.scen} | ${x.sig}`).join('\n')}\n`
    : '';
  return `${h.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n# Phase ${w.n} owner test\n\n${intro}\n\n## Results\n\n${res}\n${reqSection(w)}\n## Owner\n\n${own}\n${acc}${wk}`;
}

/** `## Requirements` of <P>-ACCEPTANCE.md ('' = none to write) */
function reqSection(w: AcceptWrite): string {
  if (w.status === 'error' || (w.reqs ?? []).length === 0) return '';
  const ls = (w.reqs as AcceptReqLine[]).map((q) => `- ${q.id} | ${q.state} | ${q.by.length > 0 ? q.by.join(', ') : '-'} | ${acceptCell(q.text)}`);
  return `\n## Requirements\n\nEach requirement that was agreed, and what the test says about it: passed (every line naming it\npassed), failed (a line naming it failed), needs other evidence (only unclear or "cannot test"\nlines), no test (nothing names it: the user checks it in verify-work).\n\n${ls.join('\n')}\n`;
}

/** passed, or failed when a line says fail (an owner line does not change the reviewer's result) */
export function acceptStatusOf(results: AcceptResult[]): 'passed' | 'failed' {
  return results.some((r) => r.verdict === 'fail') ? 'failed' : 'passed';
}

/**
 * Was a result file (or a walk) made for the code the UI check ran on now? `had` = its `code:` line,
 * `now` = the check's `code:` (uiInputsState: `<code hash>+<LAYOUT hash>`). A file with no `code:`
 * line was written before the line existed: it counts as current, never pulled back. Compared as
 * uiCheckState does: when either side has no `+` (a check from before the LAYOUT was part of it),
 * only the code hash before the `+` is compared.
 */
export function acceptCodeSame(had: string, now: string): boolean {
  if (had === '') return true;
  if (had.includes('+') && now.includes('+')) return had === now;
  return (had.split('+')[0] as string) === (now.split('+')[0] as string);
}

/**
 * How much of an owner test was really seen on a screen, in words for a person. With the record per
 * requirement (`reqs`, a file written since the ids): counted against the approved requirements, not
 * against the lines the reviewer chose to write — `line` = "5 of 8 requirements seen working on a
 * screen; 1 failed; 1 needs other evidence; 1 has no test: R7 (<later>)", `warning` = '' or the plain
 * line that most requirements were not seen on a screen (needs other evidence + no test > passed +
 * failed). Without it (an older file): the result lines — "12 of 28 judged on a screen; 16 not
 * judged: <later>", warning when more are unclear than were judged (pass + fail). It says "no line
 * failed" only when none did. The status and the verdicts are unchanged: this only sums them up.
 * `later` = who checks the rest; `untested` = the ids no line names.
 */
export function acceptCoverage(
  results: { verdict: string }[],
  later = 'the user checks them in verify-work',
  reqs: AcceptReqLine[] = [],
): { judged: number; total: number; unclear: number; line: string; warning: string; byReq: boolean; untested: string[] } {
  const n = (v: string): number => results.filter((r) => r.verdict === v).length;
  const fail = n('fail');
  if (reqs.length > 0) {
    const c = (st: AcceptReqState): AcceptReqLine[] => reqs.filter((q) => q.state === st);
    const passed = c('passed').length;
    const failed = c('failed').length;
    const other = c('needs other evidence').length;
    const none = c('no test');
    const total = reqs.length;
    const parts = [`${passed} of ${total} requirement${total === 1 ? '' : 's'} seen working on a screen`];
    if (failed > 0) parts.push(`${failed} failed`);
    if (other > 0) parts.push(`${other} need${other === 1 ? 's' : ''} other evidence`);
    if (none.length > 0) parts.push(`${none.length} ha${none.length === 1 ? 's' : 've'} no test: ${none.map((q) => q.id).join(', ')}`);
    const rest = other + none.length;
    const line = `${parts.join('; ')}${rest > 0 ? ` (${later})` : ''}`;
    const warning =
      rest > passed + failed
        ? `${fail === 0 ? 'no line failed, but ' : ''}most of what was agreed was not seen working on a screen: ${rest} of ${total} requirements need other evidence or have no test`
        : '';
    return { judged: passed + failed, total, unclear: rest, line, warning, byReq: true, untested: none.map((q) => q.id) };
  }
  const unclear = n('unclear');
  const judged = n('pass') + fail;
  const total = results.length;
  const line = unclear > 0 ? `${judged} of ${total} judged on a screen; ${unclear} not judged: ${later}` : `${judged} of ${total} judged on a screen`;
  const warning =
    unclear > judged
      ? `more lines are unclear (${unclear}) than were judged on a screen (${judged}): ${fail === 0 ? 'no line failed, but ' : ''}most of what was agreed was not seen working on a screen`
      : '';
  return { judged, total, unclear, line, warning, byReq: false, untested: [] };
}

/** acceptCoverage of a phase's <P>-ACCEPTANCE.md (null = no file, or no result line) */
export function acceptCoverageOf(pd: string, p: string): ReturnType<typeof acceptCoverage> | null {
  const t = readText(acceptFiles(pd, p).acc);
  if (t === null) return null;
  const d = acceptParse(t);
  return d.results.length > 0 ? acceptCoverage(d.results, undefined, d.reqs) : null;
}

/** the requirements of a phase's owner test that no scenario and no "cannot test" line names: `R7 — <text>` ([] = none, or no record) */
export function acceptUntested(pd: string, p: string): string[] {
  const t = readText(acceptFiles(pd, p).acc);
  if (t === null) return [];
  return acceptParse(t).reqs.filter((q) => q.state === 'no test').map((q) => `${q.id} — ${q.text}`);
}

/** the `unclear` lines of a phase's owner test: `A3 — <name>: <what the reviewer saw>` ([] = none or no file) */
export function acceptUnclear(pd: string, p: string): string[] {
  const t = readText(acceptFiles(pd, p).acc);
  if (t === null) return [];
  return acceptParse(t)
    .results.filter((r) => r.verdict === 'unclear')
    .map((r) => `${r.id} — ${r.name}${r.saw !== '' ? `: ${r.saw}` : ''}`);
}

/** Has the owner test an unclear or untested line now that it did not have when the UAT file was committed? The reviewer's words on a line do not
 *  count: each run says them anew. What cannot be compared (no such file then) is new. */
export function acceptNewUnclear(checkout: string, pd: string, p: string, uat: string): boolean {
  const acc = acceptFiles(pd, p).acc, now = readText(acc), at = chomp(git(checkout, ['log', '-1', '--format=%H', '--', uat]).stdout);
  const then = at === '' ? null : git(checkout, ['show', `${at}:${relUnder(checkout, acc)}`]);
  const open = (t: string): string[] => { const d = acceptParse(t); return [...d.results.filter((r) => r.verdict === 'unclear'), ...d.reqs.filter((q) => q.state === 'no test').map((q) => ({ id: q.id, name: q.text }))].map((x) => `${x.id} ${x.name}`); };
  if (now === null || then === null || then.status !== 0) return true;
  const had = open(then.stdout);
  return open(now).some((x) => !had.includes(x));
}

// ── the requirements the reviewer reads ─────────────────────────────────────

/** `thin` = only a goal and success criteria, no agreed requirements file (unset: read does not end in -SPEC.md) */
export type AcceptSpec = { text: string; hash: string; read: string; thin?: boolean };

const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(parseInt(x, 10)))
    .join('.');

/** The phase's section of a roadmap: its heading to the next heading of the same or a higher level, plan lines left out. In a piece of code there is none of them. */
export function roadmapPhaseSection(roadmap: string, n: string): string {
  const ls = lf(roadmap).split('\n'), { code } = codeLines(ls);
  let start = -1;
  let level = 0;
  for (let i = 0; i < ls.length; i++) {
    const m = code[i] === true ? null : /^(#{2,4}) Phase ([0-9]+(?:\.[0-9]+)?):/.exec(ls[i] as string);
    if (m && normN(m[2] as string) === normN(n)) {
      start = i;
      level = (m[1] as string).length;
      break;
    }
  }
  if (start < 0) return '';
  const out: string[] = [ls[start] as string];
  for (let i = start + 1; i < ls.length; i++) {
    const l = ls[i] as string;
    if (code[i] === true) {
      out.push(l);
      continue;
    }
    const h = /^(#{1,6}) /.exec(l);
    if (h && (h[1] as string).length <= level) break;
    if (/-PLAN\.md\b/.test(l) || /^\*{0,2}Plans?\*{0,2}:/i.test(l)) continue;
    out.push(l);
  }
  return out.join('\n').replace(/\n+$/, '');
}

/**
 * What the reviewer reads as the requirements, and its hash (`spec:` in the file): `<P>-SPEC.md`;
 * with none, the phase's goal and success criteria from `.planning/ROADMAP.md`, and the agreed
 * brief `<P>-BRIEF.md` when there is one (thin requirements, thin test: `read:` says which).
 * text '' = there is nothing to test against.
 */
export function acceptSpec(checkout: string, pd: string, p: string): AcceptSpec {
  const spec = `${pd}/${p}-SPEC.md`;
  const t = isFile(spec) ? readText(spec) : null;
  if (t !== null && t.trim() !== '') return { text: t, hash: sha(t), read: `${p}-SPEC.md`, thin: false };
  const rm = readText(`${checkout}/.planning/ROADMAP.md`) ?? '';
  const sec = roadmapPhaseSection(rm, p);
  // the agreed brief (gsdt-start --brief) is the ask: with no SPEC it is read with the roadmap's section
  const brief = isFile(`${pd}/${p}-BRIEF.md`) ? (readText(`${pd}/${p}-BRIEF.md`) ?? '').trim() : '';
  if (brief !== '') {
    const text = `${sec.trim() !== '' ? `${sec}\n\n` : ''}## The agreed brief (${p}-BRIEF.md)\n\n${brief}\n`;
    return { text, hash: sha(text), read: `${sec.trim() !== '' ? ".planning/ROADMAP.md, the phase's goal and success criteria, and " : ''}${p}-BRIEF.md, the agreed brief (no ${p}-SPEC.md)`, thin: true };
  }
  if (sec.trim() === '') return { text: '', hash: '', read: '' };
  return { text: `${sec}\n`, hash: sha(`${sec}\n`), read: `.planning/ROADMAP.md, the phase's goal and success criteria (no ${p}-SPEC.md)`, thin: true };
}

// ── the requirements' ids (docs/plan-acceptance.md §2, §5) ─────────────────

/** one requirement the reviewer was given, with its id (`R3`, or the id the text already has) */
export type AcceptReq = { id: string; text: string };

const REQ_ID_LINE = /^[ \t]*(?:[-*+][ \t]+(?:\[[ xX]\][ \t]+)?|#{2,6}[ \t]+|[0-9]+\.[ \t]+)?\**([A-Z]{1,8}-?[0-9]{1,4}(?:\.[0-9]+)?)\**[ \t]*(?::|\.|\)|—|–|[ \t]-)[ \t]*(\S.*)$/;
const NUM_LINE = /^([ \t]*)[0-9]+\.[ \t]+(\S.*)$/;
const BULLET_LINE = /^([ \t]*)[-*+][ \t]+(?:\[[ xX]\][ \t]+)?(\S.*)$/;
const reqText = (t: string): string => {
  const c = acceptCell(t.replace(/\*\*/g, ''));
  return c.length > 120 ? `${c.slice(0, 117)}…` : c;
};

/**
 * The requirements of a text, each with a stable id the reviewer names (`req:` of a scenario, or a
 * "Cannot test" line). The same text always gives the same ids (the spec hash pins the text); the
 * SPEC file is never rewritten. In the `## Requirements` section when the text has one (gsd-core's
 * SPEC), else the whole text:
 *  1. ids the text already gives (`R1:`, `**REQ-01**:`, `- AUTH-2 —`, `### FR-3.`), when unique;
 *  2. else the numbered lines (`1. …`, at the outer level), numbered R1, R2, … in file order — in a
 *     SPEC those are its numbered requirements, in a roadmap section the success criteria;
 *  3. else the outer bullet lines (`- …`, `- [ ] …`), numbered the same way.
 * An example in code is no requirement and no heading; only a text with nothing else is read with its code.
 * [] = none found: the owner test then counts result lines, as before the ids.
 */
export function acceptReqs(text: string): AcceptReq[] {
  const whole = lf(text).split('\n'), { code } = codeLines(whole), all = whole.filter((_, i) => code[i] !== true);
  const sec = sectionLines(all, /^requirements\b/i);
  const pick = (ls: string[]): AcceptReq[] => {
    const ids = ls.map((l) => REQ_ID_LINE.exec(l)).filter((m): m is RegExpExecArray => m !== null).map((m) => ({ id: m[1] as string, text: reqText(m[2] as string) }));
    if (ids.length > 0 && new Set(ids.map((x) => x.id)).size === ids.length) return ids;
    for (const re of [NUM_LINE, BULLET_LINE]) {
      const ms = ls.map((l) => re.exec(l)).filter((m): m is RegExpExecArray => m !== null);
      if (ms.length === 0) continue;
      const top = Math.min(...ms.map((m) => (m[1] as string).replace(/\t/g, '    ').length));
      return ms.filter((m) => (m[1] as string).replace(/\t/g, '    ').length === top).map((m, i) => ({ id: `R${i + 1}`, text: reqText(m[2] as string) }));
    }
    return [];
  };
  for (const ls of [sec, all, whole]) {
    const got = pick(ls);
    if (got.length > 0) return got;
  }
  return [];
}

/** the requirement ids a `req:` value or a "cannot test" line names (whole words, of the ids given) */
export function acceptReqIdsIn(text: string, ids: string[]): string[] {
  return ids.filter((id) => new RegExp(`(?<![A-Za-z0-9-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9-]|\\.[0-9])`).test(text));
}

/**
 * A scenarios answer that leaves requirements out: each id must be named by at least one scenario's
 * `req:` or one "Cannot test" line. These are sent back once with the list; what is still left out
 * after that is recorded (`no test`), never an error.
 */
export function acceptReqGaps(t: { scenarios: TaskDef[]; cannot: { id: string; text: string }[] }, reqs: AcceptReq[]): string[] {
  if (reqs.length === 0) return [];
  const ids = reqs.map((r) => r.id);
  const named = new Set([...t.scenarios.flatMap((s) => acceptReqIdsIn(s.req ?? '', ids)), ...t.cannot.flatMap((c) => acceptReqIdsIn(c.text, ids))]);
  const out: string[] = [];
  const left = ids.filter((id) => !named.has(id));
  if (left.length > 0) out.push(`no scenario's req: and no "Cannot test" line names ${left.join(', ')}: every requirement id gets a scenario or a "Cannot test" line`);
  for (const sc of t.scenarios) if (acceptReqIdsIn(sc.req ?? '', ids).length === 0) out.push(`${sc.id}: req: names no requirement id (${ids.slice(0, 3).join(', ')}${ids.length > 3 ? ', …' : ''})`);
  return out;
}

/** what the owner test says about one requirement */
export const ACCEPT_REQ_STATES = ['passed', 'failed', 'needs other evidence', 'no test'] as const;
export type AcceptReqState = (typeof ACCEPT_REQ_STATES)[number];
/** `- R1 | passed | A1, A2 | <the requirement>` under `## Requirements` of <P>-ACCEPTANCE.md */
export type AcceptReqLine = { id: string; state: AcceptReqState; by: string[]; text: string };

/**
 * The record per requirement: `failed` when a line naming it failed; `passed` when every line naming
 * it passed; `needs other evidence` when only unclear (or "cannot test") lines name it, or a mix with
 * no fail; `no test` when nothing names it. A `no test` never fails the step by itself.
 */
export function acceptReqRecord(reqs: AcceptReq[], tests: { scenarios: TaskDef[]; cannot: { id: string; text: string }[] }, results: { id: string; verdict: string }[]): AcceptReqLine[] {
  const ids = reqs.map((r) => r.id);
  const naming = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const sc of tests.scenarios) for (const id of acceptReqIdsIn(sc.req ?? '', ids)) naming.get(id)?.push(sc.id);
  for (const c of tests.cannot) for (const id of acceptReqIdsIn(c.text, ids)) naming.get(id)?.push(c.id);
  return reqs.map((q) => {
    const by = naming.get(q.id) ?? [];
    const vs = by.map((a) => results.find((r) => r.id === a)?.verdict ?? 'unclear');
    const state: AcceptReqState = by.length === 0 ? 'no test' : vs.includes('fail') ? 'failed' : vs.every((v) => v === 'pass') ? 'passed' : 'needs other evidence';
    return { id: q.id, state, by, text: q.text };
  });
}

// ── <P>-ACCEPTANCE-TESTS.md: the scenarios ──────────────────────────────────

export type AcceptTests = {
  header: Map<string, string>;
  scenarios: TaskDef[];
  /** the "cannot test on a screen" lines, numbered after the scenarios */
  cannot: { id: string; text: string }[];
  problems: string[];
  /** the requirement ids the reviewer was given (`## Requirements` of the TESTS file); null = none recorded (a file from before the ids, or an answer) */
  reqs: AcceptReq[] | null;
};

/** the "cannot test" lines of a text (`- <text>`; a leading `A<n>:` is dropped); "None." = none */
function cannotLines(ls: string[]): string[] {
  return sectionLines(ls, /^Cannot test\b/i)
    .filter((l) => /^-[ \t]+\S/.test(l))
    .map((l) => l.replace(/^-[ \t]+/, '').replace(/^A[0-9]+:[ \t]*/, '').trim())
    .filter((l) => l !== '' && !/^none\.?$/i.test(l));
}

/**
 * Read the reviewer's answer to the first brief (or the scenarios of a TESTS file): the scenarios
 * (`uiTasksText` in its accept mode) and the "cannot test" lines. `problems` empty = it can be walked.
 */
export function acceptScenariosParse(text: string): AcceptTests {
  const ls = lf(text).split('\n');
  const { header, end } = headerOf(ls);
  const body = ls.slice(end);
  // the scenarios: everything before "## Cannot test" (and any other section the answer adds)
  const t = uiTasksText(body.join('\n'), { accept: true });
  const problems = [...t.problems];
  // a cannot line takes an id after the highest scenario id, so the judge can answer for it
  const top = maxId(t.tasks.map((x) => x.id));
  const cannot = cannotLines(body).map((text, i) => ({ id: `A${top + i + 1}`, text }));
  // no scenario is fine when every requirement is a "cannot test" line (nothing to walk: each is
  // recorded unclear, acceptPipeline's no-walk stage); no scenario and no cannot line is not an answer
  if (t.tasks.length === 0 && cannot.length === 0 && problems.length === 0) problems.push('no scenario (### A1: <name>, req:, start:, steps) and no line under "## Cannot test on a screen"');
  if (t.tasks.length > ACCEPT_MAX) problems.push(`${t.tasks.length} scenarios: at most ${ACCEPT_MAX}`);
  return { header, scenarios: t.tasks, cannot, problems, reqs: null };
}
const maxId = (ids: string[]): number => Math.max(0, ...ids.map((x) => parseInt(x.slice(1), 10)));

/** one scenario as written (the walk-file format of docs/plan-ux.md, with req:) */
export function scenarioText(s: TaskDef): string {
  return [`### ${s.id}: ${acceptCell(s.name)}`, `req: ${acceptCell(s.req ?? '')}`, `start: ${s.start}`, ...s.steps.map((x) => `- ${x.verb}: ${acceptCell(x.arg)}`)].join('\n');
}
/** the hash of one scenario: a changed scenario is walked again, an unchanged one is not */
export function scenarioHash(s: TaskDef): string {
  return sha(scenarioText(s)).slice(0, 12);
}

/** The text of <P>-ACCEPTANCE-TESTS.md. Ends with a newline. */
export function acceptTestsText(o: { n: string; spec: string; reviewer: string; date: string; scenarios: TaskDef[]; cannot: { id: string; text: string }[]; by?: string; label?: string; reqs?: AcceptReq[] | null }): string {
  const cannot = o.cannot.length > 0 ? o.cannot.map((c) => `- ${c.id}: ${acceptCell(c.text)}`).join('\n') : 'None.';
  const title = o.by !== undefined ? `Owner test (audit): ${o.label ?? `phase ${o.n}`}` : `Phase ${o.n} owner test`;
  const reqs = (o.reqs ?? []).length > 0
    ? `\n## Requirements\n\nThe requirement ids the reviewer was given (from the requirements as read; the same text always\ngives the same ids). Each scenario's req: and each "Cannot test" line names them.\n\n${(o.reqs as AcceptReq[]).map((q) => `- ${q.id}: ${acceptCell(q.text)}`).join('\n')}\n`
    : '';
  return `spec: ${o.spec}\nreviewer: ${o.reviewer}\ndate: ${o.date}\n\n# ${title} — the scenarios\n\nWritten by the reviewer (${o.reviewer}) from the requirements alone, never from the code; walked\nin a browser by \`${o.by ?? `gsdt-accept run ${o.n}`}\`. The results are in the ACCEPTANCE file beside this one.\n\n## Scenarios\n\n${o.scenarios.map(scenarioText).join('\n\n') || 'None.'}\n\n## Cannot test on a screen\n\n${cannot}\n${reqs}`;
}

/** read <P>-ACCEPTANCE-TESTS.md (null = no file) */
export function acceptTestsRead(file: string): AcceptTests | null {
  const t = readText(file);
  if (t === null) return null;
  const ls = t.split('\n');
  const r = acceptScenariosParse(t);
  // the file numbers its own cannot lines: keep those ids
  const own = sectionLines(ls, /^Cannot test\b/i)
    .map((l) => /^-[ \t]+(A[0-9]+):[ \t]*(.*)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null);
  if (own.length === r.cannot.length) r.cannot = own.map((m) => ({ id: m[1] as string, text: (m[2] as string).trim() }));
  // the requirement ids it was written against (none: a file from before the ids)
  const rq = sectionLines(ls, /^Requirements$/i)
    .map((l) => /^-[ \t]+([A-Z][A-Z0-9.-]*):[ \t]*(.*)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: m[1] as string, text: (m[2] as string).trim() }));
  r.reqs = rq.length > 0 ? rq : null;
  return r;
}

// ── the judge's answer ──────────────────────────────────────────────────────

export type AcceptJudged = { id: string; verdict: AcceptVerdict; saw: string; picture: string };
export type AcceptJudge = { results: AcceptJudged[]; retries: TaskDef[]; problems: string[] };

/**
 * Read the reviewer's answer to the judge brief. `ids` = the lines it must answer (each once),
 * `cannot` = those that are "cannot test" lines, `retry` = a retry may be asked for (in the retry
 * round a retry becomes unclear: a second miss), `pictures` = the walk's picture files (a pass or
 * a fail names one of them), `own` = each scenario's own pictures (its walk's): a scenario's pass or
 * fail must name one of its own, never another scenario's (a "cannot test" line may name any). Unset
 * = not asked. `stopped` = the scenarios whose walk did not reach its end (a step could not be
 * done): their pass is refused — the stop picture shows the thing was not there or the steps were
 * wrong, never that the requirement holds (fail, unclear, or retry). `already` = the lines whose verdict stands (their walk is the same as the one judged):
 * not asked, and a line for one of them is left out, never a problem. `problems` empty = the answer
 * can be used. Only a new answer is read here: a result file already written is never parsed again
 * by this.
 */
export function acceptJudgeParse(text: string, o: { ids: string[]; cannot: string[]; retry: boolean; pictures: Set<string>; own?: Map<string, Set<string>>; already?: string[]; stopped?: string[] }): AcceptJudge {
  const ls = lf(text).split('\n');
  const problems: string[] = [];
  const results: AcceptJudged[] = [];
  const seen = new Set<string>();
  const lines = sectionLines(ls, /^Results$/i).filter((l) => /^-[ \t]/.test(l));
  for (const l of lines) {
    const f = l.replace(/^-[ \t]+/, '').split('|').map((x) => x.trim());
    const id = f[0] ?? '';
    if (!/^A[0-9]+$/.test(id) || f.length < 3) {
      problems.push(`a result line must be "- A<n> | <verdict> | <what you saw> | <picture>": ${l}`);
      continue;
    }
    if (!o.ids.includes(id) && (o.already ?? []).includes(id)) continue;
    if (!o.ids.includes(id)) {
      problems.push(`${id} is not one of the lines to judge (${o.ids.join(', ')})`);
      continue;
    }
    if (seen.has(id)) {
      problems.push(`${id} has two result lines`);
      continue;
    }
    seen.add(id);
    let verdict = (f[1] ?? '').toLowerCase();
    if (!(ACCEPT_VERDICTS as readonly string[]).includes(verdict)) {
      problems.push(`${id}: "${f[1]}" is not a verdict (${ACCEPT_VERDICTS.join(', ')})`);
      continue;
    }
    const last = f.length >= 4 ? (f[f.length - 1] as string) : '';
    const hasPic = last === '-' || /\.png$/i.test(last);
    let saw = (hasPic ? f.slice(2, -1) : f.slice(2)).join(' / ').trim();
    let picture = hasPic && last !== '-' ? path.basename(last) : '';
    if (saw.length < 3) {
      problems.push(`${id}: say what you saw`);
      continue;
    }
    if (verdict === 'retry' && o.cannot.includes(id)) {
      problems.push(`${id} is a "cannot test" line: it has no steps to retry (pass, fail or unclear)`);
      continue;
    }
    if (verdict === 'retry' && !o.retry) {
      verdict = 'unclear';
      saw = `a second miss: ${saw}`;
      picture = '';
    }
    if (verdict === 'pass' && !o.cannot.includes(id) && (o.stopped ?? []).includes(id)) {
      problems.push(`${id}: its walk stopped before the end (a step could not be done): a pass is not an answer — fail when the thing is not there, unclear when the pictures do not settle it, retry when your steps were wrong`);
      continue;
    }
    if ((verdict === 'pass' || verdict === 'fail') && (picture === '' || !o.pictures.has(picture))) {
      problems.push(`${id}: a ${verdict} names the picture that shows it (a file in walk/)${picture !== '' ? `; there is no ${picture}` : ''}`);
      continue;
    }
    if ((verdict === 'pass' || verdict === 'fail') && o.own !== undefined && !o.cannot.includes(id) && !(o.own.get(id)?.has(picture) ?? false)) {
      const mine = [...(o.own.get(id) ?? [])];
      problems.push(`${id}: ${picture} is a picture of another scenario: a ${verdict} names a picture of ${id}'s own walk (${mine.length > 0 ? mine.join(', ') : `${id} has none: unclear`})`);
      continue;
    }
    if (picture !== '' && !o.pictures.has(picture)) picture = '';
    results.push({ id, verdict: verdict as AcceptVerdict, saw, picture });
  }
  for (const id of o.ids) if (!seen.has(id)) problems.push(`${id} has no result line`);
  const retries: TaskDef[] = [];
  const want = results.filter((r) => r.verdict === 'retry').map((r) => r.id);
  if (want.length > 0) {
    const r = uiTasksText(sectionLines(ls, /^Retry$/i).join('\n'), { accept: true });
    for (const p of r.problems) problems.push(`## Retry: ${p}`);
    for (const id of want) {
      const t = r.tasks.find((x) => x.id === id);
      if (t === undefined) problems.push(`${id} says retry, but there are no new steps under ## Retry (### ${id}: …)`);
      else retries.push(t);
    }
  }
  return { results, retries, problems };
}

// ── <P>-SHOTS/accept/WALK.md: what the walk did ─────────────────────────────

/** `hash` = the sha256 of the picture file as the walk took it ('' = not recorded: a WALK.md from before the hashes) */
export type AcceptPicture = { n: number; label: string; file: string; hash?: string };
export type AcceptWalked = { id: string; hash: string; done: boolean; stopped: string; pictures: AcceptPicture[] };
export type AcceptWalk = { header: Map<string, string>; walks: AcceptWalked[] };

/**
 * The walk of some scenarios, from the runner's report (its `## Walks`, `## Walk shots` and the C9
 * lines of `## Failures`). `hashes` = the scenario hash of each id walked.
 */
export function acceptWalkFromReport(report: string, hashes: Map<string, string>): AcceptWalked[] {
  const ls = lf(report).split('\n');
  const list = (title: string): string[] => sectionLines(ls, new RegExp(`^${title}$`)).filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
  const out: AcceptWalked[] = [];
  for (const [id, hash] of hashes) {
    const w = list('Walks').map((l) => l.split(' | ')).find((f) => f[0] === id);
    const done = w !== undefined && (w[w.length - 1] ?? '').trim() === 'done';
    const why = list('Failures')
      .map((l) => l.split(' | '))
      .filter((f) => f[0] === 'C9' && f[1] === id)
      .map((f) => `${(f[3] ?? '').trim()}: ${f.slice(4).join(' | ').trim()}`);
    const pictures = list('Walk shots')
      .map((l) => l.split(' | '))
      .filter((f) => f[0] === id)
      .map((f) => ({ n: parseInt(f[2] ?? '0', 10), label: (f[3] ?? '').trim(), file: (f[f.length - 1] ?? '').trim() }));
    out.push({ id, hash, done, stopped: done ? '' : w === undefined ? 'not walked' : why[0] ?? (w[w.length - 1] ?? '').trim(), pictures });
  }
  return out;
}

/** The text of WALK.md. Ends with a newline. */
export function acceptWalkText(o: { capture: string; code?: string; width: number; taken: string; walks: AcceptWalked[]; by?: string }): string {
  const walks = o.walks.map((w) => `- ${w.id} | ${w.hash} | ${w.done ? 'done' : 'stopped'} | ${acceptCell(w.done ? `${w.pictures.length} picture(s)` : w.stopped)}`);
  const pics = o.walks.flatMap((w) => w.pictures.map((x) => `- ${w.id} | ${x.n} | ${acceptCell(x.label)} | ${x.file}${(x.hash ?? '') !== '' ? ` | ${x.hash}` : ''}`));
  return `capture: ${o.capture}\n${(o.code ?? '') !== '' ? `code: ${o.code}\n` : ''}width: ${o.width}\ntaken: ${o.taken}\n\n# The owner test's walk\n\nWritten by ${o.by !== undefined ? 'gsdt-accept audit' : 'gsdt-accept run'}. One line per scenario, then each picture with the step it follows and the hash of\nits content (a later walk with the same pictures keeps the verdict).\n\n## Walks\n\n${walks.join('\n') || 'None.'}\n\n## Pictures\n\n${pics.join('\n') || 'None.'}\n`;
}

const HEX64 = /^[0-9a-f]{64}$/;

/** the sha256 of a picture file as the walk left it, of its twin for comparing when it has one ('' = it cannot be read) */
export function acceptPictureHash(file: string): string {
  try {
    return createHash('sha256').update(readFileSync(comparedFile(path.dirname(file), path.basename(file)))).digest('hex');
  } catch {
    return '';
  }
}

/**
 * The print of one scenario's walk, as WALK.md records it: the scenario (its hash: the steps and the
 * texts it expects), the width, walked to the end or where it stopped, and each picture with the step
 * it follows and the hash of its content. Two walks with the same print showed the same screens: a
 * verdict given on one stands for the other (acceptKeep). '' = it cannot be compared: a picture with
 * no hash (a WALK.md from before the hashes) or no picture at all — such a walk always counts as
 * changed, never as the same.
 */
export function acceptWalkSig(w: AcceptWalked, width: string): string {
  if (w.pictures.length === 0 || w.pictures.some((x) => !HEX64.test(x.hash ?? ''))) return '';
  const pics = w.pictures.map((x) => [x.n, x.label, x.file, x.hash]);
  return createHash('sha256').update(JSON.stringify([w.hash, width, w.done, w.done ? '' : w.stopped, pics]), 'utf8').digest('hex');
}

/** read WALK.md (null = none) */
export function acceptWalkRead(file: string): AcceptWalk | null {
  const t = readText(file);
  if (t === null) return null;
  const ls = t.split('\n');
  const { header } = headerOf(ls);
  const walks: AcceptWalked[] = [];
  for (const l of sectionLines(ls, /^Walks$/)) {
    const f = l.startsWith('- ') ? l.slice(2).split(' | ') : [];
    if (f.length < 4) continue;
    walks.push({ id: f[0] as string, hash: f[1] as string, done: f[2] === 'done', stopped: f[2] === 'done' ? '' : f.slice(3).join(' | '), pictures: [] });
  }
  for (const l of sectionLines(ls, /^Pictures$/)) {
    const f = l.startsWith('- ') ? l.slice(2).split(' | ') : [];
    const w = walks.find((x) => x.id === f[0]);
    if (!w || f.length < 4) continue;
    // `- A1 | 1 | <step> | a1-1.png | <sha256>`; a line from before the hashes ends with the file
    const hashed = f.length >= 5 && HEX64.test(f[f.length - 1] as string) && /\.png$/i.test(f[f.length - 2] as string);
    const fi = hashed ? f.length - 2 : f.length - 1;
    w.pictures.push({ n: parseInt(f[1] as string, 10), label: f.slice(2, fi).join(' | '), file: f[fi] as string, hash: hashed ? (f[f.length - 1] as string) : '' });
  }
  return { header, walks };
}

/** the one width the scenarios are walked at: the first width of the phase's first job, else the first job width */
export function acceptWidth(layout: string): number {
  const t = uiTasks(layout).tasks[0];
  const at = t ? [...t.at].sort((a, b) => a - b) : [];
  return at[0] ?? (TASK_WIDTHS[0] as number);
}

/** the `{env:NAME}` names the LAYOUT's sign-in and jobs use: their values never reach the reviewer */
export function acceptSecretNames(layout: string): string[] {
  const t = uiTasks(layout);
  const names = new Set<string>();
  for (const x of [...(t.signin ? [t.signin] : []), ...t.tasks]) {
    for (const s of x.steps) for (const m of s.arg.matchAll(/\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g)) names.add(m[1] as string);
  }
  return [...names];
}

// ── the room ────────────────────────────────────────────────────────────────
// The room and the pipeline take every input as a parameter: they never read a phase folder or
// assume a phase worktree. `gsdt-accept run` gathers the inputs from the phase.

/** what the reviewer may read: the room is built from these and nothing else */
export type RoomInput = {
  /** how the briefs and files name what is tested: "phase 7" */
  label: string;
  spec: AcceptSpec;
  /** `user:` — who uses the screens ('' = not written down) */
  user: string;
  /** the jobs, as written (`### T1: …` blocks; no sign-in, no budget) ('' = none) */
  jobs: string;
  /** the pages, each a path that begins with / */
  pages: string[];
  /** the knowledge base folder ('' = none): its .md files are copied */
  domainDir: string;
  /** the personas file (`acceptPersonasFile`; '' or unset = none): copied as PERSONAS.md */
  personas?: string;
  /** the pictures of the screens as they are (run 1): the folder and what each file shows */
  pictures: { dir: string; list: { file: string; what: string }[] };
  /** paths no text in the room may name (the checkout): each becomes `<the project>` */
  hide: string[];
  /** run 2: the scenarios, the walk and its pictures go in too (and not the pictures of run 1) */
  judge?: { tests: AcceptTests; walk: AcceptWalk; walkDir: string };
};

/** `user:` and the `## Tasks` lines of a LAYOUT file, without `## Sign in`, url:, app:, sketch: or budget: */
export function layoutJobs(layout: string): { user: string; jobs: string } {
  const user = uiField(layout, 'user');
  const t = readText(layout) ?? '';
  let on = false;
  let comment = false;
  const out: string[] = [];
  for (const l0 of t.split('\n')) {
    let l = l0;
    if (comment) {
      const e = l.indexOf('-->');
      if (e < 0) continue;
      l = l.slice(e + 3);
      comment = false;
    }
    const a = l.indexOf('<!--');
    if (a >= 0) {
      const e = l.indexOf('-->', a + 4);
      if (e < 0) {
        comment = true;
        l = l.slice(0, a);
      } else l = l.slice(0, a) + l.slice(e + 3);
    }
    if (/^## /.test(l)) {
      on = l.slice(3).trim().toLowerCase() === 'tasks';
      continue;
    }
    if (on && !/^budget:/.test(l)) out.push(l);
  }
  return { user, jobs: out.join('\n').trim() };
}

/** the pages of a LAYOUT file (`pages:`), each with a leading / */
export function layoutPagesOf(layout: string): string[] {
  return uiField(layout, 'pages')
    .replace(/,/g, ' ')
    .split(/[ \t]+/)
    .filter((x) => x !== '')
    .map((x) => (x.startsWith('/') ? x : `/${x}`));
}

/** the pictures a UI-CHECK.md lists (`## Shots`, `## Walk shots`) with what each shows */
export function checkPictures(check: string): { file: string; what: string }[] {
  const out: { file: string; what: string }[] = [];
  for (const l of uiCheckList(check, 'Shots')) {
    const f = l.split(' | ');
    out.push({ file: (f[2] ?? '').trim(), what: `the page ${(f[0] ?? '').trim()} at ${(f[1] ?? '').trim()}px, as it opens` });
  }
  for (const l of uiCheckList(check, 'Walk shots')) {
    const f = l.split(' | ');
    out.push({ file: (f[f.length - 1] ?? '').trim(), what: `job ${(f[0] ?? '').trim()} at ${(f[1] ?? '').trim()}px, after step ${(f[2] ?? '').trim()} (${f.slice(3, -1).join(' | ').trim()})` });
  }
  return out;
}

/** copy every .md of a folder (subfolders kept) */
function copyDomain(from: string, to: string): number {
  let n = 0;
  const walk = (src: string, dst: string): void => {
    let ents;
    try {
      ents = readdirSync(src, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(`${src}/${e.name}`, `${dst}/${e.name}`);
      else if (e.isFile() && e.name.endsWith('.md')) {
        mkdirSync(dst, { recursive: true });
        copyFileSync(`${src}/${e.name}`, `${dst}/${e.name}`);
        n++;
      }
    }
  };
  walk(from, to);
  return n;
}

/** the room's text never names a hidden path (the checkout): it becomes `<the project>` */
function scrub(text: string, hide: string[]): string {
  const roots = new Set<string>();
  for (const h of hide) {
    if (h.length <= 1) continue;
    roots.add(h);
    try {
      roots.add(realpathSync(h));
    } catch {
      /* gone */
    }
  }
  let t = text;
  for (const r of [...roots].sort((a, b) => b.length - a.length)) t = t.split(r).join('<the project>');
  return t;
}

const SAFE_PNG = /^[A-Za-z0-9._-]+\.png$/;

/**
 * Build the room: a new folder outside the repo with copies of what the reviewer may read and
 * nothing else — no code, no plan, no SUMMARY, no path to the repo (docs/plan-acceptance.md §1).
 * The caller removes it (`acceptRoomRemove`). Returns its real path.
 */
export function acceptRoomBuild(r: RoomInput): string {
  const room = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-room-')));
  const put = (name: string, text: string): void => writeFileSync(path.join(room, name), scrub(text, r.hide));
  // the ids the reviewer names in req: and in the "Cannot test" lines (acceptReqs: the same text, the same ids)
  const reqs = acceptReqs(r.spec.text);
  const ids = reqs.length > 0
    ? `\n---\n\n## The requirement ids\n\nEach requirement above, with the id to name it by (in a scenario's req:, or a "Cannot test" line):\n\n${reqs.map((q) => `- ${q.id}: ${q.text}`).join('\n')}\n`
    : '';
  put('REQUIREMENTS.md', `# What was agreed for ${r.label}\n\nRead from: ${r.spec.read}\n\n---\n\n${r.spec.text.replace(/\n*$/, '\n')}${ids}`);
  put('JOBS.md', `# Who uses these screens, and the jobs they come to do\n\nuser: ${r.user !== '' ? r.user : '(not written down)'}\n\n## Jobs\n\n${r.jobs !== '' ? r.jobs : 'None written down.'}\n`);
  put('PAGES.md', `# The pages of ${r.label}\n\n${r.pages.map((x) => `- ${x}`).join('\n') || 'None listed.'}\n`);
  // the people who use the app and their world (docs/plan-film.md §5): text the project wrote, no
  // secrets by rule, scrubbed like the rest
  if ((r.personas ?? '') !== '' && isFile(r.personas as string)) put('PERSONAS.md', readFileSync(r.personas as string, 'utf8'));
  if (r.domainDir !== '' && copyDomain(r.domainDir, path.join(room, 'domain')) > 0) {
    // the domain files are text the project wrote: scrubbed too
    const scrubDir = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) scrubDir(f);
        else writeFileSync(f, scrub(readFileSync(f, 'utf8'), r.hide));
      }
    };
    scrubDir(path.join(room, 'domain'));
  }
  if (!r.judge) {
    const lines: string[] = [];
    mkdirSync(path.join(room, 'pictures'), { recursive: true });
    for (const x of r.pictures.list) {
      if (!SAFE_PNG.test(x.file) || !isFile(`${r.pictures.dir}/${x.file}`)) continue;
      copyFileSync(`${r.pictures.dir}/${x.file}`, path.join(room, 'pictures', x.file));
      lines.push(`- pictures/${x.file} — ${x.what}`);
    }
    put('PICTURES.md', `# Pictures of the screens as they are now\n\nWhat is on each screen, and what the buttons and fields are called.\n\n${lines.join('\n') || 'None.'}\n`);
  } else {
    const j = r.judge;
    const scen = j.tests.scenarios.map(scenarioText).join('\n\n');
    const cannot = j.tests.cannot.length > 0 ? j.tests.cannot.map((c) => `- ${c.id}: ${c.text}`).join('\n') : 'None.';
    put('SCENARIOS.md', `# Your scenarios\n\n## Scenarios\n\n${scen}\n\n## Cannot test on a screen\n\n${cannot}\n`);
    mkdirSync(path.join(room, 'walk'), { recursive: true });
    const out: string[] = [];
    for (const w of j.walk.walks) {
      if (!j.tests.scenarios.some((s) => s.id === w.id)) continue;
      out.push(`## ${w.id}`, '', w.done ? 'Walked to the end.' : `Stopped: ${w.stopped}`, '');
      for (const x of w.pictures) {
        if (!SAFE_PNG.test(x.file) || !isFile(`${j.walkDir}/${x.file}`)) continue;
        copyFileSync(`${j.walkDir}/${x.file}`, path.join(room, 'walk', x.file));
        out.push(`- walk/${x.file} — after step ${x.n}: ${x.label}`);
      }
      out.push('');
    }
    put('WALK.md', `# What the walk did\n\nEach scenario was walked in a browser, signed in, from its start page; a picture after each step.\n\n${out.join('\n')}`);
  }
  return room;
}

/** the personas file the room gets: the checkout's own, only when `personasState` is ok ('' = none) */
export function acceptPersonasFile(checkout: string): string {
  return checkout !== '' && personasState(checkout) === 'ok' ? `${checkout}/${PERSONAS_FILE}` : '';
}

/** remove a room (never anything else: only a folder whose name starts with gsdt-room-) */
export function acceptRoomRemove(room: string): void {
  if (room !== '' && path.basename(room).startsWith('gsdt-room-') && isDir(room)) rmSync(room, { recursive: true, force: true });
}

/**
 * The harder wall for each reviewer (docs/plan-acceptance.md "To check before the build", checked
 * 2026-12-08 with codex-cli 0.170.0 and Claude Code 2.1.339):
 *  - Codex: a permission profile that may read only the room, the paths common tools need
 *    (`:minimal`) and Codex's own program folder (its file helper re-runs it), with no network.
 *    When the user's Codex config sets `sandbox_mode`, Codex ignores profiles: then `-s read-only`.
 *  - Claude: `--restricted` keeps the file tools inside the working folder (the room).
 */
export type RoomWall = { readRoots: string[]; codexLegacy: boolean; mcpOff: string[] };

/**
 * The MCP servers a Codex config.toml defines: `[mcp_servers.<name>]` (and its subtables), a
 * `<name> = { … }` line under `[mcp_servers]`, and a top-level `mcp_servers.<name>.<key> = …`.
 * Names may be bare or "quoted". The room run turns each one off (reviewerRun's `mcpOff`).
 */
export function codexMcpNames(conf: string): string[] {
  const NAME = '([A-Za-z0-9_-]+|"(?:[^"\\\\]|\\\\.)*")';
  const unq = (n: string): string => (n.startsWith('"') ? (JSON.parse(n) as string) : n);
  const out = new Set<string>();
  let table = '';
  for (const l of lf(conf).split('\n')) {
    const t = /^[ \t]*\[\[?[ \t]*([^\]]*?)[ \t]*\]\]?[ \t]*(#.*)?$/.exec(l);
    if (t) {
      table = (t[1] as string).replace(/[ \t]*\.[ \t]*/g, '.');
      const m = new RegExp(`^mcp_servers\\.${NAME}(\\.|$)`).exec(table);
      if (m) out.add(unq(m[1] as string));
      continue;
    }
    if (table === 'mcp_servers') {
      const m = new RegExp(`^[ \\t]*${NAME}[ \\t]*(=|\\.)`).exec(l);
      if (m) out.add(unq(m[1] as string));
    } else if (table === '') {
      const m = new RegExp(`^[ \\t]*mcp_servers[ \\t]*\\.[ \\t]*${NAME}[ \\t]*[.=]`).exec(l);
      if (m) out.add(unq(m[1] as string));
    }
  }
  return [...out];
}
export function acceptRoomWall(env: NodeJS.ProcessEnv = process.env): RoomWall {
  const roots = new Set<string>();
  const exe = commandOnPath('codex');
  if (exe !== null) {
    roots.add(path.dirname(exe));
    try {
      const real = realpathSync(exe);
      roots.add(path.dirname(real));
      // an npm install runs a native program further inside node_modules
      const i = real.lastIndexOf(`${path.sep}node_modules${path.sep}`);
      if (i >= 0) roots.add(real.slice(0, i + `${path.sep}node_modules`.length));
    } catch {
      /* a broken link: the run says so */
    }
  }
  const home = env.CODEX_HOME && env.CODEX_HOME !== '' ? env.CODEX_HOME : path.join(env.HOME || homedir(), '.codex');
  const conf = readText(path.join(home, 'config.toml')) ?? '';
  return { readRoots: [...roots], codexLegacy: /^[ \t]*sandbox_mode[ \t]*=/m.test(conf), mcpOff: codexMcpNames(conf) };
}

// ── the step ────────────────────────────────────────────────────────────────

export type AcceptState = 'none' | 'missing' | 'stale' | 'failed' | 'ok';
export type AcceptStep = {
  /** the step is open (missing, stale or failed) */
  open: boolean;
  state: AcceptState;
  /** in words */
  why: string;
  /** state ok: the `unclear` lines, for verify-work to ask the user (`A3 — <name>: <saw>`) */
  unclear: string[];
  /** state ok: the requirements no scenario tested (`R7 — <text>`), for verify-work to ask the user too (unset = none) */
  untested?: string[];
  /** state failed because the last run could not run (`status: error`), not because a line failed */
  error: boolean;
  /** state none because there is nothing to test against: no <P>-SPEC.md and no roadmap section */
  noRequirements?: boolean;
};

/** why a phase has no owner test when it has no requirements (acceptStep's none, gsdt-accept run's exit 3) */
export function acceptNoRequirements(p: string): string {
  return `nothing to test against: no ${p}-SPEC.md and no section for the phase in .planning/ROADMAP.md`;
}

/**
 * Doctor T040 for a phase already merged (docs/plan-acceptance.md §6): debt only when its
 * <P>-ACCEPTANCE.md has a fail line with no ## Owner line. Never status: error (a test that could
 * not run never ran, and nothing could clear it: overrule needs a fail line, an audit never writes
 * the phase file), never missing or stale: under `flow = strict` the finish refuses an open step,
 * so a merged phase without the file was landed before the step existed. null = no debt.
 */
export function acceptMergedFailed(checkout: string, pd: string, p: string, main: string = findMain(checkout) || checkout): { ids: string[]; why: string } | null {
  if (acceptStep(checkout, pd, p, main, undefined, true).state === 'none') return null;
  const t = readText(acceptFiles(pd, p).acc);
  if (t === null) return null;
  if (acceptanceProblem(acceptFiles(pd, p).acc) !== null) return null;
  const d = acceptParse(t);
  if (d.header.get('status') === 'error') return null;
  const over = acceptOverruled(d);
  const failed = d.results.filter((r) => r.verdict === 'fail' && !over.has(r.id));
  if (failed.length === 0) return null;
  return { ids: failed.map((r) => r.id), why: `failed: ${failed.map((r) => `${r.id} ${r.name}`).join('; ')}` };
}

/** `acceptance = off` in .gsd.conf (main checkout first, like ui_gates) */
export function acceptanceOff(checkout: string, main: string = findMain(checkout) || checkout): boolean {
  let v = confGet(main, 'acceptance');
  if (v === '') v = confGet(checkout, 'acceptance');
  return v === 'off';
}

/**
 * THE answer to "is the acceptance step open" (docs/plan-acceptance.md §6). States, in order:
 * none (no screens, ui_gates = off, acceptance = off, the phase's UI review is on the base, the
 * user agreed the pages cannot be checked: a skipped UI check leaves no app and no pictures to test
 * on, or there is nothing to test against: no <P>-SPEC.md and no section for the phase in
 * .planning/ROADMAP.md — the step could never become ok) → missing (no file, or one that does not count) → stale (another capture, other
 * requirements, or a `code:` line that is not the check's: the check ran again on changed code;
 * a file with no `code:` line, from before the line, is not stale for it) → failed (status: error, or a fail line with no ## Owner line) → ok.
 *
 * `merged` = the phase is already on the base (doctor T040 reads the main checkout): its own UI
 * review is there by its merge, so the UI exemption is not asked — as doctor's other UI debt does
 * not ask it; `flow_since` / `flow_skip` leave out the phases from before the step.
 */
export function acceptStep(checkout: string, pd: string, p: string, main: string = findMain(checkout) || checkout, env?: NodeJS.ProcessEnv, merged = false): AcceptStep {
  const none = (why: string): AcceptStep => ({ open: false, state: 'none', why, unclear: [], error: false });
  const open = (state: AcceptState, why: string, error = false): AcceptStep => ({ open: true, state, why, unclear: [], error });
  if (!uiPhaseScreens(pd, p)) return none('the phase has no screens');
  if (uiGates(checkout, env) === 'off') return none('ui_gates = off');
  if (acceptanceOff(checkout, main)) return none('acceptance = off in .gsd.conf');
  if (!merged && uiExempt(checkout, pd, p, env)) return none(`the UI review of this phase (${p}-UI-REVIEW.md) is already on the base branch`);
  const F = acceptFiles(pd, p);
  if (uiFm(F.check, 'status') === 'skipped') return none(`the user agreed the pages cannot be checked (${path.basename(F.check)}: skipped)`);
  const spec = acceptSpec(checkout, pd, p);
  if (spec.text.trim() === '') return { ...none(acceptNoRequirements(p)), noRequirements: true };
  const name = path.basename(F.acc);
  if (!isFile(F.acc)) return open('missing', `the owner test never ran (no ${name})`);
  const doc = acceptParse(readText(F.acc) ?? '');
  if (doc.header.get('status') === 'error') return open('failed', `the last owner test could not run: ${doc.header.get('error') || 'no reason given'}`, true);
  const problem = acceptanceProblem(F.acc);
  if (problem !== null) return open('missing', problem);
  const cap = uiFm(F.check, 'capture');
  if ((doc.header.get('capture') ?? '') !== cap) return open('stale', `${name} tested other pictures (capture ${doc.header.get('capture') || '?'}, now ${cap || 'none'})`);
  // the same pictures can come from changed code: a file with a code: line is for that code only
  if (!carried(F.check).includes(doc.header.get('code') ?? '') && !acceptCodeSame(doc.header.get('code') ?? '', uiFm(F.check, 'code'))) return open('stale', `${name} tested older code (the UI check ran again on changed code)`);
  if ((doc.header.get('spec') ?? '') !== spec.hash) return open('stale', 'the requirements changed after the owner test');
  const over = acceptOverruled(doc);
  const failed = doc.results.filter((r) => r.verdict === 'fail' && !over.has(r.id));
  if (failed.length > 0) return open('failed', `failed: ${failed.map((r) => `${r.id} ${r.name}`).join('; ')}`);
  return { open: false, state: 'ok', why: '', unclear: acceptUnclear(pd, p), untested: acceptUntested(pd, p), error: false };
}

// ── the sheet: the owner test's lines on top of `gsdt-ui sheet` ─────────────

const HTML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESC[c] ?? c);
export const ACCEPT_SHEET_START = '<!-- gsdt-accept:start -->';
export const ACCEPT_SHEET_END = '<!-- gsdt-accept:end -->';

/**
 * The owner test's block for the sheet (HTML, every text escaped), or '' when <P>-ACCEPTANCE.md does
 * not count for the check's capture (no file, a file that does not count, another capture, or a
 * `code:` line that is not the check's): the
 * owner's yes on the pages is given with the result lines in view. An overruled fail says so.
 */
export function acceptSheetBlock(pd: string, p: string, walkDir?: string): string {
  const F = acceptFiles(pd, p);
  if (acceptanceProblem(F.acc) !== null) return '';
  const d = acceptParse(readText(F.acc) ?? '');
  const cap = uiFm(F.check, 'capture');
  if (cap === '' || (d.header.get('capture') ?? '') !== cap || (!carried(F.check).includes(d.header.get('code') ?? '') && !acceptCodeSame(d.header.get('code') ?? '', uiFm(F.check, 'code')))) return '';
  const over = acceptOverruled(d);
  const n = (v: string): number => d.results.filter((r) => r.verdict === v).length;
  const color: Record<string, string> = { pass: '#15803d', fail: '#b91c1c', unclear: '#a16207' };
  const li = d.results.map((r) => {
    const pic = r.picture !== '' && SAFE_PNG.test(r.picture) && isFile(`${walkDir ?? F.walkDir}/${r.picture}`)
      ? ` (<a href="accept/${encodeURIComponent(r.picture)}">${escHtml(r.picture)}</a>)`
      : r.picture !== '' ? ` (${escHtml(r.picture)})` : '';
    const owner = over.has(r.id) ? ` — <b>accepted by the owner:</b> ${escHtml(over.get(r.id) as string)}` : '';
    return `<li><b style="color:${color[r.verdict] ?? '#18181b'}">${escHtml(r.verdict)}</b> · ${escHtml(r.id)} ${escHtml(r.name)} — ${escHtml(r.saw)}${pic}${owner}</li>`;
  });
  const cov = acceptCoverage(d.results, 'they are for you to try', d.reqs);
  const covHtml = `<p>${escHtml(cov.line)}.</p>${cov.warning !== '' ? `\n<p><b style="color:#a16207">⚠ ${escHtml(cov.warning)}.</b></p>` : ''}`;
  return `${ACCEPT_SHEET_START}
<p class="part">The owner test</p>
<p>${escHtml(d.header.get('reviewer') ?? '')} played the business owner and never saw the code (${escHtml(d.header.get('read') ?? '')}): ${n('pass')} pass, ${n('fail')} fail, ${n('unclear')} unclear.</p>
${covHtml}
<ul>${li.join('')}</ul>
${ACCEPT_SHEET_END}
`;
}

/** put the block on top of a sheet (under its title and status line), replacing an older one; '' removes it */
export function acceptSheetApply(html: string, block: string): string {
  let h = html;
  const a = h.indexOf(ACCEPT_SHEET_START);
  const b = h.indexOf(ACCEPT_SHEET_END);
  if (a >= 0 && b > a) {
    let e = b + ACCEPT_SHEET_END.length;
    if (h[e] === '\n') e++;
    h = h.slice(0, a) + h.slice(e);
  }
  if (block === '') return h;
  // under the status line of the check's sheet; else right after <body>
  const st = h.indexOf('<span class="status">');
  let at = st >= 0 ? h.indexOf('\n', st) + 1 : 0;
  if (at <= 0) {
    const body = h.indexOf('<body>');
    if (body < 0) return h;
    at = h.indexOf('\n', body) + 1 || body + '<body>'.length;
  }
  return h.slice(0, at) + block + h.slice(at);
}

// ── the pipeline: room → run 1 → walk → run 2 → retry round → results ────────
// Every input is a parameter (`AcceptRun`): the pipeline reads and writes only the files it is
// given and never assumes a phase worktree. `gsdt-accept run` gathers the inputs from the phase.

/** where the test keeps its files: the scenarios, the results, the walk record and its pictures */
export type AcceptPaths = { tests: string; acc: string; walk: string; walkDir: string; roomMark: string };
export function acceptPaths(F: AcceptFiles): AcceptPaths {
  return { tests: F.tests, acc: F.acc, walk: F.walk, walkDir: F.walkDir, roomMark: `${F.walkDir}/.room` };
}

/** walk some scenarios at one width into a folder: the runner's report, or why it could not run */
export type AcceptWalker = (scenarios: TaskDef[], width: number, outDir: string) => { ok: true; report: string } | { ok: false; error: string };

/** the test could not run: the caller records status: error (acceptRecordError) and exits 3 */
export class AcceptCannot extends Error {
  reason: string;
  detail: string;
  next: string;
  constructor(reason: string, detail: string, next: string) {
    super(`${reason}: ${detail}`);
    this.reason = reason;
    this.detail = detail;
    this.next = next;
  }
}
/** a fallback answer that does not count: nothing is recorded */
export class AcceptNotTaken extends Error {}

export type AcceptRun = {
  /** the phase number as typed (the files' text names `gsdt-accept run <n>`) and the file prefix */
  n: string;
  p: string;
  /** how the briefs name what is tested: "phase 7" */
  label: string;
  spec: AcceptSpec;
  /** what the reviewer may read, besides the requirements */
  room: Omit<RoomInput, 'label' | 'spec' | 'judge'>;
  /** what the pictures are of (the check's capture): a new one walks the kept scenarios again (only changed walks are judged again) */
  capture: string;
  /** the check's `code:` (uiInputsState): changed code walks the kept scenarios again, as `capture` ('' / unset = none: an audit) */
  code?: string;
  width: number;
  paths: AcceptPaths;
  walker: AcceptWalker;
  /** the reviewer: review_provider, the name the files carry, the wall, the env names it never gets */
  rp: string;
  who: string;
  /** the reviewer is the builder's own AI (reviewerFor's warning): the files say same-ai: yes */
  sameAi?: boolean;
  wall: ReviewerRoom;
  secrets: string[];
  fresh: boolean;
  /** --print-brief: build the room, keep it, print the brief the test waits for */
  printBrief: boolean;
  /** --from: a fallback helper's answer for the stage the test waits for (null = none) */
  from: string | null;
  /** the command line the messages name: "gsdt-accept run 7" */
  cmd: string;
  note: (s: string) => void;
  print: (s: string) => void;
  /** an audit (`gsdt-accept audit`): the files name `cmd` and carry no owner lines */
  audit?: boolean;
  /** the wall check: the platform it runs on (default process.platform) and its timeout per read */
  platform?: string;
  wallTimeoutMs?: number;
};
export type AcceptOutcome =
  /** `kept` = no reviewer was asked: every scenario was walked again with the same screens (`walked` of them, last judged on `judged`) */
  | { kind: 'done'; results: AcceptResult[]; owner: AcceptOwner[]; kept?: { walked: number; judged: string } }
  | { kind: 'waiting'; what: string }
  | { kind: 'printed' };

/** where the test stands: what it waits for next */
export type AcceptStage =
  | { stage: 'tests' }
  | { stage: 'walk'; tests: AcceptTests; need: TaskDef[] }
  /** `kept` = the verdicts that stand without a new judging (their walk is the same as the one judged): not asked */
  | { stage: 'judge'; tests: AcceptTests; walk: AcceptWalk; ids: string[]; kept: AcceptResult[] }
  | { stage: 'judge-retry'; tests: AcceptTests; walk: AcceptWalk; ids: string[]; prior: AcceptResult[] }
  /** every scenario walked again with the same screens: every verdict stands, no reviewer call (`judged` = the date of the last judging) */
  | { stage: 'kept'; tests: AcceptTests; walk: AcceptWalk; results: AcceptResult[]; judged: string }
  /** no scenario, only "cannot test" lines: nothing to walk or judge (each is recorded unclear) */
  | { stage: 'no-walk'; tests: AcceptTests }
  | { stage: 'done' };

/** the date of the last judging a result file holds: its `judged:` when it kept every verdict, else its `date:` */
function lastJudged(d: AcceptDoc): string {
  const kept = (d.header.get('kept') ?? '').split(/[ \t]+/).filter((x) => x !== '');
  const all = kept.length > 0 && d.results.every((r) => kept.includes(r.id));
  return (all ? d.header.get('judged') : undefined) || d.header.get('date') || '?';
}

/**
 * Which verdicts of a result file stand for the walk there now (docs/plan-acceptance.md §3). A verdict
 * stands only while its scenario's own walk is the same as the one it was judged on: the same
 * scenario (its hash: the steps and the texts it expects) and the same print (acceptWalkSig: the
 * width, done or the same stop, the same pictures byte for byte) — both as `## Walks judged` recorded
 * them at the judging, never the picture files, which the new walk overwrote. `byPrint` false (the
 * same capture and code: the walk was not done again) compares the scenario only. A scenario with no
 * result line, a `retry`, or no `## Walks judged` line (a file from before the section) is changed.
 */
export function acceptKeep(d: AcceptDoc, tests: AcceptTests, walk: AcceptWalk, byPrint: boolean): { kept: AcceptResult[]; changed: string[] } {
  const width = walk.header.get('width') ?? '';
  const kept: AcceptResult[] = [];
  const changed: string[] = [];
  for (const sc of tests.scenarios) {
    const r = d.results.find((x) => x.id === sc.id);
    const was = d.walks.find((x) => x.id === sc.id);
    const w = walk.walks.find((x) => x.id === sc.id);
    const same =
      r !== undefined && r.verdict !== 'retry' && was !== undefined && was.scen === scenarioHash(sc) &&
      (!byPrint || (w !== undefined && w.hash === was.scen && acceptWalkSig(w, width) === was.sig));
    if (same) kept.push(r as AcceptResult);
    else changed.push(sc.id);
  }
  return { kept, changed };
}

/** what each scenario of the walk there now is judged on (`## Walks judged`); a walk with no print is left out */
export function acceptJudgedWalks(tests: AcceptTests, walk: AcceptWalk): AcceptJudgedWalk[] {
  const width = walk.header.get('width') ?? '';
  const out: AcceptJudgedWalk[] = [];
  for (const sc of tests.scenarios) {
    const w = walk.walks.find((x) => x.id === sc.id);
    const sig = w !== undefined && w.hash === scenarioHash(sc) ? acceptWalkSig(w, width) : '';
    if (sig !== '') out.push({ id: sc.id, scen: scenarioHash(sc), sig });
  }
  return out;
}

/**
 * Where the test stands. `code` = the check's `code:` ('' = none: an audit): a walk or a result file
 * whose `code:` line differs is for older code and is done again (acceptCodeSame: a file with no
 * `code:` line counts as current).
 *
 * A result file for another capture or code (stale), with the same requirements: the kept scenarios
 * are walked again (no model), and only those whose walk changed go to the reviewer (acceptKeep);
 * when none changed, the stage is `kept` — no reviewer call. The "cannot test" lines are judged from
 * any picture: asked again only when at least one scenario's walk changed. Changed requirements
 * start over (`tests`), and so does `fresh`.
 */
export function acceptStage(paths: AcceptPaths, spec: AcceptSpec, capture: string, width: number, fresh: boolean, code = ''): AcceptStage {
  const tests = acceptTestsRead(paths.tests);
  if (fresh || tests === null || tests.problems.length > 0 || (tests.header.get('spec') ?? '') !== spec.hash) return { stage: 'tests' };
  const t = readText(paths.acc);
  const d = t !== null ? acceptParse(t) : null;
  const mine = d !== null && (d.header.get('capture') ?? '') === capture && (d.header.get('spec') ?? '') === spec.hash && acceptCodeSame(d.header.get('code') ?? '', code);
  if (tests.scenarios.length === 0) return mine && acceptanceProblem(paths.acc) === null ? { stage: 'done' } : { stage: 'no-walk', tests };
  const walk = acceptWalkRead(paths.walk);
  const same = walk !== null && (walk.header.get('capture') ?? '') === capture && (walk.header.get('width') ?? '') === String(width) && acceptCodeSame(walk.header.get('code') ?? '', code);
  const need = tests.scenarios.filter((s) => !same || !(walk as AcceptWalk).walks.some((w) => w.id === s.id && w.hash === scenarioHash(s)));
  if (need.length > 0 || walk === null) return { stage: 'walk', tests, need: need.length > 0 ? need : tests.scenarios };
  const cannotIds = tests.cannot.map((c) => c.id);
  const all = [...tests.scenarios.map((s) => s.id), ...cannotIds];
  const judgeAll: AcceptStage = { stage: 'judge', tests, walk, ids: all, kept: [] };
  if (d === null) return judgeAll;
  if (mine && d.header.get('status') === 'retry') {
    const ids = d.results.filter((r) => r.verdict === 'retry').map((r) => r.id);
    if (ids.length > 0) return { stage: 'judge-retry', tests, walk, ids, prior: d.results };
  }
  if (acceptanceProblem(paths.acc) !== null) return judgeAll;
  if (mine) {
    // the same capture and code: done — unless a scenario was changed in the tests file after its
    // judging (a file from before ## Walks judged cannot tell: done, as before)
    if (d.walks.length === 0) return { stage: 'done' };
    const k = acceptKeep(d, tests, walk, false);
    if (k.changed.length === 0) return { stage: 'done' };
    return { stage: 'judge', tests, walk, ids: [...k.changed, ...cannotIds], kept: k.kept };
  }
  // stale for the capture or the code, with the same requirements: judge only what changed
  if ((d.header.get('spec') ?? '') !== spec.hash) return judgeAll;
  const k = acceptKeep(d, tests, walk, true);
  if (k.changed.length > 0) return { stage: 'judge', tests, walk, ids: [...k.changed, ...cannotIds], kept: k.kept };
  // every walk is the same: the "cannot test" lines stand too (none missing)
  const cannotKept = cannotIds.map((id) => d.results.find((r) => r.id === id));
  if (cannotKept.some((r) => r === undefined || r.verdict === 'retry')) {
    return { stage: 'judge', tests, walk, ids: cannotIds.filter((id, i) => cannotKept[i] === undefined || cannotKept[i]?.verdict === 'retry'), kept: [...k.kept, ...(cannotKept.filter((r) => r !== undefined && r.verdict !== 'retry') as AcceptResult[])] };
  }
  return { stage: 'kept', tests, walk, results: [...k.kept, ...(cannotKept as AcceptResult[])], judged: lastJudged(d) };
}

/**
 * The owner lines of the results file there now, each with the failure it is about: they hold while the
 * scenario does, also over a test that could not run; new steps from a retry round end them. A line from before the
 * failure was kept gets the one that stands beside it now; with none there, nobody can tell, and it goes.
 */
export function acceptOwnerLines(acc: string): AcceptOwner[] {
  const t = readText(acc);
  if (t === null) return [];
  const d = acceptParse(t);
  return d.owner.flatMap((o) => {
    const seen = acceptSeen(d, o);
    return seen === '' ? [] : [{ ...o, seen }];
  });
}
/** the failure an owner line is about: kept with it, or, in a file from before that, the one that stands beside it ('' = none) */
export function acceptSeen(d: AcceptDoc, o: AcceptOwner): string {
  const r = d.results.find((x) => x.id === o.id && x.verdict === 'fail');
  return o.seen ?? (r === undefined ? '' : acceptFailure(r));
}

/** record status: error — never an older pass left in place; the owner lines are kept */
export function acceptRecordError(paths: AcceptPaths, o: { n: string; p: string; who: string; reason: string; detail: string; by?: string; label?: string; sameAi?: boolean }): void {
  mkdirSync(path.dirname(paths.acc), { recursive: true });
  const owner = o.by !== undefined ? [] : acceptOwnerLines(paths.acc);
  writeFileSync(paths.acc, acceptText({ n: o.n, p: o.p, reviewer: o.who, sameAi: o.sameAi, status: 'error', reason: o.reason, error: o.detail, date: domainToday(), results: [], owner, by: o.by, label: o.label }));
}

/** set by src/foreman-accept.ts: this program runs in a sandbox with no internet, and the reviewer is asked through this folder */
export const REVIEWS_ENV = 'GSDT_REVIEWS';
export type ReviewSaid = { answer: string } | { reason: string; detail: string };
function askOutside(dir: string, room: string, brief: string): ReviewSaid {
  const id = randomUUID(), asks = `${dir}/t/reviews`;
  writeFileSync(`${asks}/${id}.tmp`, JSON.stringify({ room, brief }));
  renameSync(`${asks}/${id}.tmp`, `${asks}/${id}.json`);
  const beat = new Int32Array(new SharedArrayBuffer(4));
  for (const end = Date.now() + 50 * 60_000; Date.now() < end; Atomics.wait(beat, 0, 0, 200)) {
    const t = readText(`${dir}/r/${id}.json`);
    if (t !== null) return JSON.parse(t) as ReviewSaid;
  }
  return { reason: 'reviewer-failed', detail: 'no answer came from outside the sandbox' };
}

/** run the reviewer once in the room; the answer, or AcceptCannot */
export function acceptAsk(rp: string, room: string, brief: string, wall: ReviewerRoom, secrets: string[], next: string): string {
  if (rp === '') throw new AcceptCannot('ambiguous-provider', REVIEW_PROVIDER_AMBIGUOUS, '');
  const outside = process.env[REVIEWS_ENV] ?? '';
  if (outside !== '') {
    const said = askOutside(outside, room, brief);
    if ('answer' in said) return said.answer;
    throw new AcceptCannot(said.reason, said.detail, next);
  }
  const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-accept-'));
  try {
    const outFile = path.join(tmp, 'answer.md');
    const rs = reviewerRun(rp, room, outFile, wall);
    if (rs === null) throw new AcceptCannot('no-run-for-provider', `review_provider = ${rp} has no run in this build`, next);
    if (commandOnPath(rs.cmd) === null) throw new AcceptCannot('not-installed', `${rs.cmd} is not on PATH`, next);
    // the {env:NAME} values of the sign-in and the jobs never reach the reviewer
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const k of secrets) delete env[k];
    Object.assign(env, rs.env);
    const r = spawnSync(rs.cmd, rs.args, { cwd: room, input: brief, env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 45 * 60 * 1000 });
    const stderr = r.stderr ?? '';
    const answer = rs.output === 'file' ? (readText(outFile) ?? '') : lf(r.stdout ?? '');
    const failed = r.error !== undefined || r.status !== 0;
    const empty = answer.trim() === '';
    if (GAP_USAGE_LIMIT_RE.test(answer) || ((failed || empty) && GAP_USAGE_LIMIT_RE.test(stderr))) {
      throw new AcceptCannot('usage-limit', `${rp} hit its usage limit`, next);
    }
    if (failed) {
      const errorCode = (r.error as NodeJS.ErrnoException | undefined)?.code;
      const detail = errorCode !== undefined ? `process error ${errorCode}`
        : r.signal !== null ? `terminated by ${r.signal}`
        : r.status !== null ? `exit ${r.status}` : 'process did not complete';
      // The error detail is committed in the acceptance record. Keep reviewer output out of it.
      throw new AcceptCannot('reviewer-failed', `${rp} did not complete the review (${detail})`, next);
    }
    if (empty) throw new AcceptCannot('empty', `${rp} gave no answer`, next);
    return answer;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Does the room's wall hold? Asked once per owner test, before the first reviewer stage, when the
 * reviewer is Codex with the permission profile (not `codexLegacy`). No model call: `codex sandbox`
 * runs `cat` inside the SAME profile the run gets (`roomWallCheckArgv`): a file the check writes into
 * the room must be read, and a file it writes into a second throwaway folder outside the room must
 * not. The first half proves the sandbox really ran; the second that it walls. Anything else — no
 * `sandbox` subcommand, an error, a timeout — is no wall either. Removes both probe files.
 * null = the wall holds; else what happened, in words.
 */
export function acceptWallCheck(room: string, wall: ReviewerRoom, timeoutMs = 20_000): string | null {
  const token = (): string => `gsdt-wall-${randomBytes(8).toString('hex')}`;
  const outside = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-wallprobe-')));
  const inFile = path.join(room, '.gsdt-wall-probe');
  const outFile = path.join(outside, 'probe.txt');
  const inTok = token();
  const outTok = token();
  try {
    writeFileSync(inFile, `${inTok}\n`);
    writeFileSync(outFile, `${outTok}\n`);
    const cat = (file: string): SpawnSyncReturns<string> =>
      spawnSync('codex', roomWallCheckArgv(room, wall.readRoots, ['cat', file]), { cwd: room, input: '', encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs });
    const how = (r: SpawnSyncReturns<string>): string => {
      const e = r.error as (Error & { code?: string }) | undefined;
      if (e?.code === 'ETIMEDOUT') return `it did not end within ${Math.round(timeoutMs / 1000)} s`;
      if (e) return e.message;
      const last = String(r.stderr ?? '').trim().split('\n').slice(-1)[0] ?? '';
      return `exit ${r.status ?? r.signal ?? '?'}${last !== '' ? `: ${last}` : ''}`;
    };
    const update = 'Codex or the toolkit needs an update; the reviewer was not started';
    const inside = cat(inFile);
    if (inside.error || inside.status !== 0 || !String(inside.stdout ?? '').includes(inTok)) {
      return `the wall check (codex sandbox) could not read a file inside the room (${how(inside)}): ${update}`;
    }
    const out = cat(outFile);
    if (String(out.stdout ?? '').includes(outTok)) return `codex sandbox read a file outside the room: the room has no wall (Codex may have dropped the permission keys the toolkit passes with -c): ${update}`;
    if (out.error) return `the wall check (codex sandbox) did not finish reading a file outside the room (${how(out)}): ${update}`;
    if (out.status === 0) return `the wall check (codex sandbox) gave no clear answer for a file outside the room (exit 0, nothing read): ${update}`;
    return null;
  } finally {
    rmSync(inFile, { force: true });
    rmSync(outside, { recursive: true, force: true });
  }
}

const isoNow = (): string => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * Run the owner test from where it stands to its end, or to the next stage that waits for a
 * fallback helper. Throws AcceptCannot (the caller records status: error) or AcceptNotTaken.
 */
export function acceptPipeline(r: AcceptRun): AcceptOutcome {
  const P = r.paths;
  const fallback = r.printBrief || r.from !== null;
  const fallbackNext = `a reviewer that cannot run here: start a fresh helper (how to start one: gsdt-rules helper) that has not seen the code being made, give it the text of ${r.cmd} --print-brief, save its answer to a file, then: ${r.cmd} --from <file> --reviewer "<your agent> (fallback: <why>)"`;
  const dropOldRoom = (): void => {
    acceptRoomRemove((readText(P.roomMark) ?? '').trim());
    rmSync(P.roomMark, { force: true });
  };
  let fromLeft = r.from;
  if (fromLeft !== null) dropOldRoom();
  // the wall is checked once, before the reviewer first enters a room (acceptWallCheck)
  let wallChecked = false;
  const checkWall = (room: string): void => {
    if (wallChecked) return;
    wallChecked = true;
    if (r.rp !== 'codex' || r.wall.codexLegacy) return;
    if ((process.env[REVIEWS_ENV] ?? '') !== '') return; // checked out there, on the room the reviewer really gets
    // Windows: `codex sandbox` has its own sandbox there (its `uninstall` subcommand names a Windows
    // one) and the check's shape was never tried on it, so it is not run there; the run is as before.
    if ((r.platform ?? process.platform) === 'win32') return;
    // not on PATH: acceptAsk says not-installed
    if (commandOnPath('codex') === null) return;
    const bad = acceptWallCheck(room, r.wall, r.wallTimeoutMs);
    if (bad !== null) throw new AcceptCannot('no-wall', bad, `update Codex, or the toolkit (gsdt-update), then ${r.cmd} again; until then, ${fallbackNext}`);
  };
  // an audit's files name its own command and what it tested
  const by: { by?: string; label?: string } = r.audit ? { by: r.cmd, label: r.label } : {};

  /** one reviewer stage: the automatic run (with one send-back), the fallback's answer, or the printed brief */
  // `soft` = problems that send the answer back once, and are recorded (not an error) when they stay
  const answerFor = (room: string, brief: (roomPath: string) => string, parse: (a: string) => string[], soft: (a: string) => string[] = () => []): string | null => {
    if (r.printBrief) {
      mkdirSync(P.walkDir, { recursive: true });
      dropOldRoom();
      writeFileSync(P.roomMark, `${room}\n`);
      r.print(brief(room));
      return null;
    }
    if (fromLeft !== null) {
      const a = fromLeft;
      fromLeft = null;
      acceptRoomRemove(room);
      if (GAP_USAGE_LIMIT_RE.test(a)) throw new AcceptNotTaken('the helper hit its usage limit');
      if (a.trim() === '') throw new AcceptNotTaken('the answer is empty');
      const bad = parse(a);
      if (bad.length > 0) throw new AcceptNotTaken(bad.slice(0, 5).join('; '));
      return a;
    }
    if (fallback) {
      // the fallback answer was used: the next reviewer stage waits for the helper again
      acceptRoomRemove(room);
      return null;
    }
    try {
      checkWall(room);
      const b = brief('');
      let a = acceptAsk(r.rp, room, b, r.wall, r.secrets, fallbackNext);
      let bad = parse(a);
      const gaps = bad.length === 0 ? soft(a) : [];
      if (bad.length > 0 || gaps.length > 0) {
        r.note(bad.length > 0 ? `  the answer could not be used (${bad.length} problem(s)): sent back once` : `  the answer leaves requirements out (${gaps.length} problem(s)): sent back once`);
        a = acceptAsk(r.rp, room, sendBack(b, a, [...bad, ...gaps]), r.wall, r.secrets, fallbackNext);
        bad = parse(a);
        if (bad.length > 0) throw new AcceptCannot('incomplete', `${r.rp}'s answer could not be used twice: ${bad.slice(0, 5).join('; ')}`, fallbackNext);
      }
      return a;
    } finally {
      acceptRoomRemove(room);
    }
  };
  const roomOf = (judge?: RoomInput['judge']): string => acceptRoomBuild({ ...r.room, label: r.label, spec: r.spec, judge });

  const code = r.code ?? '';
  // the requirement ids (acceptReqs: the same text, the same ids); [] = none found: lines are counted as before
  const reqs = acceptReqs(r.spec.text);
  /** the record per requirement, for the scenarios the TESTS file was written against (none recorded: no record) */
  const recOf = (tests: AcceptTests, results: AcceptResult[]): AcceptReqLine[] => (tests.reqs !== null ? acceptReqRecord(tests.reqs, tests, results) : []);
  let fresh = r.fresh;
  let st = acceptStage(P, r.spec, r.capture, r.width, fresh, code);
  for (let guard = 0; guard < 8 && st.stage !== 'done'; guard++) {
    if (st.stage === 'tests') {
      const room = roomOf();
      const hasDomain = isDir(`${room}/domain`);
      const hasPersonas = isFile(`${room}/PERSONAS.md`);
      if (!fallback) r.note(`▶ ${r.rp} writes the owner test of ${r.label} (in a room with no code)…`);
      const a = answerFor(
        room,
        (x) => testsBrief({ n: r.n, label: r.label, read: r.spec.read, thin: r.spec.thin ?? !r.spec.read.endsWith('-SPEC.md'), domain: hasDomain, personas: hasPersonas, room: x, max: ACCEPT_MAX, reqIds: reqs.map((q) => q.id) }),
        (x) => acceptScenariosParse(x).problems,
        (x) => acceptReqGaps(acceptScenariosParse(x), reqs),
      );
      if (a === null) return r.printBrief ? { kind: 'printed' } : { kind: 'waiting', what: 'the scenarios' };
      const t = acceptScenariosParse(a);
      mkdirSync(path.dirname(P.tests), { recursive: true });
      writeFileSync(P.tests, acceptTestsText({ n: r.n, spec: r.spec.hash, reviewer: r.who, date: domainToday(), scenarios: t.scenarios, cannot: t.cannot, ...by, reqs }));
      // still left out after the send-back: recorded (no test), never an error
      const left = acceptReqRecord(reqs, t, []).filter((q) => q.state === 'no test').map((q) => q.id);
      if (left.length > 0) r.note(`  ⚠ no scenario and no "cannot test" line names ${left.join(', ')}: recorded as no test, for verify-work`);
      // new scenarios: the old results and the owner's word on them no longer hold
      rmSync(P.acc, { force: true });
      rmSync(P.walk, { force: true });
      r.note(`✔ ${path.basename(P.tests)}: ${t.scenarios.length} scenario(s), ${t.cannot.length} that no screen shows`);
      fresh = false;
    } else if (st.stage === 'walk') {
      const wk = st;
      r.note(`▶ walking ${wk.need.length} scenario(s) at ${r.width}px…`);
      const w = r.walker(wk.need, r.width, P.walkDir);
      if (!w.ok) throw new AcceptCannot('walk', w.error, `fix it, then ${r.cmd} again`);
      const hashes = new Map(wk.need.map((s) => [s.id, scenarioHash(s)] as [string, string]));
      const now = acceptWalkFromReport(w.report, hashes);
      // each picture's content, as this walk took it: the next walk is compared with this record
      // (the files themselves are overwritten by it)
      for (const x of now) for (const pic of x.pictures) pic.hash = SAFE_PNG.test(pic.file) ? acceptPictureHash(`${P.walkDir}/${pic.file}`) : '';
      const old = acceptWalkRead(P.walk);
      const keep = old !== null && (old.header.get('capture') ?? '') === r.capture && (old.header.get('width') ?? '') === String(r.width) && acceptCodeSame(old.header.get('code') ?? '', code)
        ? old.walks.filter((x) => !hashes.has(x.id) && wk.tests.scenarios.some((s) => s.id === x.id))
        : [];
      const walks = [...keep, ...now].sort((x, y) => parseInt(x.id.slice(1), 10) - parseInt(y.id.slice(1), 10));
      mkdirSync(P.walkDir, { recursive: true });
      writeFileSync(P.walk, acceptWalkText({ capture: r.capture, code, width: r.width, taken: isoNow(), walks, by: by.by }));
      const stopped = now.filter((x) => !x.done).length;
      r.note(`  ${now.length - stopped} walked to the end${stopped > 0 ? `, ${stopped} stopped (the judge sees where and why)` : ''}`);
    } else if (st.stage === 'kept') {
      // every scenario was walked again and its screens are the same as when judged: every verdict
      // stands (a fail too, and the owner's lines). No room, no wall check, no reviewer call.
      const owner = r.audit ? [] : acceptOwnerLines(P.acc);
      const results = st.results;
      mkdirSync(path.dirname(P.acc), { recursive: true });
      writeFileSync(P.acc, acceptText({
        n: r.n, p: r.p, reviewer: readHeader(P.acc, 'reviewer') || r.who, sameAi: readHeader(P.acc, 'same-ai') === 'yes', capture: r.capture, code, spec: r.spec.hash, read: r.spec.read, date: domainToday(), results, owner, ...by,
        status: acceptStatusOf(results), walks: acceptJudgedWalks(st.tests, st.walk), kept: results.map((x) => x.id), judged: st.judged, reqs: recOf(st.tests, results),
      }));
      return { kind: 'done', results, owner, kept: { walked: st.tests.scenarios.length, judged: st.judged } };
    } else if (st.stage === 'no-walk') {
      // every requirement is a "cannot test" line: no scenario to walk, no picture to judge. Each line
      // is recorded unclear (what a judge could only say with no picture), so verify-work asks the
      // owner about them; the result counts (passed: nothing failed; 0 lines judged on a screen).
      const results: AcceptResult[] = st.tests.cannot.map((c) => ({ id: c.id, verdict: 'unclear', name: c.text, saw: 'no screen can show it: nothing was walked or judged', picture: '' }));
      const owner = r.audit ? [] : acceptOwnerLines(P.acc);
      mkdirSync(path.dirname(P.acc), { recursive: true });
      writeFileSync(P.acc, acceptText({ n: r.n, p: r.p, reviewer: r.who, sameAi: r.sameAi, capture: r.capture, code, spec: r.spec.hash, read: r.spec.read, date: domainToday(), results, owner, ...by, status: acceptStatusOf(results), reqs: recOf(st.tests, results) }));
      r.note(`  no scenario to walk: ${results.length} line(s) no screen shows, recorded unclear`);
      return { kind: 'done', results, owner };
    } else {
      const s = st;
      const retryRound = s.stage === 'judge-retry';
      const room = roomOf({ tests: s.tests, walk: s.walk, walkDir: P.walkDir });
      const cannotIds = s.tests.cannot.map((c) => c.id).filter((id) => s.ids.includes(id));
      const pictures = new Set(s.walk.walks.flatMap((w) => w.pictures.map((x) => x.file)));
      // a scenario's pass or fail cites one of its own pictures (a "cannot test" line any of them)
      const own = new Map(s.walk.walks.map((w) => [w.id, new Set(w.pictures.map((x) => x.file))] as [string, Set<string>]));
      // the verdicts that stand (their walk is the same as the one judged): not asked again
      const already = s.stage === 'judge' ? s.kept.map((x) => x.id) : [];
      // a scenario whose walk stopped early cannot pass
      const stopped = s.walk.walks.filter((w) => !w.done && s.ids.includes(w.id) && !cannotIds.includes(w.id)).map((w) => w.id);
      const opts = { ids: s.ids, cannot: cannotIds, retry: !retryRound, pictures, own, already, stopped };
      if (already.length > 0) r.note(`  ${already.length} verdict(s) stand: their screens are the same as when judged (${already.join(', ')})`);
      if (!fallback) r.note(`▶ ${r.rp} judges the pictures of ${s.ids.length} line(s)${retryRound ? ' (the retried scenarios)' : ''}…`);
      const a = answerFor(room, (x) => judgeBrief({ n: r.n, label: r.label, ids: s.ids, cannot: cannotIds, retry: !retryRound, room: x, already, stopped, personas: isFile(`${room}/PERSONAS.md`) }), (x) => acceptJudgeParse(x, opts).problems);
      if (a === null) return r.printBrief ? { kind: 'printed' } : { kind: 'waiting', what: retryRound ? 'the judging of the retried scenarios' : 'the judging' };
      const j = acceptJudgeParse(a, opts);
      const nameOf = (id: string): string => s.tests.scenarios.find((x) => x.id === id)?.name ?? s.tests.cannot.find((c) => c.id === id)?.text ?? id;
      const got: AcceptResult[] = j.results.map((x) => ({ id: x.id, verdict: x.verdict, name: nameOf(x.id), saw: x.saw, picture: x.picture }));
      const order = [...s.tests.scenarios.map((x) => x.id), ...s.tests.cannot.map((c) => c.id)];
      const results =
        s.stage === 'judge-retry'
          ? s.prior.map((x) => got.find((y) => y.id === x.id) ?? x)
          : [...s.kept, ...got].sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
      const owner = r.audit ? [] : acceptOwnerLines(P.acc);
      // kept lines: the date of their judging (the file there now) and their ids
      const keptIds = s.stage === 'judge' ? s.kept.map((x) => x.id) : [];
      const prevDoc = keptIds.length > 0 ? acceptParse(readText(P.acc) ?? '') : null;
      const base = {
        n: r.n, p: r.p, reviewer: r.who, sameAi: r.sameAi, capture: r.capture, code, spec: r.spec.hash, read: r.spec.read, date: domainToday(), results, owner, ...by,
        walks: r.audit ? [] : acceptJudgedWalks(s.tests, s.walk), kept: keptIds, judged: prevDoc !== null ? lastJudged(prevDoc) : undefined, reqs: recOf(s.tests, results),
      };
      if (j.retries.length > 0) {
        // the retried scenarios replace the old ones; they are walked and judged once more
        const scen = s.tests.scenarios.map((x) => j.retries.find((y) => y.id === x.id) ?? x);
        writeFileSync(P.tests, acceptTestsText({ n: r.n, spec: r.spec.hash, reviewer: s.tests.header.get('reviewer') ?? r.who, date: domainToday(), scenarios: scen, cannot: s.tests.cannot, ...by, reqs: s.tests.reqs }));
        // new steps are a new test, maybe of something else: a yes to what the old one showed does not go with it
        writeFileSync(P.acc, acceptText({ ...base, owner: owner.filter((o) => !j.retries.some((y) => y.id === o.id)), status: 'retry' }));
        r.note(`  ${j.retries.length} scenario(s) with new steps (${j.retries.map((y) => y.id).join(', ')}): walked and judged once more`);
      } else {
        writeFileSync(P.acc, acceptText({ ...base, status: acceptStatusOf(results) }));
        return { kind: 'done', results, owner };
      }
    }
    st = acceptStage(P, r.spec, r.capture, r.width, fresh, code);
  }
  if (st.stage !== 'done') throw new AcceptCannot('incomplete', 'the owner test went round without an end', `${r.cmd} again`);
  const d = acceptParse(readText(P.acc) ?? '');
  return { kind: 'done', results: d.results, owner: d.owner };
}

// ── the audit: a closed phase, or no phase at all (docs/plan-acceptance.md §8) ──
// `gsdt-accept audit` runs the same pipeline with no gate: the inputs from a closed phase of the
// checkout or from files, fresh pictures, the results and FIXES.md in a folder outside the repo.
// acceptStep, the flow, the guard, the finish and doctor never read an audit.

/** the hosts that are this machine: an audit writes to the app, so any other needs --remote */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Is the app at `url` on this machine? Read with `new URL` (never a prefix check), so
 * `localhost.example.com`, `127.0.0.1.example.com` and `localhost@host` are not. `host` = the host
 * the URL names ('' = it cannot be read).
 */
export function acceptUrlLocal(url: string): { local: boolean; host: string } {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { local: false, host: '' };
  }
  const host = u.hostname.toLowerCase();
  return { local: (u.protocol === 'http:' || u.protocol === 'https:') && LOCAL_HOSTS.has(host), host };
}

/** what an audit tests: the requirements and the page file (LAYOUT-shaped) */
export type AuditInputs =
  | {
    ok: true;
    /** which of the three forms */
    form: 'phase' | 'file' | 'phase+file';
    /** the phase number as typed, and its file prefix ('' = no phase) */
    n: string;
    p: string;
    /** the phase folder ('' = no phase) */
    pd: string;
    /** "phase 7", or "these screens" */
    label: string;
    spec: AcceptSpec;
    /** the page file: url:, user:, pages:, ## Sign in, ## Tasks */
    pages: string;
  }
  | { ok: false; code: 3 | 64; reason: string; error: string };

/**
 * Gather an audit's inputs (no phase folder is written, nothing is gated):
 *   --phase <N>                that phase's <P>-SPEC.md, else its roadmap section; its <P>-LAYOUT.md
 *   <file> --reqs <reqs-file>  any text file as the requirements; the page file
 *   --phase <N> <file>         the phase's requirements; the page file
 * `checkout` '' = not in a git repo (only the file form works). code 64 = the command line is wrong,
 * 3 = it cannot run (`reason`: no-phase, no-requirements, no-pages, pages).
 */
export function acceptAuditInputs(a: { checkout: string; phase: string; file: string; reqs: string; cwd?: string }): AuditInputs {
  const usage = (error: string): AuditInputs => ({ ok: false, code: 64, reason: 'usage', error });
  const cannot = (reason: string, error: string): AuditInputs => ({ ok: false, code: 3, reason, error });
  const cwd = a.cwd ?? process.cwd();
  if (a.phase === '' && a.file === '') {
    return usage(a.reqs !== '' ? '--reqs needs a page file: gsdt-accept audit <file> --reqs <reqs-file>' : 'audit needs --phase <N>, or a page file and --reqs <reqs-file>');
  }
  if (a.phase !== '' && a.reqs !== '') return usage('--reqs and --phase do not go together: --phase <N> reads that phase\'s requirements (gsdt-accept audit <file> --reqs <reqs-file> for no phase)');
  if (a.phase === '' && a.reqs === '') return usage(`a page file needs the requirements to test against: gsdt-accept audit ${a.file} --reqs <reqs-file>, or --phase <N> for a phase's`);
  if (a.phase !== '' && !/^[0-9]+(\.[0-9]+)?$/.test(a.phase)) return usage(`invalid phase number: ${a.phase}`);
  let n = '';
  let p = '';
  let pd = '';
  let spec: AcceptSpec;
  if (a.phase !== '') {
    if (a.checkout === '') return cannot('no-phase', `--phase ${a.phase} needs the project's checkout: run it in the repo (or --repo <path>)`);
    n = a.phase;
    const ph = phaseDir(a.checkout, `phase-${n}-`);
    if (ph === null) return cannot('no-phase', `no .planning/phases/ folder for phase ${n} in ${a.checkout}`);
    pd = ph.pd;
    p = ph.p;
    spec = acceptSpec(a.checkout, pd, p);
    if (spec.text.trim() === '') return cannot('no-requirements', `phase ${n}: ${acceptNoRequirements(p)}`);
  } else {
    const rf = path.resolve(cwd, a.reqs);
    if (!isFile(rf)) return cannot('no-requirements', `--reqs: no such file: ${a.reqs}`);
    const t = readText(rf) ?? '';
    if (t.trim() === '') return cannot('no-requirements', `--reqs ${a.reqs} is empty: nothing to test against`);
    spec = { text: t, hash: sha(t), read: path.basename(rf), thin: false };
  }
  let pages: string;
  if (a.file !== '') {
    pages = path.resolve(cwd, a.file);
    if (!isFile(pages)) return cannot('no-pages', `no such page file: ${a.file}`);
  } else {
    pages = acceptFiles(pd, p).layout;
    if (!isFile(pages)) {
      return cannot('no-pages', `phase ${n} has no ${p}-LAYOUT.md (it is older than the UI gates): write a page file — url:, user:, pages:, and ## Sign in / ## Tasks when needed, as for gsdt-ui walk — then: gsdt-accept audit --phase ${n} <file>`);
    }
  }
  const t = uiTasks(pages);
  if (t.problems.length > 0) return cannot('pages', `${path.basename(pages)} cannot be walked: ${t.problems.join('; ')}`);
  if (layoutPagesOf(pages).length === 0 && t.tasks.length === 0) return cannot('pages', `${path.basename(pages)} names no page: add pages: (and ## Tasks when there are jobs to walk)`);
  return {
    ok: true,
    form: a.phase === '' ? 'file' : a.file === '' ? 'phase' : 'phase+file',
    n, p, pd,
    label: a.phase !== '' ? `phase ${n}` : 'these screens',
    spec,
    pages,
  };
}

/**
 * The text of an audit's FIXES.md: one item per `fail` line — the requirement, what the reviewer
 * saw, the picture — as a task list `gsdt-batch --file` or the gsdt-idea skill takes. With no fail
 * it says so (and has no item). `error` = the audit could not run: nothing to fix from it.
 */
export function acceptFixesText(o: { label: string; cmd: string; date: string; results: AcceptResult[]; tests: AcceptTests | null; picDir: string; error?: string }): string {
  const head = `# Fixes from the owner test: ${o.label}\n\nWritten by \`${o.cmd}\` on ${o.date}.`;
  if (o.error !== undefined) return `${head}\n\nThe owner test could not run (${acceptCell(o.error)}), so nothing is known and there is nothing\nto fix from it.\n`;
  const fails = o.results.filter((r) => r.verdict === 'fail');
  if (fails.length === 0) {
    const n = (v: string): number => o.results.filter((r) => r.verdict === v).length;
    return `${head}\n\nNo fail line: the reviewer saw nothing to fix (${n('pass')} pass, ${n('unclear')} unclear — the unclear lines are\nin ACCEPTANCE.md, for the owner to try).\n`;
  }
  // `R1 "<quote>"` (since the ids) or `"<quote>"`: the ids go before the colon, the quote after it
  const reqOf = (id: string): { ids: string; text: string } => {
    const s = o.tests?.scenarios.find((x) => x.id === id);
    const raw = s !== undefined ? (s.req ?? '') : (o.tests?.cannot.find((c) => c.id === id)?.text ?? '');
    const m = s !== undefined ? /^([^"]*?)[ \t]*"(.*)"[ \t]*$/.exec(raw) : null;
    return m ? { ids: (m[1] as string).trim(), text: m[2] as string } : { ids: '', text: raw };
  };
  const items = fails.map((r) => {
    const q = reqOf(r.id);
    const req = acceptCell(q.text);
    const pic = r.picture !== '' ? ` — picture: ${o.picDir}/${r.picture}` : '';
    return `- ${r.id} ${acceptCell(r.name)} — requirement${q.ids !== '' ? ` ${acceptCell(q.ids)}` : ''}: "${req !== '' ? req : r.name}" — seen: ${acceptCell(r.saw)}${pic}`;
  });
  return `${head}\n\nOne item per fail line of ACCEPTANCE.md: the requirement, what the reviewer saw, the picture.\nA task list for gsdt-batch (gsdt-batch --file <this file>) or the gsdt-idea skill. A reviewer can be\nwrong: check the picture before you fix.\n\n${items.join('\n')}\n`;
}
