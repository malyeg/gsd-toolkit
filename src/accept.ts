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
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { acceptanceProblem, commandOnPath, confGet, findMain, GAP_USAGE_LIMIT_RE, isDir, isFile, lf } from './common.ts';
import { judgeBrief, sendBack, testsBrief } from './accept-text.ts';
import { domainToday } from './domain.ts';
import { reviewerRun } from './provider.ts';
import type { ReviewerRoom } from './provider.ts';
import { spawnSyncX as spawnSync } from './spawn.ts';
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
const sha = (s: string): string => createHash('sha256').update(lf(s), 'utf8').digest('hex');
/** one line, no `|` (the field separator of every list here) */
export const acceptCell = (s: string): string => s.replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/[ \t]+/g, ' ').trim();

/** `key: value` lines at the top of a text, up to the first other line (first copy wins) */
function headerOf(ls: string[]): { header: Map<string, string>; end: number } {
  const header = new Map<string, string>();
  let i = 0;
  for (; i < ls.length; i++) {
    const m = /^([a-z]+):[ \t]*(.*?)[ \t]*$/.exec(ls[i] as string);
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
export type AcceptOwner = { id: string; text: string };
export type AcceptDoc = {
  header: Map<string, string>;
  results: AcceptResult[];
  owner: AcceptOwner[];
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
  return { header, results, owner, bad };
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
  /** passed | failed | error | retry */
  status: 'passed' | 'failed' | 'error' | 'retry';
  capture?: string;
  spec?: string;
  /** what the requirements were read from (<P>-SPEC.md, or the roadmap) */
  read?: string;
  /** status: error — why the test could not run, and the short reason */
  error?: string;
  reason?: string;
  date: string;
  results: AcceptResult[];
  owner: AcceptOwner[];
};

/** The text of <P>-ACCEPTANCE.md (the one writer). Ends with a newline. */
export function acceptText(w: AcceptWrite): string {
  const h: [string, string][] = [['reviewer', w.reviewer]];
  if (w.status !== 'error') {
    h.push(['capture', w.capture ?? '']);
    h.push(['spec', w.spec ?? '']);
    h.push(['read', w.read ?? '']);
  }
  h.push(['status', w.status]);
  if (w.status === 'error') {
    h.push(['reason', w.reason ?? '']);
    h.push(['error', acceptCell(w.error ?? '')]);
  }
  h.push(['date', w.date]);
  const tests = `${w.p}-ACCEPTANCE-TESTS.md`;
  const intro =
    w.status === 'error'
      ? `The owner test could not run, so nothing is known about what was agreed.\nFix the cause, then run \`gsdt-accept run ${w.n}\` again.`
      : `The reviewer (${w.reviewer}) read the requirements, wrote the scenarios in ${tests}, and judged the\npictures of the walk. It never saw the code. Written by \`gsdt-accept run ${w.n}\` — do not edit.\nThe owner's word goes under ## Owner, only with \`gsdt-accept overrule ${w.n} <A-id> --by "<who>: <why>"\`.` +
        (w.status === 'retry' ? `\n\nSome scenarios wait for their retry: \`gsdt-accept run ${w.n}\` walks and judges them.` : '');
  const res = w.results.length > 0 ? w.results.map(acceptResultLine).join('\n') : 'None.';
  const own = w.owner.length > 0 ? w.owner.map((o) => `- ${o.id}: ${acceptCell(o.text)}`).join('\n') : 'None.';
  return `${h.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n# Phase ${w.n} owner test\n\n${intro}\n\n## Results\n\n${res}\n\n## Owner\n\n${own}\n`;
}

/** passed, or failed when a line says fail (an owner line does not change the reviewer's result) */
export function acceptStatusOf(results: AcceptResult[]): 'passed' | 'failed' {
  return results.some((r) => r.verdict === 'fail') ? 'failed' : 'passed';
}

/** the `unclear` lines of a phase's owner test: `A3 — <name>: <what the reviewer saw>` ([] = none or no file) */
export function acceptUnclear(pd: string, p: string): string[] {
  const t = readText(acceptFiles(pd, p).acc);
  if (t === null) return [];
  return acceptParse(t)
    .results.filter((r) => r.verdict === 'unclear')
    .map((r) => `${r.id} — ${r.name}${r.saw !== '' ? `: ${r.saw}` : ''}`);
}

// ── the requirements the reviewer reads ─────────────────────────────────────

export type AcceptSpec = { text: string; hash: string; read: string };

const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(parseInt(x, 10)))
    .join('.');

/** The phase's section of a roadmap: its heading to the next heading of the same or a higher level, plan lines left out. */
export function roadmapPhaseSection(roadmap: string, n: string): string {
  const ls = lf(roadmap).split('\n');
  let start = -1;
  let level = 0;
  for (let i = 0; i < ls.length; i++) {
    const m = /^(#{2,4}) Phase ([0-9]+(?:\.[0-9]+)?):/.exec(ls[i] as string);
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
    const h = /^(#{1,6}) /.exec(l);
    if (h && (h[1] as string).length <= level) break;
    if (/-PLAN\.md\b/.test(l) || /^\*{0,2}Plans?\*{0,2}:/i.test(l)) continue;
    out.push(l);
  }
  return out.join('\n').replace(/\n+$/, '');
}

/**
 * What the reviewer reads as the requirements, and its hash (`spec:` in the file): `<P>-SPEC.md`;
 * with none, the phase's goal and success criteria from `.planning/ROADMAP.md` (thin requirements,
 * thin test: `read:` says which). text '' = there is nothing to test against.
 */
export function acceptSpec(checkout: string, pd: string, p: string): AcceptSpec {
  const spec = `${pd}/${p}-SPEC.md`;
  const t = isFile(spec) ? readText(spec) : null;
  if (t !== null && t.trim() !== '') return { text: t, hash: sha(t), read: `${p}-SPEC.md` };
  const rm = readText(`${checkout}/.planning/ROADMAP.md`) ?? '';
  const sec = roadmapPhaseSection(rm, p);
  if (sec.trim() === '') return { text: '', hash: '', read: '' };
  return { text: `${sec}\n`, hash: sha(`${sec}\n`), read: `.planning/ROADMAP.md, the phase's goal and success criteria (no ${p}-SPEC.md)` };
}

// ── <P>-ACCEPTANCE-TESTS.md: the scenarios ──────────────────────────────────

export type AcceptTests = {
  header: Map<string, string>;
  scenarios: TaskDef[];
  /** the "cannot test on a screen" lines, numbered after the scenarios */
  cannot: { id: string; text: string }[];
  problems: string[];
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
  if (t.tasks.length === 0 && problems.length === 0) problems.push('no scenario (### A1: <name>, req:, start:, steps)');
  if (t.tasks.length > ACCEPT_MAX) problems.push(`${t.tasks.length} scenarios: at most ${ACCEPT_MAX}`);
  // a cannot line takes an id after the highest scenario id, so the judge can answer for it
  const top = maxId(t.tasks.map((x) => x.id));
  const cannot = cannotLines(body).map((text, i) => ({ id: `A${top + i + 1}`, text }));
  return { header, scenarios: t.tasks, cannot, problems };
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
export function acceptTestsText(o: { n: string; spec: string; reviewer: string; date: string; scenarios: TaskDef[]; cannot: { id: string; text: string }[] }): string {
  const cannot = o.cannot.length > 0 ? o.cannot.map((c) => `- ${c.id}: ${acceptCell(c.text)}`).join('\n') : 'None.';
  return `spec: ${o.spec}\nreviewer: ${o.reviewer}\ndate: ${o.date}\n\n# Phase ${o.n} owner test — the scenarios\n\nWritten by the reviewer (${o.reviewer}) from the requirements alone, never from the code; walked\nin a browser by \`gsdt-accept run ${o.n}\`. The results are in the ACCEPTANCE file beside this one.\n\n## Scenarios\n\n${o.scenarios.map(scenarioText).join('\n\n')}\n\n## Cannot test on a screen\n\n${cannot}\n`;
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
  return r;
}

// ── the judge's answer ──────────────────────────────────────────────────────

export type AcceptJudged = { id: string; verdict: AcceptVerdict; saw: string; picture: string };
export type AcceptJudge = { results: AcceptJudged[]; retries: TaskDef[]; problems: string[] };

/**
 * Read the reviewer's answer to the judge brief. `ids` = the lines it must answer (each once),
 * `cannot` = those that are "cannot test" lines, `retry` = a retry may be asked for (in the retry
 * round a retry becomes unclear: a second miss), `pictures` = the walk's picture files (a pass or
 * a fail names one of them). `problems` empty = the answer can be used.
 */
export function acceptJudgeParse(text: string, o: { ids: string[]; cannot: string[]; retry: boolean; pictures: Set<string> }): AcceptJudge {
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
    if ((verdict === 'pass' || verdict === 'fail') && (picture === '' || !o.pictures.has(picture))) {
      problems.push(`${id}: a ${verdict} names the picture that shows it (a file in walk/)${picture !== '' ? `; there is no ${picture}` : ''}`);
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

export type AcceptPicture = { n: number; label: string; file: string };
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
export function acceptWalkText(o: { capture: string; width: number; taken: string; walks: AcceptWalked[] }): string {
  const walks = o.walks.map((w) => `- ${w.id} | ${w.hash} | ${w.done ? 'done' : 'stopped'} | ${acceptCell(w.done ? `${w.pictures.length} picture(s)` : w.stopped)}`);
  const pics = o.walks.flatMap((w) => w.pictures.map((x) => `- ${w.id} | ${x.n} | ${acceptCell(x.label)} | ${x.file}`));
  return `capture: ${o.capture}\nwidth: ${o.width}\ntaken: ${o.taken}\n\n# The owner test's walk\n\nWritten by gsdt-accept run. One line per scenario, then each picture with the step it follows.\n\n## Walks\n\n${walks.join('\n') || 'None.'}\n\n## Pictures\n\n${pics.join('\n') || 'None.'}\n`;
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
    if (w && f.length >= 4) w.pictures.push({ n: parseInt(f[1] as string, 10), label: f.slice(2, -1).join(' | '), file: f[f.length - 1] as string });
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
  put('REQUIREMENTS.md', `# What was agreed for ${r.label}\n\nRead from: ${r.spec.read}\n\n---\n\n${r.spec.text.replace(/\n*$/, '\n')}`);
  put('JOBS.md', `# Who uses these screens, and the jobs they come to do\n\nuser: ${r.user !== '' ? r.user : '(not written down)'}\n\n## Jobs\n\n${r.jobs !== '' ? r.jobs : 'None written down.'}\n`);
  put('PAGES.md', `# The pages of ${r.label}\n\n${r.pages.map((x) => `- ${x}`).join('\n') || 'None listed.'}\n`);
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
  /** state failed because the last run could not run (`status: error`), not because a line failed */
  error: boolean;
};

/** `acceptance = off` in .gsd.conf (main checkout first, like ui_gates) */
export function acceptanceOff(checkout: string, main: string = findMain(checkout) || checkout): boolean {
  let v = confGet(main, 'acceptance');
  if (v === '') v = confGet(checkout, 'acceptance');
  return v === 'off';
}

/**
 * THE answer to "is the acceptance step open" (docs/plan-acceptance.md §6). States, in order:
 * none (no screens, ui_gates = off, acceptance = off, the phase's UI review is on the base, or the
 * user agreed the pages cannot be checked: a skipped UI check leaves no app and no pictures to test
 * on) → missing (no file, or one that does not count) → stale (another capture or other
 * requirements) → failed (status: error, or a fail line with no ## Owner line) → ok.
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
  const name = path.basename(F.acc);
  if (!isFile(F.acc)) return open('missing', `the owner test never ran (no ${name})`);
  const doc = acceptParse(readText(F.acc) ?? '');
  if (doc.header.get('status') === 'error') return open('failed', `the last owner test could not run: ${doc.header.get('error') || 'no reason given'}`, true);
  const problem = acceptanceProblem(F.acc);
  if (problem !== null) return open('missing', problem);
  const cap = uiFm(F.check, 'capture');
  if ((doc.header.get('capture') ?? '') !== cap) return open('stale', `${name} tested other pictures (capture ${doc.header.get('capture') || '?'}, now ${cap || 'none'})`);
  if ((doc.header.get('spec') ?? '') !== acceptSpec(checkout, pd, p).hash) return open('stale', 'the requirements changed after the owner test');
  const over = new Set(doc.owner.map((o) => o.id));
  const failed = doc.results.filter((r) => r.verdict === 'fail' && !over.has(r.id));
  if (failed.length > 0) return open('failed', `failed: ${failed.map((r) => `${r.id} ${r.name}`).join('; ')}`);
  return { open: false, state: 'ok', why: '', unclear: acceptUnclear(pd, p), error: false };
}

// ── the sheet: the owner test's lines on top of `gsdt-ui sheet` ─────────────

const HTML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESC[c] ?? c);
export const ACCEPT_SHEET_START = '<!-- gsdt-accept:start -->';
export const ACCEPT_SHEET_END = '<!-- gsdt-accept:end -->';

/**
 * The owner test's block for the sheet (HTML, every text escaped), or '' when <P>-ACCEPTANCE.md does
 * not count for the check's capture (no file, a file that does not count, or another capture): the
 * owner's yes on the pages is given with the result lines in view. An overruled fail says so.
 */
export function acceptSheetBlock(pd: string, p: string): string {
  const F = acceptFiles(pd, p);
  if (acceptanceProblem(F.acc) !== null) return '';
  const d = acceptParse(readText(F.acc) ?? '');
  const cap = uiFm(F.check, 'capture');
  if (cap === '' || (d.header.get('capture') ?? '') !== cap) return '';
  const over = new Map(d.owner.map((o) => [o.id, o.text] as [string, string]));
  const n = (v: string): number => d.results.filter((r) => r.verdict === v).length;
  const color: Record<string, string> = { pass: '#15803d', fail: '#b91c1c', unclear: '#a16207' };
  const li = d.results.map((r) => {
    const pic = r.picture !== '' && SAFE_PNG.test(r.picture) && isFile(`${F.walkDir}/${r.picture}`)
      ? ` (<a href="accept/${encodeURIComponent(r.picture)}">${escHtml(r.picture)}</a>)`
      : r.picture !== '' ? ` (${escHtml(r.picture)})` : '';
    const owner = over.has(r.id) ? ` — <b>accepted by the owner:</b> ${escHtml(over.get(r.id) as string)}` : '';
    return `<li><b style="color:${color[r.verdict] ?? '#18181b'}">${escHtml(r.verdict)}</b> · ${escHtml(r.id)} ${escHtml(r.name)} — ${escHtml(r.saw)}${pic}${owner}</li>`;
  });
  return `${ACCEPT_SHEET_START}
<p class="part">The owner test</p>
<p>${escHtml(d.header.get('reviewer') ?? '')} played the business owner and never saw the code (${escHtml(d.header.get('read') ?? '')}): ${n('pass')} pass, ${n('fail')} fail, ${n('unclear')} unclear.</p>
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
  /** what the pictures are of (the check's capture): a new one walks and judges the kept scenarios again */
  capture: string;
  width: number;
  paths: AcceptPaths;
  walker: AcceptWalker;
  /** the reviewer: review_provider, the name the files carry, the wall, the env names it never gets */
  rp: string;
  who: string;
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
};
export type AcceptOutcome = { kind: 'done'; results: AcceptResult[]; owner: AcceptOwner[] } | { kind: 'waiting'; what: string } | { kind: 'printed' };

/** where the test stands: what it waits for next */
export type AcceptStage =
  | { stage: 'tests' }
  | { stage: 'walk'; tests: AcceptTests; need: TaskDef[] }
  | { stage: 'judge'; tests: AcceptTests; walk: AcceptWalk; ids: string[] }
  | { stage: 'judge-retry'; tests: AcceptTests; walk: AcceptWalk; ids: string[]; prior: AcceptResult[] }
  | { stage: 'done' };

export function acceptStage(paths: AcceptPaths, spec: AcceptSpec, capture: string, width: number, fresh: boolean): AcceptStage {
  const tests = acceptTestsRead(paths.tests);
  if (fresh || tests === null || tests.problems.length > 0 || (tests.header.get('spec') ?? '') !== spec.hash) return { stage: 'tests' };
  const walk = acceptWalkRead(paths.walk);
  const same = walk !== null && (walk.header.get('capture') ?? '') === capture && (walk.header.get('width') ?? '') === String(width);
  const need = tests.scenarios.filter((s) => !same || !(walk as AcceptWalk).walks.some((w) => w.id === s.id && w.hash === scenarioHash(s)));
  if (need.length > 0 || walk === null) return { stage: 'walk', tests, need: need.length > 0 ? need : tests.scenarios };
  const all = [...tests.scenarios.map((s) => s.id), ...tests.cannot.map((c) => c.id)];
  const t = readText(paths.acc);
  if (t !== null) {
    const d = acceptParse(t);
    const mine = (d.header.get('capture') ?? '') === capture && (d.header.get('spec') ?? '') === spec.hash;
    if (mine && d.header.get('status') === 'retry') {
      const ids = d.results.filter((r) => r.verdict === 'retry').map((r) => r.id);
      if (ids.length > 0) return { stage: 'judge-retry', tests, walk, ids, prior: d.results };
    }
    if (mine && acceptanceProblem(paths.acc) === null) return { stage: 'done' };
  }
  return { stage: 'judge', tests, walk, ids: all };
}

/** the owner lines of the results file there now (they hold while the scenarios do) */
export function acceptOwnerLines(acc: string): AcceptOwner[] {
  const t = readText(acc);
  return t === null ? [] : acceptParse(t).owner;
}

/** record status: error — never an older pass left in place; the owner lines are kept */
export function acceptRecordError(paths: AcceptPaths, o: { n: string; p: string; who: string; reason: string; detail: string }): void {
  writeFileSync(paths.acc, acceptText({ n: o.n, p: o.p, reviewer: o.who, status: 'error', reason: o.reason, error: o.detail, date: domainToday(), results: [], owner: acceptOwnerLines(paths.acc) }));
}

/** run the reviewer once in the room; the answer, or AcceptCannot */
export function acceptAsk(rp: string, room: string, brief: string, wall: ReviewerRoom, secrets: string[], next: string): string {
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
    if (r.error && answer.trim() === '') throw new AcceptCannot('empty', `${rs.cmd} did not run: ${r.error.message}`, next);
    if (GAP_USAGE_LIMIT_RE.test(answer) || (answer.trim() === '' && GAP_USAGE_LIMIT_RE.test(stderr))) throw new AcceptCannot('usage-limit', `${rp} hit its usage limit`, next);
    if (answer.trim() === '') {
      const last = stderr.trim().split('\n').slice(-1)[0] ?? '';
      throw new AcceptCannot('empty', `${rp} gave no answer${r.status !== 0 && r.status !== null ? ` (exit ${r.status})` : ''}${last !== '' ? `: ${last}` : ''}`, next);
    }
    return answer;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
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
  const fallbackNext = `a reviewer that cannot run here: start a fresh helper that has not seen the code being made, give it the text of ${r.cmd} --print-brief, save its answer to a file, then: ${r.cmd} --from <file> --reviewer "<your agent> (fallback: <why>)"`;
  const dropOldRoom = (): void => {
    acceptRoomRemove((readText(P.roomMark) ?? '').trim());
    rmSync(P.roomMark, { force: true });
  };
  let fromLeft = r.from;
  if (fromLeft !== null) dropOldRoom();

  /** one reviewer stage: the automatic run (with one send-back), the fallback's answer, or the printed brief */
  const answerFor = (room: string, brief: (roomPath: string) => string, parse: (a: string) => string[]): string | null => {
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
      const b = brief('');
      let a = acceptAsk(r.rp, room, b, r.wall, r.secrets, fallbackNext);
      let bad = parse(a);
      if (bad.length > 0) {
        r.note(`  the answer could not be used (${bad.length} problem(s)): sent back once`);
        a = acceptAsk(r.rp, room, sendBack(b, a, bad), r.wall, r.secrets, fallbackNext);
        bad = parse(a);
        if (bad.length > 0) throw new AcceptCannot('incomplete', `${r.rp}'s answer could not be used twice: ${bad.slice(0, 5).join('; ')}`, fallbackNext);
      }
      return a;
    } finally {
      acceptRoomRemove(room);
    }
  };
  const roomOf = (judge?: RoomInput['judge']): string => acceptRoomBuild({ ...r.room, label: r.label, spec: r.spec, judge });

  let fresh = r.fresh;
  let st = acceptStage(P, r.spec, r.capture, r.width, fresh);
  for (let guard = 0; guard < 8 && st.stage !== 'done'; guard++) {
    if (st.stage === 'tests') {
      const room = roomOf();
      const hasDomain = isDir(`${room}/domain`);
      if (!fallback) r.note(`▶ ${r.rp} writes the owner test of ${r.label} (in a room with no code)…`);
      const a = answerFor(room, (x) => testsBrief({ n: r.n, read: r.spec.read, thin: !r.spec.read.endsWith('-SPEC.md'), domain: hasDomain, room: x, max: ACCEPT_MAX }), (x) => acceptScenariosParse(x).problems);
      if (a === null) return r.printBrief ? { kind: 'printed' } : { kind: 'waiting', what: 'the scenarios' };
      const t = acceptScenariosParse(a);
      mkdirSync(path.dirname(P.tests), { recursive: true });
      writeFileSync(P.tests, acceptTestsText({ n: r.n, spec: r.spec.hash, reviewer: r.who, date: domainToday(), scenarios: t.scenarios, cannot: t.cannot }));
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
      const old = acceptWalkRead(P.walk);
      const keep = old !== null && (old.header.get('capture') ?? '') === r.capture && (old.header.get('width') ?? '') === String(r.width)
        ? old.walks.filter((x) => !hashes.has(x.id) && wk.tests.scenarios.some((s) => s.id === x.id))
        : [];
      const walks = [...keep, ...now].sort((x, y) => parseInt(x.id.slice(1), 10) - parseInt(y.id.slice(1), 10));
      mkdirSync(P.walkDir, { recursive: true });
      writeFileSync(P.walk, acceptWalkText({ capture: r.capture, width: r.width, taken: isoNow(), walks }));
      const stopped = now.filter((x) => !x.done).length;
      r.note(`  ${now.length - stopped} walked to the end${stopped > 0 ? `, ${stopped} stopped (the judge sees where and why)` : ''}`);
    } else {
      const s = st;
      const retryRound = s.stage === 'judge-retry';
      const room = roomOf({ tests: s.tests, walk: s.walk, walkDir: P.walkDir });
      const cannotIds = s.tests.cannot.map((c) => c.id).filter((id) => s.ids.includes(id));
      const pictures = new Set(s.walk.walks.flatMap((w) => w.pictures.map((x) => x.file)));
      const opts = { ids: s.ids, cannot: cannotIds, retry: !retryRound, pictures };
      if (!fallback) r.note(`▶ ${r.rp} judges the pictures of ${s.ids.length} line(s)${retryRound ? ' (the retried scenarios)' : ''}…`);
      const a = answerFor(room, (x) => judgeBrief({ n: r.n, ids: s.ids, cannot: cannotIds, retry: !retryRound, room: x }), (x) => acceptJudgeParse(x, opts).problems);
      if (a === null) return r.printBrief ? { kind: 'printed' } : { kind: 'waiting', what: retryRound ? 'the judging of the retried scenarios' : 'the judging' };
      const j = acceptJudgeParse(a, opts);
      const nameOf = (id: string): string => s.tests.scenarios.find((x) => x.id === id)?.name ?? s.tests.cannot.find((c) => c.id === id)?.text ?? id;
      const got: AcceptResult[] = j.results.map((x) => ({ id: x.id, verdict: x.verdict, name: nameOf(x.id), saw: x.saw, picture: x.picture }));
      const results = s.stage === 'judge-retry' ? s.prior.map((x) => got.find((y) => y.id === x.id) ?? x) : got;
      const owner = acceptOwnerLines(P.acc);
      const base = { n: r.n, p: r.p, reviewer: r.who, capture: r.capture, spec: r.spec.hash, read: r.spec.read, date: domainToday(), results, owner };
      if (j.retries.length > 0) {
        // the retried scenarios replace the old ones; they are walked and judged once more
        const scen = s.tests.scenarios.map((x) => j.retries.find((y) => y.id === x.id) ?? x);
        writeFileSync(P.tests, acceptTestsText({ n: r.n, spec: r.spec.hash, reviewer: s.tests.header.get('reviewer') ?? r.who, date: domainToday(), scenarios: scen, cannot: s.tests.cannot }));
        writeFileSync(P.acc, acceptText({ ...base, status: 'retry' }));
        r.note(`  ${j.retries.length} scenario(s) with new steps (${j.retries.map((y) => y.id).join(', ')}): walked and judged once more`);
      } else {
        writeFileSync(P.acc, acceptText({ ...base, status: acceptStatusOf(results) }));
        return { kind: 'done', results, owner };
      }
    }
    st = acceptStage(P, r.spec, r.capture, r.width, fresh);
  }
  if (st.stage !== 'done') throw new AcceptCannot('incomplete', 'the owner test went round without an end', `${r.cmd} again`);
  const d = acceptParse(readText(P.acc) ?? '');
  return { kind: 'done', results: d.results, owner: d.owner };
}
