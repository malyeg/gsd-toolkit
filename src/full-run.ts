// full-run.ts — full test runs are counted (docs/plan-full-runs.md): on the same code the second needs a reason,
// the third the owner's typed yes. Behind the user hook `gsdt-worktree-guard --global --full-run`.
import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { confGet, testCmd, toolkitRepo } from './common.ts';
import { fullRun, runsOf } from './full-cmd.ts';
import type { FullRules } from './full-cmd.ts';
import { normalizePath, spawnSyncX } from './spawn.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The lines of a JSON-lines file (a session's record, our count) that hold one of `marks`; null = it cannot be read. */
function recordLines(file: string, ...marks: string[]): Obj[] | null {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  return text.split('\n').filter((l) => marks.some((m) => l.includes(m))).flatMap((l) => {
    try {
      return [obj(JSON.parse(l))];
    } catch {
      return []; // half written, or not ours
    }
  });
}

export const YES = 'full run ok';

/**
 * The owner's yeses in Claude's record, later than `after` (ms), by their times. Told by its source, never by the
 * words alone: another session, a helper, a task's news or a program can write the same words. `human` with no
 * promptSource is a first prompt that a program gave.
 */
export function ownerYes(file: string, after: number): string[] {
  const found: string[] = [];
  for (const l of recordLines(file, YES) ?? []) {
    const time = str(l.timestamp);
    if (l.isSidechain === true || !(Date.parse(time) > after)) continue;
    const a = obj(l.attachment);
    const typed = l.type === 'user' && obj(l.origin).kind === 'human' && (l.promptSource === 'typed' || l.promptSource === 'queued');
    const waited = l.type === 'attachment' && a.type === 'queued_command' && obj(a.origin).kind === 'human';
    const c = typed ? obj(l.message).content : waited ? a.prompt : '';
    const text = Array.isArray(c) && c.length === 1 && obj(c[0]).type === 'text' ? obj(c[0]).text : c;
    if (str(text).trim() === YES) found.push(time);
  }
  return found;
}

// ── the count: one line for each event, in the worktree's own git folder ────

/** A run shorter than this never counts. */
const LONG = 3 * 60000;
/** The hook gives up after this and lets the command run. */
const LIMIT = 6000;
/** One run, put together from its lines: the start, the task it became, its end. A refusal has no id. */
type Run = { id: string; key: string; state: string; at: number; bg: boolean; record: string; mark: string; pid: number; why?: string; yes?: string; task?: string; ms?: number; found?: string };
type Line = Partial<Run> & { refused?: true };
type Place = { top: string; log: string; used: string; rules: FullRules };

let deadline = 0;
function ask(cmd: string, args: string[], input?: string): string | null {
  const r = spawnSyncX(cmd, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1 << 28, timeout: Math.max(1, deadline - Date.now()) });
  if (r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') throw new Error(`${cmd} took too long`);
  return r.error === undefined && r.status === 0 ? r.stdout : null;
}

/** The worktree that holds `dir`; null = no repo, not a set-up one, or `full_run_limit = off`. */
function place(dir: string): Place | null {
  const [top, own, common] = (ask('git', ['-C', dir, 'rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir']) ?? '').split('\n');
  if (!top || !own || !common) return null;
  const main = /^worktree (.*)/.exec(ask('git', ['-C', dir, 'worktree', 'list', '--porcelain']) ?? '')?.[1] ?? top;
  if (!toolkitRepo(main) || confGet(main, 'full_run_limit') === 'off') return null;
  return { top, log: path.join(own, 'gsdt-full-runs.jsonl'), used: path.join(path.resolve(dir, common), 'gsdt-full-run-yes'), rules: fullRules(main) };
}
export const fullRules = (main: string): FullRules => ({ fullRun: confGet(main, 'full_run'), test: testCmd(main) });

/** The code as it is on disk: tracked and new files, without .planning/, docs/ and *.md. A commit alone changes nothing. */
export function codeState(top: string): string {
  deadline ||= Date.now() + LIMIT;
  const git = (args: string[], input?: string): string[] => {
    const out = ask('git', ['-C', top, '-c', 'core.quotepath=off', ...args], input);
    if (out === null) throw new Error(`git ${args[0]} failed`);
    return out.split(args.includes('-z') ? '\0' : '\n').slice(0, -1);
  };
  const files = new Map<string, string>();
  for (const l of git(['ls-files', '-s', '-z'])) files.set(l.slice(l.indexOf('\t') + 1), l.split(' ')[1] as string);
  const plain: string[] = [];
  for (const f of new Set(git(['ls-files', '-m', '-o', '--exclude-standard', '-z']))) {
    const s = lstatSync(path.join(top, f), { throwIfNoEntry: false });
    if (s === undefined) files.delete(f);
    else if (s.isFile()) plain.push(f);
    else if (s.isSymbolicLink()) files.set(f, readlinkSync(path.join(top, f)));
  }
  if (plain.length > 0) git(['hash-object', '--stdin-paths'], `${plain.join('\n')}\n`).forEach((h, i) => files.set(plain[i] as string, h));
  const code = [...files].filter(([f]) => !/^(\.planning|docs)\/|\.md$/i.test(f)).sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash('sha256').update(JSON.stringify(code)).digest('hex');
}

const readLog = (file: string): Line[] => (recordLines(file, '') ?? []) as Line[];
const write = (file: string, l: Line): void => appendFileSync(file, `${JSON.stringify(l)}\n`);
function runsIn(log: Line[]): Run[] {
  const runs = new Map<string, Run>();
  for (const l of log) if (l.id !== undefined) runs.set(l.id, { ...runs.get(l.id), ...l } as Run);
  return [...runs.values()];
}

/** How a background run ended, from Claude's record: its news, or the stop. */
function ended(r: Run, records: string[]): Line | undefined {
  const news = `<task-id>${r.task}</task-id>`, stopped = `Successfully stopped task: ${r.task}`;
  for (const l of [...new Set(records)].flatMap((f) => recordLines(f, news, stopped) ?? [])) {
    const text = JSON.stringify(l), ms = Date.parse(str(l.timestamp)) - r.at;
    if (l.type !== 'assistant' && ms > 0 && (text.includes(stopped) || /<status>(completed|failed|killed|stopped)</.test(text))) return { id: r.id, ms, found: /exit code \d+/.exec(text)?.[0] ?? '' };
  }
  return undefined;
}

/** The letters of the longest line: a process list shows quotes and line ends in its own way. */
const letters = (s: string): string => s.replace(/[^A-Za-z0-9]+/g, '');
const mark = (command: string): string => command.split('\n').map(letters).reduce((a, b) => (b.length > a.length ? b : a), '');
/** Its shell, a child of the Claude that started it, is in the list of processes. No list = not known = not running. */
const active = (r: Run): boolean =>
  r.ms === undefined && r.mark !== '' && r.pid > 0 && (ask('ps', ['axww', '-o', 'ppid=,args=']) ?? '').split('\n').some((l) => parseInt(l, 10) === r.pid && letters(l).includes(r.mark));
/** No time known: a background run counts as long; a run in front was cancelled or never started. */
const counts = (r: Run): boolean => (r.ms === undefined ? r.bg : r.ms >= LONG);

// ── the hook ─────────────────────────────────────────────────────────────────

export type HookAnswer = { rc: number; stdout: string; stderr: string };
const GO: HookAnswer = { rc: 0, stdout: '', stderr: '' };
const stop = (...lines: string[]): HookAnswer => ({ rc: 2, stdout: '', stderr: `${lines.join('\n')}\n` });
const told = (r: Run): string => [r.ms === undefined ? 'time not known' : `${Math.round(r.ms / 60000)} min`, r.found].filter(Boolean).join(', ');

/** Another check in the same command, and the programs that only talk about one. */
const CHECKS = /test|e2e|spec|check|verify|audit|lint/i;
const QUICK = /^(echo|printf|cat|head|tail|grep|rg|sed|awk|git|ls|find|wc|tee|cp|mv|rm|mkdir|touch|diff|kill|pkill|lsof|curl|sleep|jq|cut|sort|\[|\[\[|test|gsdt-rules)$/;
/** The full run in a command (a called script looked into), its worktree and the reason it carries. */
function find(command: string, cwd: string): { at: Place; key: string; bg: boolean; why: string } | null {
  const outer = runsOf(command, cwd);
  const places = new Map<string, Place | null>();
  let at: Place | null = null, bg = false;
  const keys = new Set<string>(), others = new Set<string>();
  for (const [r, by] of outer.flatMap((o) => [[o, o] as const, ...o.inside.map((i) => [i, o] as const)])) {
    if (r.dir === null) continue;
    if (!places.has(r.dir)) places.set(r.dir, place(r.dir));
    const p = places.get(r.dir) ?? null;
    const key = p === null || (at !== null && at.top !== p.top) ? '' : fullRun(r, p.top, p.rules);
    if (key !== '') at = p, bg ||= r.bg || by.bg, keys.add(key);
    else if (r.inside.length === 0 && !QUICK.test(r.words[0] as string) && CHECKS.test(r.words.join(' '))) others.add(r.words.join(' '));
  }
  // several checks in one command have one time together, and nobody knows whose it is: a count of their own
  return at === null ? null : { at, key: [...[...keys].sort(), ...others].join(' + ').replaceAll('\0', '$').slice(0, 200), bg, why: outer.map((r) => r.env.FULL_RUN_WHY?.trim() ?? '').find((w) => w !== '') ?? '' };
}

function before(p: Obj, id: string, command: string, cwd: string): HookAnswer {
  const f = find(command, cwd);
  if (f === null) return GO;
  const { at, key, why } = f;
  const main = str(p.transcript_path).replace(/[\\/]subagents[\\/][^\\/]*$/, '.jsonl');
  const record = str(p.agent_id) === '' ? main : main.replace(/\.jsonl$/, `/subagents/agent-${str(p.agent_id)}.jsonl`);
  const state = codeState(at.top), log = readLog(at.log);
  for (const r of runsIn(log)) {
    const e = r.key === key && r.state === state && r.ms === undefined && r.task !== undefined ? ended(r, [r.record, main, record]) : undefined;
    if (e !== undefined) write(at.log, e), log.push(e);
  }
  const all = runsIn(log), same = all.filter((r) => r.key === key && r.state === state);
  if (same.some(active)) return stop(`BLOCKED: the full run ${key} is already running on this code. Wait for its end and read its result, or stop it first.`);
  const done = same.filter(counts), last = done[done.length - 1];
  const start: Line = { id, key, state, at: Date.now(), bg: f.bg || obj(p.tool_input).run_in_background === true, record, mark: mark(command), pid: Number(process.env.CLAUDE_PID ?? 0), ...(why === '' ? {} : { why }) };
  if (last !== undefined && done.length === 1 && why === '') {
    return stop(
      `BLOCKED: the full run ${key} already ran on exactly this code (${told(last)}).`,
      'Test only what failed first: that file or that test, several times, under made load if it fails only under load. Then ONE full run to confirm.',
      'If a second full run is really needed, put the reason in the command:  FULL_RUN_WHY="<reason>" <the same command>',
      'Good reasons: the machine, a port or a container crashed; a gate still owes a clean pass after a flaky one. To see a failure again is not a reason.',
    );
  }
  if (last !== undefined && done.length > 1) {
    const asked = log.find((l) => l.refused && l.key === key && l.state === state && (l.at as number) > last.at)?.at;
    // one yes is good for one run, in every worktree; a run that was cut short gives it back
    const used = readText(at.used).split('\n').filter((y) => !all.some((r) => r.yes === y && r.key === key && !counts(r)));
    const yes = asked === undefined ? undefined : ownerYes(main, asked).find((y) => !used.includes(y));
    if (yes === undefined) {
      if (asked === undefined) write(at.log, { refused: true, key, state, at: Date.now() });
      return stop(
        `BLOCKED: the full run ${key} ran ${done.length} times on exactly this code. Only the owner can allow one more; FULL_RUN_WHY does not help, and no other script or spelling either.`,
        'Go on with other work. Tell the owner exactly this (a helper: give it to the session that started you):',
        `  The full test run ${key} ran ${done.length === 2 ? 'twice' : `${done.length} times`} on the same code (${done.map(told).join('; ')}). I want to start it once more${why === '' ? '' : `, because: ${why}`}. The narrow way is to test only what failed. To allow one more full run, type: ${YES}`,
        `The owner has to type it in the terminal of this session, as the whole message; it is good for one run. Or they start the run with "!", or set full_run_limit = off in .gsd.conf.`,
      );
    }
    start.yes = yes;
    appendFileSync(at.used, `${yes}\n`);
  }
  write(at.log, start);
  return GO;
}
const readText = (file: string): string => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** After a command, also a failed one: how long a run in front took, and what it found. */
function after(p: Obj, id: string, command: string, cwd: string): HookAnswer {
  const f = find(command, cwd);
  const r = f === null ? undefined : runsIn(readLog(f.at.log)).find((x) => x.id === id);
  if (f === null || r === undefined) return GO;
  const said = obj(p.tool_response), error = str(p.error), task = str(said.backgroundTaskId);
  const ms = typeof p.duration_ms === 'number' ? p.duration_ms : Date.now() - r.at;
  const text = `${str(said.stdout)}\n${str(said.stderr)}\n${error}`.replace(/\x1b\[[\d;]*m/g, '');
  const found = [/\b\d+ fail(ed|ing)\b/g, /\b\d+ pass(ed|ing)\b/g].flatMap((re) => text.match(re)?.at(-1) ?? []).join(', ') || (/^Exit code \d+/.exec(error)?.[0].toLowerCase() ?? '');
  if (task !== '') write(f.at.log, { id, task, bg: true });
  else if (!r.bg || ms >= LONG) write(f.at.log, { id, ms, found }); // else started with `&`: it goes on
  return GO;
}

/** The user hook on Bash. It fails open: whatever goes wrong, the command runs and one line says so. */
export function fullRunHook(input: string): HookAnswer {
  deadline = Date.now() + LIMIT;
  try {
    const p = obj(JSON.parse(input)), command = str(obj(p.tool_input).command), cwd = normalizePath(str(p.cwd) || process.cwd());
    if (p.tool_name !== 'Bash' || command === '') return GO;
    return (p.hook_event_name === 'PreToolUse' ? before : after)(p, str(p.tool_use_id), command, cwd);
  } catch (e) {
    return { ...GO, stdout: `${JSON.stringify({ systemMessage: `gsdt: full test runs were not counted for this command (${String(e instanceof Error ? e.message : e).split('\n')[0]}); it runs` })}\n` };
  }
}
