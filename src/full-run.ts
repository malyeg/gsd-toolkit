// full-run.ts — full test runs are counted (docs/plan-full-runs.md): on the same code the second needs a reason,
// the third the owner's typed yes. Behind the user hook `gsdt-worktree-guard --global --full-run`.
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, fstatSync, globSync, lstatSync, mkdirSync, openSync, readFileSync, readlinkSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { confGet, testCmd, toolkitRepo } from './common.ts';
import { fullRun, pieces, read } from './full-cmd.ts';
import type { FullRules } from './full-cmd.ts';
import { normalizePath, spawnSyncX } from './spawn.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** So much of a session's record is read, from its end: a very long one is no text that Node can hold. */
const TAIL = 64 * 1024 * 1024;
/** The end of a file, from a whole line on. Throws when it cannot be read. */
function tail(file: string, max: number): string {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size, buf = Buffer.alloc(Math.min(size, max));
    const text = buf.toString('utf8', 0, readSync(fd, buf, 0, buf.length, size - buf.length));
    return size > max ? text.slice(text.indexOf('\n') + 1 || text.length) : text;
  } finally {
    closeSync(fd);
  }
}

/** The lines of a JSON-lines text (a session's record, our count) that hold one of `marks`. */
const linesOf = (text: string, ...marks: string[]): Obj[] =>
  text.split('\n').filter((l) => marks.some((m) => l.includes(m))).flatMap((l) => {
    try {
      return [obj(JSON.parse(l))];
    } catch {
      return []; // half written, or not ours
    }
  });

export const YES = 'full run ok';

/**
 * The owner's yeses in Claude's record, later than `after` (ms), by their times. Told by its source, never by the
 * words alone: another session, a helper, a task's news or a program can write the same words. `human` with no
 * promptSource is a first prompt that a program gave. Throws when the record cannot be read: then nobody could say yes.
 */
export function ownerYes(file: string, after: number, max = TAIL): string[] {
  const found: string[] = [];
  let text: string;
  try {
    text = tail(file, max);
  } catch {
    throw new Error("the session's record cannot be read, so no yes can be seen");
  }
  for (const l of linesOf(text, YES)) {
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

// ── the count: one line for each event, in the git folder that all worktrees share ────

/** A run shorter than this never counts. */
const LONG = 3 * 60000;
/** A background run with no known end counts as running for this long. */
const OPEN = 120 * 60000;
/** The hook gives up after this and lets the command run. */
const LIMIT = 6000;
/** `suites`: the full runs in it and how often it starts each. `key`: of a refusal, the suite that has to wait. */
type Line = Partial<Run> & { refused?: true; key?: string };
/** Older lines say nothing any more: they are not read. */
const KEEP = 14 * 24 * 60 * 60000;
/** One run, put together from its lines: the start, the task it became, its end. A refusal has no id. */
type Run = { id: string; /** its worktree, by the name of its git folder; '.' = the main checkout */ wt?: string; suites: Record<string, number>; state: string; at: number; bg: boolean; shell?: boolean; started?: boolean; record: string; mixed?: boolean; why?: string; yes?: string; task?: string; ms?: number; found?: string };
const LOG = 'gsdt-full-runs.jsonl';
type Place = { top: string; common: string; /** as Run.wt */ wt: string; /** when it was made: a removed one of the same name has older runs */ made: number; log: string; rules: FullRules };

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
  const all = path.resolve(dir, common), wt = path.basename(path.dirname(own)) === 'worktrees' ? path.basename(own) : '.';
  // git writes `commondir` once, when it makes the worktree
  const made = wt === '.' ? 0 : (lstatSync(path.join(own, 'commondir'), { throwIfNoEntry: false })?.mtimeMs ?? 0);
  return { top, common: all, wt, made: Math.floor(made), log: path.join(all, LOG), rules: fullRules(main) };
}
export const fullRules = (main: string): FullRules => ({ fullRun: confGet(main, 'full_run'), test: testCmd(main) });

/** The code as it is on disk: tracked and new files, without .planning/, docs/ and *.md. A commit alone changes nothing. */
function codeState(top: string): string {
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

const readLog = (file: string): Line[] => linesOf(read(file), '') as Line[];
const write = (file: string, l: Line): void => appendFileSync(file, `${JSON.stringify(l)}\n`);
/** The shared log, and those of before, when each worktree kept its own (gone with it): their lines get its name. */
function allLines(common: string): Line[] {
  const since = Date.now() - KEEP;
  const lines = globSync([LOG, `worktrees/*/${LOG}`], { cwd: common }).flatMap((f) => {
    const wt = path.dirname(f) === '.' ? '.' : path.basename(path.dirname(f));
    return readLog(path.join(common, f)).map((l) => (l.id !== undefined && l.at === undefined ? l : { wt, ...l }));
  });
  const old = new Set(lines.flatMap((l) => (l.id !== undefined && l.at !== undefined && l.at < since ? [l.id] : [])));
  const kept = lines.filter((l) => (l.id === undefined ? (l.at ?? 0) >= since : !old.has(l.id)));
  // the first line of a run says when it started: the runs in that order, whichever file they are from
  const began = new Map(kept.flatMap((l) => (l.id !== undefined && l.at !== undefined ? [[l.id, l.at] as const] : [])));
  const time = (l: Line): number => (l.id === undefined ? l.at : began.get(l.id)) ?? 0;
  return kept.sort((a, b) => time(a) - time(b));
}
/** the record of the session that a run belongs to: a helper's lies in the folder of the one that started it */
const sessionOf = (record: string): string => record.replace(/[\\/]subagents[\\/][^\\/]*$/, '.jsonl');
function runsIn(log: Line[]): Run[] {
  const runs = new Map<string, Run>();
  for (const l of log) if (l.id !== undefined) runs.set(l.id, { ...runs.get(l.id), ...l } as Run);
  return [...runs.values()];
}

/** How a background run ended, from Claude's record: its news, or the stop. A record that cannot be read says nothing. */
function ended(r: Run, records: string[]): Line | undefined {
  const news = `<task-id>${r.task}</task-id>`, stopped = `Successfully stopped task: ${r.task}`;
  for (const l of [...new Set(records)].flatMap((f) => {
    try {
      return linesOf(tail(f, TAIL), news, stopped);
    } catch {
      return [];
    }
  })) {
    const text = JSON.stringify(l), ms = Date.parse(str(l.timestamp)) - r.at;
    if (l.type !== 'assistant' && ms > 0 && (text.includes(stopped) || /<status>(completed|failed|killed|stopped)</.test(text))) return { id: r.id, ms, found: /exit code \d+/.exec(text)?.[0] ?? '' };
  }
  return undefined;
}

/** The time of one start, when it can be told. */
const each = (r: Run, key: string): number => (r.ms as number) / (r.mixed === true ? 1 : (r.suites[key] as number));
/** The suite alone, green in under 3 minutes. */
const quick = (r: Run, key: string): boolean => r.mixed !== true && r.suites[key] !== undefined && r.ms !== undefined && each(r, key) < LONG && /^\d+ pass/.test(r.found ?? '');
/** The suite with no other work beside it, and as long. Only this proves that the suite takes the time, on any code. */
const long = (r: Run, key: string): boolean => r.mixed !== true && r.suites[key] !== undefined && r.ms !== undefined && each(r, key) >= LONG;
/** In the background, and really there: PostToolUse wrote its task, or that a shell `&` started it. One that was refused never ran. */
const inBack = (r: Run): boolean => r.bg && r.ms === undefined && (r.task !== undefined || r.started === true);
/**
 * No time known: a background run counts as long; a run in front was cancelled or never started. With other work in the
 * command nobody knows whose time it was: it counts, unless this count knows the suite alone as a quick one.
 */
const counts = (r: Run, key: string, all: Run[]): boolean =>
  r.suites[key] !== undefined && (r.ms === undefined ? inBack(r) : each(r, key) >= LONG) && !(r.mixed === true && all.some((x) => quick(x, key)));
const starts = (runs: Run[], key: string): number => runs.reduce((n, r) => n + (r.suites[key] as number), 0);

/**
 * One yes, one run, also when two reach for it at the same moment, in all worktrees together: the file with the yes's
 * time as its name can be made only once. The run in it holds the yes until it is known to have ended in under 3
 * minutes; then the next file (`.1`, `.2` …) can be made. A run that never says how it ended keeps it: the owner types again.
 */
function take(yes: string, id: string, common: string): boolean {
  const dir = path.join(common, 'gsdt-full-run-yes');
  mkdirSync(dir, { recursive: true });
  for (let n = 0; n < 100; n++) {
    const file = path.join(dir, `${yes.replace(/\W/g, '-')}.${n}`);
    try {
      writeFileSync(file, id, { flag: 'wx' });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const holder = read(file), r = runsIn(allLines(common)).find((x) => x.id === holder);
    const ms = r === undefined ? undefined : (r.ms ?? (r.task === undefined ? undefined : ended(r, [r.record])?.ms));
    if (ms === undefined || ms >= LONG) return false;
  }
  return false;
}

// ── the hook ─────────────────────────────────────────────────────────────────

export type HookAnswer = { rc: number; stdout: string; stderr: string };
const GO: HookAnswer = { rc: 0, stdout: '', stderr: '' };
const stop = (...lines: string[]): HookAnswer => ({ rc: 2, stdout: '', stderr: `${lines.join('\n')}\n` });
const told = (r: Run): string => [r.ms === undefined ? 'time not known' : `${Math.round(r.ms / 60000)} min${r.mixed === true ? ' for the tests together with other work' : ''}`, r.found].filter(Boolean).join(', ');

/** The full runs in a command, their worktree and the reason it carries. */
type Found = { at: Place; suites: Record<string, number>; shell: boolean; mixed: boolean; why: string };
function find(command: string, cwd: string): Found | null {
  const why = /\bFULL_RUN_WHY=(?:"((?:\\[^]|[^"\\])*)"|'([^']*)'|(\S*))\s*/.exec(command);
  const places = new Map<string, Place | null>(), seen = new Map<string, string>(), suites: Record<string, number> = {};
  let at: Place | null = null, shell = false, mixed = false;
  let skip = 0; // what a script does that is a full run itself is part of it
  for (const x of pieces(why === null ? command : command.replace(why[0], ''), cwd)) {
    if (skip-- > 0) continue;
    if (x.words.length === 0) {
      mixed ||= x.other;
      continue;
    }
    if (!places.has(x.dir)) places.set(x.dir, place(x.dir));
    const p = places.get(x.dir) ?? null;
    const key = p === null || (at !== null && at.top !== p.top) ? '' : (seen.get(`${x.dir}\n${x.words.join(' ')}`) ?? fullRun(x, p.top, p.rules));
    if (p !== null) seen.set(`${x.dir}\n${x.words.join(' ')}`, key);
    if (key !== '') at = p, shell ||= x.bg, skip = x.inside ?? 0, suites[key] = (suites[key] ?? 0) + x.times;
    else mixed ||= x.other;
  }
  return at === null ? null : { at, suites, shell, mixed: mixed || Object.keys(suites).length > 1, why: (why?.[1] ?? why?.[2] ?? why?.[3] ?? '').trim() };
}

function before(p: Obj, id: string, command: string, cwd: string): HookAnswer {
  const f = find(command, cwd);
  if (f === null) return GO;
  const { at, suites, why } = f, names = Object.keys(suites);
  const main = sessionOf(str(p.transcript_path));
  const record = str(p.agent_id) === '' ? main : main.replace(/\.jsonl$/, `/subagents/agent-${str(p.agent_id)}.jsonl`);
  const state = codeState(at.top), log = allLines(at.common);
  // the same worktree or the same session, with its helpers in theirs. The run of another session is a reason to think, never the owner's
  const own = (l: Line): boolean => (l.wt === at.wt && (l.at ?? 0) >= at.made) || (main !== '' && sessionOf(l.record ?? '') === main);
  for (const r of runsIn(log)) {
    const e = r.state === state && r.ms === undefined && r.task ? ended(r, [r.record, main, record]) : undefined;
    if (e) write(at.log, e), log.push(e);
  }
  const all = runsIn(log), same = all.filter((r) => r.state === state);
  const open = why !== '' ? undefined : names.find((k) => same.some((r) => own(r) && r.suites[k] && inBack(r) && Date.now() - r.at < OPEN));
  if (open !== undefined) {
    return stop(`BLOCKED: the full run ${open} on this code is still running, or its end is not known: wait for it and read its result. If it is gone, start with the reason:  FULL_RUN_WHY="<reason>" <the same command>`);
  }
  // each suite by itself
  const judged = names.map((key) => {
    const seen = same.filter((r) => counts(r, key, all)), done = seen.filter(own), now = suites[key] as number;
    // the time of other work never leads to the owner: only when the suite alone is known to be long
    const sure = all.some((r) => long(r, key)), known = seen.length > 0 || all.some((r) => counts(r, key, all)), n = known ? starts(done, key) + now : 1, far = known ? starts(seen, key) + now : 1;
    return { key, now, done, last: done.at(-1) ?? seen.at(-1), need: n > 2 && sure ? 3 : far > 1 ? 2 : 1 };
  });
  const start: Line = {
    id, wt: at.wt, suites, state, at: Date.now(), bg: f.shell || obj(p.tool_input).run_in_background === true, record,
    ...(f.shell ? { shell: true } : {}), ...(f.mixed ? { mixed: true } : {}), ...(why === '' ? {} : { why }),
  };
  const many = (j: { key: string; now: number }): string => `BLOCKED: this command starts the full run ${j.key} ${j.now} times on the same code.`;
  const wait = judged.filter((j) => j.need === 3), twice = wait.length === 0 ? undefined : judged.find((j) => j.now > 1);
  if (twice !== undefined) return stop(`${many(twice)} Start it once, read its result, then test only what failed.`);
  const second = why === '' ? judged.find((j) => j.need === 2) : undefined;
  if (second !== undefined) {
    return stop(
      second.last === undefined ? many(second) : `BLOCKED: the full run ${second.key} already ran on the same code (tracked and new files)${second.last.wt === at.wt ? '' : ` in ${second.last.wt === '.' ? 'the main checkout' : `the worktree ${second.last.wt}`}`}: ${told(second.last)}.`,
      'Test only what failed first: that file or that test, several times, under made load if it fails only under load. Then ONE full run to confirm.',
      'If a second full run is really needed, put the reason in the command:  FULL_RUN_WHY="<reason>" <the same command>',
      'Good reasons: the machine, a port or a container crashed; a gate still owes a clean pass after a flaky one. To see a failure again is not a reason.',
    );
  }
  if (wait.length > 0) {
    // the yes has to be later than the refusal of every suite that waits: the owner was told about each
    const asked = wait.map(({ key, last }) => log.find((l) => l.refused && own(l) && l.key === key && l.state === state && (l.at as number) > (last?.at ?? 0))?.at);
    const yes = ownerYes(main, asked.includes(undefined) ? Infinity : Math.max(...(asked as number[]))).find((y) => take(y, id, at.common));
    if (yes === undefined) {
      wait.forEach(({ key }, i) => asked[i] ?? write(at.log, { refused: true, wt: at.wt, record: main, key, state, at: Date.now() }));
      const ran = wait.map(({ key, done }) => ({ key, n: starts(done, key), told: done.map(told).join('; ') })), them = wait.length > 1 ? 'them' : 'it';
      return stop(
        `BLOCKED: the full run ${ran.map((r) => `${r.key} ran ${r.n} times`).join(', ')} on the same code (tracked and new files). Only the owner can allow one more; FULL_RUN_WHY does not help, and no other script or spelling either.`,
        'Go on with other work. Tell the owner exactly this (a helper: give it to the session that started you):',
        `  ${ran.map((r) => `The full test run ${r.key} ran ${r.n === 2 ? 'twice' : `${r.n} times`} on the same code (${r.told}).`).join(' ')} I want to start ${them} once more${why === '' ? '' : `, because: ${why}`}. The narrow way is to test only what failed. To allow one more full run, type: ${YES}`,
        `The owner has to type it in the terminal of this session, as the whole message; it is good for one run. Or they start the run with "!", or set full_run_limit = off in .gsd.conf.`,
      );
    }
    start.yes = yes;
  }
  write(at.log, start);
  return GO;
}

/** After a command, also a failed one: how long a run in front took, and what it found. */
function after(p: Obj, id: string, command: string, cwd: string): HookAnswer {
  // a script may be gone by now: then the worktree of the session
  const at = find(command, cwd)?.at ?? place(cwd), r = at === null ? undefined : runsIn(allLines(at.common)).find((x) => x.id === id);
  if (at === null || r === undefined) return GO;
  const said = obj(p.tool_response), error = str(p.error), task = str(said.backgroundTaskId);
  const ms = typeof p.duration_ms === 'number' ? p.duration_ms : Date.now() - r.at;
  const text = `${str(said.stdout)}\n${str(said.stderr)}\n${error}`.replace(/\x1b\[[\d;]*m/g, '');
  // `12 passed`, and `ℹ pass 12` or `# pass 12` of node --test
  const number = (word: string): string | [] => {
    const node = [...text.matchAll(new RegExp(`^[ℹ#] ${word} (\\d+)\\s*$`, 'gm'))].at(-1)?.[1] ?? '0';
    return text.match(new RegExp(`\\b\\d+ ${word}(ed|ing)\\b`, 'g'))?.at(-1) ?? (node === '0' ? [] : `${node} ${word}ed`);
  };
  const found = ['fail', 'pass'].flatMap(number).join(', ') || (/^Exit code \d+/.exec(error)?.[0].toLowerCase() ?? '');
  if (task !== '') write(at.log, { id, task, bg: true });
  else if (r.shell !== true || ms >= LONG) write(at.log, { id, ms, found });
  else write(at.log, { id, started: true }); // with `&`: it goes on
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

export function main(): number {
  const r = fullRunHook(readFileSync(0, 'utf8'));
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  return r.rc;
}
