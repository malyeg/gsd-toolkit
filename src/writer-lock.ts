// src/writer-lock.ts — one writer for each worktree, whoever started it: gsdt-foreman, gsdt-start, or a session
// that runs gsdt-flow-next by hand. docs/plan-foreman-part1.md "The lock". Machine-local, outside the repo:
// ${XDG_CONFIG_HOME:-~/.config}/gsd/writers/<hash of the worktree>.json, so a sandboxed job cannot free it.
// Tests: tests/node/writer-lock.test.ts.
import { createHash, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { mayLive, procOf, psTable } from './ai-run.ts';
import type { Proc, PsRow } from './ai-run.ts';
import { sleepMs } from './common.ts';
import { allNotes, noteById, pidAlive, sessionsDir } from './sessions.ts';
import type { SessionNote } from './sessions.ts';
import { normalizePath } from './spawn.ts';

/** command = a gsdt command that changes the worktree, for as long as it runs */
export type WriterKind = 'foreman' | 'start' | 'session' | 'command';
export type Writer = {
  kind: WriterKind; top: string; phase: string; token: string; since: string;
  /** the process that holds it; null for a Codex session, known by its thread */
  holder: Proc | null; thread: string;
  /** what came from it: a job's watcher and helpers, the session gsdt-start opened */
  helpers: Proc[];
  /** a session's lock that commands took for it (borrowSession): their processes. What the session does itself makes it the session's */
  lent?: string[];
};
export type WriterAsk = { kind: WriterKind; phase: string; holder: Proc | null; thread?: string; lent?: string[] };
/** the environment name that tells a child it belongs to the holder */
export const WRITER_ENV = 'GSDT_WRITER';
/** set by a command that asks for its session: its process */
const LENT_ENV = 'GSDT_WRITER_LENT';

function writerFile(top: string, env: NodeJS.ProcessEnv): string {
  let real = top;
  try {
    real = realpathSync(top);
  } catch {
    // the name as given
  }
  return path.join(path.dirname(sessionsDir(env)), 'writers', `${createHash('sha256').update(normalizePath(real)).digest('hex').slice(0, 24)}.json`);
}

export function readWriter(top: string, env: NodeJS.ProcessEnv = process.env): Writer | null {
  try {
    const w = JSON.parse(readFileSync(writerFile(top, env), 'utf8')) as Writer;
    return typeof w.token === 'string' && Array.isArray(w.helpers) ? w : null;
  } catch {
    return null;
  }
}

/** the same process, living; where `ps` cannot be asked (Windows, inside a sandbox) its id has to do */
const lives = (p: Proc, rows: PsRow[] | null): boolean => (rows === null ? pidAlive(p.pid) === true : rows.some((r) => r.pid === p.pid && r.start === p.start));

const BUSY = new Set(['working', 'background', 'asking', 'waiting']);
/** the notes of the sessions behind a holder: its own process, or what it opened */
const notesOf = (w: Writer, env: NodeJS.ProcessEnv): SessionNote[] =>
  allNotes(env).filter((n) => (w.thread !== '' && n.id === w.thread) || (n.pid > 1 && [w.holder, ...w.helpers].some((p) => p?.pid === n.pid)));

export function writerLives(w: Writer, env: NodeJS.ProcessEnv = process.env, rows: PsRow[] | null = psTable()): boolean {
  if (w.holder !== null && lives(w.holder, rows)) return true;
  // a Codex thread left behind by /new keeps its note: only one that works, or waits for an answer, holds
  if (w.thread !== '' && BUSY.has(noteById(w.thread, env)?.state ?? '')) return true;
  return w.helpers.some((h) => lives(h, rows));
}

export function writerWords(w: Writer, rows: PsRow[] | null = psTable(), env: NodeJS.ProcessEnv = process.env): string {
  const title = notesOf(w, env).find((n) => n.title !== '')?.title ?? '';
  const who = w.kind === 'foreman' ? 'gsdt-foreman' : w.kind === 'command' ? 'a gsdt command' : `${w.kind === 'start' ? 'a session opened by gsdt-start' : 'a session'}${title === '' ? '' : ` ("${title}")`}`;
  const alive = w.holder !== null && lives(w.holder, rows) ? [w.holder] : w.helpers.filter((h) => lives(h, rows));
  const id = w.thread !== '' ? `Codex thread ${w.thread}` : alive.length > 0 ? `${alive[0] === w.holder ? 'process' : 'it ended, but what it started still runs: process'} ${alive.map((p) => p.pid).join(', ')}` : 'ended';
  return `${who} works in this worktree since ${w.since} (${id})`;
}

export function takeWriter(top: string, ask: WriterAsk, env: NodeJS.ProcessEnv = process.env): { ok: true; token: string } | { ok: false; why: string } {
  const file = writerFile(top, env);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const w: Writer = { kind: ask.kind, top, phase: ask.phase, token: randomUUID(), since: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), holder: ask.holder, thread: ask.thread ?? '', helpers: [], ...(ask.lent === undefined ? {} : { lent: ask.lent }) };
  const tmp = `${file}.${w.token}`;
  writeFileSync(tmp, `${JSON.stringify(w)}\n`, { mode: 0o600 });
  try {
    for (let i = 0; i < 100; i++) {
      try {
        linkSync(tmp, file); // whole, and only for the first one
        return { ok: true, token: w.token };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      const old = readWriter(top, env);
      const rows = psTable();
      if (old !== null && writerLives(old, env, rows)) return { ok: false, why: writerWords(old, rows, env) };
      clearDead(top, file, env);
    }
    return { ok: false, why: `the lock ${file} could not be taken` };
  } finally {
    rmSync(tmp, { force: true });
  }
}

let self: Proc | undefined;
/** Every change of an existing lock file, one at a time: read, decide and replace belong together. The turn names its
    owner, and only a dead one loses it, however long it takes. null = no turn. */
function inTurn<T>(file: string, f: () => T): T | null {
  const turn = `${file}.turn`, id = randomUUID(), mine = `${turn}.${id}`;
  self ??= procOf(process.pid) ?? { pid: process.pid, start: '' };
  writeFileSync(mine, JSON.stringify({ ...self, id }), { mode: 0o600 });
  const now = (): string => {
    try {
      return readFileSync(turn, 'utf8');
    } catch {
      return '';
    }
  };
  try {
    for (const until = Date.now() + 15_000; ; sleepMs(20)) {
      try {
        linkSync(mine, turn);
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      if (Date.now() > until) return null;
      const text = now();
      if (text === '') continue;
      const p = JSON.parse(text) as Proc;
      if (p.start === '' ? pidAlive(p.pid) !== false : mayLive(p)) continue;
      // Its owner is dead. Each turn has its own id, and whoever removes this one needs the turn for exactly that:
      // so nobody removes a newer one that came in between.
      inTurn(`${turn}-${createHash('sha256').update(text).digest('hex').slice(0, 12)}`, () => {
        if (now() === text) rmSync(turn, { force: true });
      });
    }
    try {
      return f();
    } finally {
      rmSync(turn, { force: true });
    }
  } finally {
    rmSync(mine, { force: true });
  }
}
function replace(file: string, w: Writer): void {
  const tmp = `${file}.${randomUUID()}`;
  writeFileSync(tmp, `${JSON.stringify(w)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}

/** Remove a dead holder's file: two that both saw it dead must not remove the next holder's. */
function clearDead(top: string, file: string, env: NodeJS.ProcessEnv): void {
  inTurn(file, () => {
    const now = readWriter(top, env);
    if (now === null || !writerLives(now, env)) rmSync(file, { force: true });
  });
}

function change(top: string, token: string, env: NodeJS.ProcessEnv, f: (w: Writer) => Writer): boolean {
  const file = writerFile(top, env);
  if (readWriter(top, env)?.token !== token) return false;
  return inTurn(file, () => {
    const w = readWriter(top, env);
    if (w === null || w.token !== token) return false;
    replace(file, f(w));
    return true;
  }) ?? false;
}

/** What came from the holder and must end before another may write. Only with the holder's token. */
export const setHelpers = (top: string, token: string, helpers: Proc[], env: NodeJS.ProcessEnv = process.env): boolean => change(top, token, env, (w) => ({ ...w, helpers }));

/** `holder`: only while it is still this process's (a foreman that was taken on is not). `lent`: only when it was lent and nobody has it any more. */
export function releaseWriter(top: string, token: string, env: NodeJS.ProcessEnv = process.env, holder?: number, lent = false): void {
  const file = writerFile(top, env);
  if (readWriter(top, env)?.token !== token) return;
  inTurn(file, () => {
    const w = readWriter(top, env);
    if (w?.token === token && (holder === undefined || w.holder?.pid === holder) && (!lent || w.lent?.length === 0)) {
      // a foreman that ends while something of its jobs still runs leaves the worktree held for that
      const rows = psTable();
      if (w.kind === 'foreman' && w.helpers.some((h) => mayLive(h, rows))) return;
      rmSync(file, { force: true });
    }
  });
}

/** the session this command runs in, as a holder; null = a plain terminal, or a session that cannot be told */
function sessionOf(env: NodeJS.ProcessEnv): WriterAsk | null {
  const pid = Number.parseInt(env.CLAUDE_PID ?? '', 10);
  if (pid > 1) return { kind: 'session', phase: '', holder: procOf(pid) ?? { pid, start: '' } };
  const thread = env.CODEX_THREAD_ID ?? '';
  // several Codex windows can share one process: the thread is the session, and its note says it lives
  return thread !== '' && noteById(thread, env) !== null ? { kind: 'session', phase: '', holder: null, thread } : null;
}

const ours = (w: Writer, env: NodeJS.ProcessEnv, me: WriterAsk | null): boolean =>
  env[WRITER_ENV] === w.token || (me !== null && ((me.holder !== null && w.holder?.pid === me.holder.pid) || (me.thread !== undefined && me.thread !== '' && me.thread === w.thread)));

const advice = (w: Writer): string => (w.kind === 'foreman' ? 'Wait until it ends, or stop it with Ctrl-C in its window'
  : w.kind === 'command' ? 'Wait until it ends'
  : `Close that session, or go on there. Left open and not working: gsdt-start -p ${w.phase} --take-over, in your own terminal`);

/** gsdt-start --take-over: the owner frees a worktree whose session was left open. '' = free now, else why not. */
export function takeOver(top: string, env: NodeJS.ProcessEnv = process.env): string {
  if ((env.GSDT_JOB ?? '') !== '') return 'this is a job of the foreman: only the owner takes a worktree over';
  if (sessionOf(env) !== null || (env.CLAUDECODE ?? '') !== '') return '--take-over is for the owner: run it in your own terminal, not inside a session';
  const w = readWriter(top, env);
  if (w === null || !writerLives(w, env)) return '';
  const words = writerWords(w, undefined, env);
  if (w.kind === 'foreman' || w.kind === 'command') return `${words}. ${advice(w)}`;
  if (notesOf(w, env).some((n) => n.state === 'working' || n.state === 'background')) return `${words}, and it is working right now. Wait, or stop it there first`;
  releaseWriter(top, w.token, env);
  return '';
}

/** Why this command may not write in the worktree: another one holds it. '' = free, or it is ours. */
export function writerProblem(top: string, env: NodeJS.ProcessEnv = process.env): string {
  const w = readWriter(top, env);
  if (w === null) return '';
  const me = sessionOf(env);
  if (ours(w, env, me)) {
    if (me !== null) keepLent(top, w, env);
    return '';
  }
  const rows = psTable();
  return writerLives(w, env, rows) ? `${writerWords(w, rows, env)}. Two writers in one worktree overwrite each other. ${advice(w)}` : '';
}

/**
 * A session asks for its phase's next step: it becomes the writer. Returns why not ('' = fine). A plain
 * terminal only reads, unless what it asks for `writes` (preparing or saving a review).
 */
export function sessionTakes(top: string, phase: string, writes: boolean, env: NodeJS.ProcessEnv = process.env): string {
  if (!writes && sessionOf(env) === null) return '';
  if (writes && sessionOf(env) === null) return startTakes(top, phase, 'command');
  const problem = writerProblem(top, env);
  if (problem !== '') return problem;
  const me = sessionOf(env);
  const w = readWriter(top, env);
  if (me === null) return '';
  const lent = env[LENT_ENV] || undefined;
  try {
    if (w !== null && ours(w, env, me) && writerLives(w, env)) {
      keepLent(top, w, env);
      return '';
    }
    const r = takeWriter(top, { ...me, phase, ...(lent === undefined ? {} : { lent: [lent] }) }, env);
    return r.ok ? '' : r.why;
  } catch {
    return ''; // a session whose own sandbox cannot write there: it works as before
  }
}

/** The holder's session does something: itself, and the lock is its own; or a command does it for the session, and is one more that has it lent. */
function keepLent(top: string, w: Writer, env: NodeJS.ProcessEnv): void {
  const id = env[LENT_ENV] || undefined;
  if (w.lent === undefined || (id !== undefined && w.lent.includes(id))) return;
  try {
    change(top, w.token, env, ({ lent = [], ...x }) => (id === undefined ? x : { ...x, lent: [...lent, id] }));
  } catch {
    // its sandbox cannot write there
  }
}

/** gsdt-plan asks gsdt-flow-next itself, and that makes its session the writer. When it was none before, and did not ask itself meanwhile, it is none after. */
export function borrowSession(top: string): void {
  const id = String(process.pid);
  process.env[LENT_ENV] = id;
  process.on('exit', () => {
    try {
      const w = readWriter(top);
      if (w?.lent?.includes(id) !== true) return;
      // another gsdt-plan of the session may go on with it; one that died does not
      const left = (x: Writer): string[] => (x.lent ?? []).filter((p) => p !== id && pidAlive(Number(p)) !== false);
      change(top, w.token, process.env, (x) => (x.lent === undefined ? x : { ...x, lent: left(x) }));
      releaseWriter(top, w.token, process.env, undefined, true);
    } catch {
      // its sandbox cannot write there
    }
  });
}

/** gsdt-start, or another command, before it changes an existing worktree: '' and this process holds it until it ends (or its session does), else why not. */
export function startTakes(top: string, phase: string, kind: WriterKind = 'start'): string {
  const problem = writerProblem(top);
  if (problem !== '') return problem;
  const w = readWriter(top);
  if (w !== null && ours(w, process.env, sessionOf(process.env)) && writerLives(w)) return ''; // ours already; one that came since is not
  let r: ReturnType<typeof takeWriter>;
  try {
    r = takeWriter(top, { kind, phase, holder: procOf(process.pid) ?? { pid: process.pid, start: '' } });
  } catch {
    return ''; // the settings folder cannot be written: no lock, and the start works as before
  }
  if (!r.ok) return r.why;
  const { token } = r;
  process.env[WRITER_ENV] = token; // what it starts belongs to it
  process.on('exit', () => releaseWriter(top, token));
  return '';
}
/** the session gsdt-start opened: the worktree stays held while it lives, also when gsdt-start is killed */
export function startOpened(top: string, pid: number): void {
  const p = procOf(pid);
  const token = process.env[WRITER_ENV] ?? '';
  if (p !== null && token !== '') setHelpers(top, token, [p]);
}
/** A new foreman goes on where one died: same token, new holder. false = that one lives, or somebody else was first. */
export function adoptWriter(top: string, token: string, holder: Proc, env: NodeJS.ProcessEnv = process.env): boolean {
  const file = writerFile(top, env);
  return inTurn(file, () => {
    const w = readWriter(top, env);
    if (w === null || w.token !== token || w.kind !== 'foreman' || (w.holder !== null && lives(w.holder, psTable()))) return false;
    replace(file, { ...w, holder });
    return true;
  }) ?? false;
}
