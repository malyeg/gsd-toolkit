// sessions.ts — one small note per Claude or Codex session of a set-up repo: is it working,
// or is it the user's turn, since when, and the last thing it said. Written by the
// `gsdt-notify --hook` user hooks (Claude: UserPromptSubmit, Stop, Notification,
// PreToolUse(AskUserQuestion), SubagentStop, SessionEnd; Codex: UserPromptSubmit, Stop, PermissionRequest,
// SessionEnd), read by gsdt-list, gsdt-board and gsdt-doctor --all.
//
// Machine-local: ${XDG_CONFIG_HOME:-~/.config}/gsd/sessions/<session id>.json. Never in
// a repo. The writer runs inside a hook: it must never throw to its caller's caller
// (recordHook's caller catches), print nothing, and stay cheap (one git call for a
// session it has not seen in this folder yet, none after).
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findMain, git, toolkitRepo } from './common.ts';
import { WIN, normalizePath, spawnSyncX } from './spawn.ts';

/** waiting and asking indicate user input. Idle indicates an ordinary end of turn. */
export type SessionState = 'working' | 'waiting' | 'asking' | 'background' | 'idle' | 'unknown';

export type SessionNote = {
  id: string;
  /** the session's name (claude --name / /rename), '' when it has none */
  title: string;
  cwd: string;
  /** the checkout the session stands in (git toplevel) */
  top: string;
  /** the repo's main checkout */
  main: string;
  state: SessionState;
  /** ms since the epoch: when it entered this state */
  since: number;
  /** ms since the epoch: the last hook on disk, or more recent transcript activity in a reader's view */
  updated: number;
  /** one line: the question it stopped on, or its last line */
  last: string;
  transcript: string;
  /** the agent's process (Claude: CLAUDE_PID; Codex: the hook's parent), 0 when unknown */
  pid: number;
  /** the agent: 'claude' or 'codex' (a note written before this field: 'claude') */
  provider: SessionProvider;
  /** Task IDs last reported by Stop. Empty IDs are tasks that cannot be matched to a completion event. */
  backgroundTaskIds?: string[];
};

export type SessionProvider = 'claude' | 'codex';

/**
 * Which agent sent a hook payload. Claude gives every hook CLAUDE_PROJECT_DIR (and CLAUDE_PID);
 * Codex gives a hook no CLAUDE_* (nor CODEX_*) variable, and its payloads carry `turn_id` or
 * `model`. So: codex = neither CLAUDE_PID nor CLAUDE_PROJECT_DIR in the env AND a `turn_id` or
 * `model` key in the payload; everything else is claude, as before.
 */
export function payloadProvider(p: Record<string, unknown>, env: NodeJS.ProcessEnv): SessionProvider {
  if (nz(env.CLAUDE_PID) !== undefined || nz(env.CLAUDE_PROJECT_DIR) !== undefined) return 'claude';
  return typeof p.turn_id === 'string' || typeof p.model === 'string' ? 'codex' : 'claude';
}

/** Notification types that are news, not a session waiting for the user. */
export const NOT_WAITING = new Set([
  'auth_success',
  'auth_storage_failure',
  'elicitation_complete',
  'elicitation_response',
  'agent_completed',
  'quota_auto_resume_fired',
  'quota_auto_resume_stale',
  'quota_auto_resume_disabled',
  'plugin_notification',
]);

/** a note nobody touched for this long is gone (its session died without a SessionEnd) */
const FORGET_MS = 14 * 24 * 3600 * 1000;
/** with no pid to ask, a note older than this is not shown */
const UNKNOWN_PID_MS = 3 * 24 * 3600 * 1000;
/** an "asking" note whose transcript moved on this much later was answered */
const ANSWERED_MS = 20 * 1000;
/** Background tasks have no regular heartbeat. Old observations can no longer confirm activity. */
const BACKGROUND_FRESH_MS = 15 * 60 * 1000;

const nz = (s: string | undefined): string | undefined => (s === undefined || s === '' ? undefined : s);

export function sessionsDir(env: NodeJS.ProcessEnv = process.env): string {
  return `${nz(env.XDG_CONFIG_HOME) ?? `${env.HOME ?? env.USERPROFILE ?? ''}/.config`}/gsd/sessions`;
}

const safeId = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

const looksLikeQuestion = (line: string): boolean => /[?？؟]["'”’»)]*$/u.test(line);
const stoppedState = (last: string): SessionState => looksLikeQuestion(last) ? 'waiting' : 'idle';

/** The line worth showing from a reply: its last line with a question mark, else its last line. Markdown marks dropped. */
export function lastLine(text: string, max = 160): string {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l !== '');
  if (lines.length === 0) return '';
  let pick = lines[lines.length - 1] as string;
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 12; i--) {
    if (looksLikeQuestion(lines[i] as string)) {
      pick = lines[i] as string;
      break;
    }
  }
  const chars = Array.from(pick);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : pick;
}

function readNote(file: string): SessionNote | null {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8')) as Partial<SessionNote> | null;
    if (j === null || typeof j !== 'object' || typeof j.id !== 'string' || typeof j.main !== 'string') return null;
    const s = (v: unknown): string => (typeof v === 'string' ? v : '');
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const state = s(j.state);
    return {
      id: j.id,
      title: s(j.title),
      cwd: s(j.cwd),
      top: s(j.top),
      main: j.main,
      state: state === 'waiting' ? stoppedState(s(j.last))
        : state === 'asking' || state === 'background' || state === 'idle' || state === 'unknown' ? state : 'working',
      since: n(j.since),
      updated: n(j.updated),
      last: s(j.last),
      transcript: s(j.transcript),
      pid: n(j.pid),
      // a note written before the field was a Claude session's
      provider: j.provider === 'codex' ? 'codex' : 'claude',
      ...(Array.isArray(j.backgroundTaskIds) && j.backgroundTaskIds.every((id) => typeof id === 'string')
        ? { backgroundTaskIds: j.backgroundTaskIds }
        : {}),
    };
  } catch {
    return null;
  }
}

/**
 * The first arguments of a `codex` process that is NOT a window the user types in: the shared
 * background daemon (`codex app-server --listen unix:// --managed-daemon`, and its helper
 * `codex app-server daemon …`) and the non-interactive runs (`codex exec`, a helper, the owner
 * test's reviewer, `codex mcp`, `codex sandbox`, `codex login`).
 */
export const CODEX_NOT_WINDOW = new Set(['app-server', 'exec', 'exec-server', 'mcp', 'sandbox', 'login']);

/**
 * `ps` as `[pid, args]` rows: one process (`pid`) or every process. null = cannot tell (Windows, no
 * `ps`, it failed). `GSD_PS_STUB=<file>` (tests) reads the rows from that file instead, one
 * `<pid> <args>` per line (a missing file = `ps` failed), so a test never sees the machine's own.
 */
export function psRows(env: NodeJS.ProcessEnv = process.env, pid = 0): Array<[number, string]> | null {
  if (WIN) return null;
  let text: string;
  const stub = env.GSD_PS_STUB;
  if (stub !== undefined && stub !== '') {
    try {
      text = readFileSync(stub, 'utf8');
    } catch {
      return null;
    }
  } else {
    const r = spawnSyncX('ps', pid > 0 ? ['-o', 'pid=,args=', '-p', String(pid)] : ['-axo', 'pid=,args='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (r.error || typeof r.stdout !== 'string') return null;
    // `ps -p` exits 1 when the process is gone: no rows, not "cannot tell"
    if (r.status !== 0 && !(pid > 0 && r.stdout.trim() === '')) return null;
    text = r.stdout;
  }
  const rows: Array<[number, string]> = [];
  for (const l of text.split('\n')) {
    const m = /^\s*([0-9]+)\s+(.*?)\s*$/.exec(l);
    if (m) rows.push([Number.parseInt(m[1] as string, 10), m[2] as string]);
  }
  return pid > 0 ? rows.filter(([p]) => p === pid) : rows;
}

/** Is this process (its args) a Codex window, not the daemon or a non-interactive run? */
export function codexWindowArgs(args: string): boolean {
  const w = args.trim().split(/\s+/);
  return path.basename(w[0] ?? '') === 'codex' && !CODEX_NOT_WINDOW.has(w[1] ?? '');
}

/** Does any Codex window run on this machine? null = cannot tell (no `ps`, Windows). */
export function codexWindowRuns(env: NodeJS.ProcessEnv = process.env): boolean | null {
  const rows = psRows(env);
  return rows === null ? null : rows.some(([, a]) => codexWindowArgs(a));
}

/**
 * The pid to keep for a Codex hook's parent `ppid`. Codex runs hooks from the process that runs the
 * session: in its normal mode that is the shared daemon (`codex app-server … --managed-daemon`,
 * alive for days, the parent of every session's hooks), and only a window started with `-c`
 * overrides runs its own server. The daemon says nothing about one window: no pid then (the note is
 * shown while a Codex window runs, see readSessions). `ps` cannot tell: the parent, as before.
 */
function codexParentPid(ppid: number, env: NodeJS.ProcessEnv): number {
  if (WIN || !(ppid > 1)) return 0;
  const rows = psRows(env, ppid);
  if (rows === null || rows.length === 0) return ppid;
  return rows.some(([, a]) => a.includes('app-server')) ? 0 : ppid;
}

/** Remove one session's note (the launcher closed that session by a signal: no SessionEnd hook ran). */
export function removeNote(id: string, env: NodeJS.ProcessEnv = process.env): void {
  const s = safeId(id);
  if (s !== '') rmSync(path.join(sessionsDir(env), `${s}.json`), { force: true });
}

/** Every note in the folder (no filter, no alive test): the launcher reads its own window's. */
export function allNotes(env: NodeJS.ProcessEnv = process.env): SessionNote[] {
  const dir = sessionsDir(env);
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  const out: SessionNote[] = [];
  for (const f of names) {
    if (!f.endsWith('.json')) continue;
    const n = readNote(path.join(dir, f));
    if (n !== null) out.push(n);
  }
  return out;
}

/** One session's note by its id, or null. */
export function noteById(id: string, env: NodeJS.ProcessEnv = process.env): SessionNote | null {
  const s = safeId(id);
  return s === '' ? null : readNote(path.join(sessionsDir(env), `${s}.json`));
}

/** Is this process there? null = cannot tell (no pid). EPERM = there. */
export function pidAlive(pid: number): boolean | null {
  return alive(pid);
}

/** Is this process there? null = cannot tell (no pid). */
function alive(pid: number): boolean | null {
  if (!(pid > 1)) return null;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function transcriptActivity(note: SessionNote): number {
  if (note.transcript === '') return 0;
  try {
    return statSync(note.transcript).mtimeMs;
  } catch {
    return 0;
  }
}

/** Did the transcript move on after a question with no hook to say it was answered? */
const movedOn = (note: SessionNote): boolean => transcriptActivity(note) - note.updated > ANSWERED_MS;

function prune(dir: string, now: number): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const f of names) {
    if (!f.endsWith('.json')) continue;
    const file = path.join(dir, f);
    const note = readNote(file);
    let gone: boolean;
    if (note !== null) gone = alive(note.pid) === false || now - note.updated > FORGET_MS;
    else {
      // not a note we can read: its age is all there is
      try {
        gone = Date.now() - statSync(file).mtimeMs > FORGET_MS;
      } catch {
        continue;
      }
    }
    if (gone) rmSync(file, { force: true });
  }
}

/**
 * One hook payload → the session's note written, changed or removed. Nothing outside a
 * set-up repo. Returns the note it wrote (tests), or null.
 */
export function recordHook(payload: unknown, fallbackCwd: string, env: NodeJS.ProcessEnv = process.env, now: number = Date.now(), ppid: number = process.ppid): SessionNote | null {
  const p = (payload !== null && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}) as Record<string, unknown>;
  const str = (k: string): string => (typeof p[k] === 'string' ? (p[k] as string) : '');
  const event = str('hook_event_name');
  const id = safeId(str('session_id'));
  if (id === '') return null;
  const dir = sessionsDir(env);
  const file = path.join(dir, `${id}.json`);
  if (event === 'SessionEnd') {
    rmSync(file, { force: true });
    return null;
  }
  const old = readNote(file);
  let state: SessionState;
  let last = old?.last ?? '';
  let backgroundTaskIds: string[] | undefined;
  if (event === 'UserPromptSubmit') {
    state = 'working';
    last = '';
  } else if (event === 'Stop') {
    if (Array.isArray(p.background_tasks)) {
      backgroundTaskIds = p.background_tasks.map((task: unknown) => {
        const id = (task as { id?: unknown } | null)?.id;
        return typeof id === 'string' ? id : '';
      });
    }
    last = lastLine(str('last_assistant_message'));
    state = backgroundTaskIds?.length ? 'background' : stoppedState(last);
  } else if (event === 'SubagentStop') {
    const agent = str('agent_id');
    if (old?.state !== 'background' || agent === '' || !old.backgroundTaskIds?.includes(agent)) return null;
    backgroundTaskIds = old.backgroundTaskIds.filter((task) => task !== agent);
    state = backgroundTaskIds.length ? 'background' : stoppedState(last);
    if (state === 'idle') last = 'Background work ended.';
  } else if (event === 'PreToolUse') {
    if (str('tool_name') !== 'AskUserQuestion') return null;
    state = 'asking';
    const ti = p.tool_input as { questions?: { question?: unknown }[] } | undefined;
    const q = ti && Array.isArray(ti.questions) && typeof ti.questions[0]?.question === 'string' ? (ti.questions[0].question as string) : '';
    last = lastLine(q) || 'has a question for you';
  } else if (event === 'PermissionRequest') {
    // Codex: the session stopped on an approval prompt mid-turn
    state = 'asking';
    const ti = p.tool_input as { command?: unknown } | undefined;
    const c = ti !== null && typeof ti === 'object' && typeof ti.command === 'string' ? ti.command : '';
    last = c !== '' ? lastLine(`asks to run: ${c}`) : 'asks for your approval';
  } else if (event === 'Notification') {
    const kind = str('notification_type');
    if (kind === 'agent_completed' && old?.state === 'background' && !old.backgroundTaskIds?.some(Boolean)) {
      // Older events can report a completion without identifying which task ended.
      state = 'unknown';
    } else {
      // An idle reminder reports no new question or approval request.
      if (NOT_WAITING.has(kind) || kind === 'idle_prompt') return null;
      state = 'asking';
      // the prompt of a question already noted (AskUserQuestion, then its dialog): keep the question
      if (old !== null && old.state === 'asking' && !movedOn(old)) last = old.last;
      else last = lastLine(str('message')) || 'is waiting for you';
    }
  } else return null;
  // asked, answered, and asking again: a new wait, not the old one
  const sameWait = old !== null && old.state === state && old.since > 0 && !(state === 'asking' && movedOn(old));

  const cwd = str('cwd') || fallbackCwd;
  let main = '';
  let top = '';
  if (old !== null && old.cwd === cwd && old.main !== '') {
    main = old.main;
    top = old.top;
  } else {
    main = findMain(cwd);
    if (main === '' || !toolkitRepo(main)) return null;
    const t = git(cwd, ['rev-parse', '--show-toplevel']);
    top = t.status === 0 && t.stdout.trim() !== '' ? t.stdout.trim() : cwd;
  }
  const provider = old?.provider === 'codex' ? 'codex' : payloadProvider(p, env);
  // Claude: CLAUDE_PID. Codex runs the hook command (`[ … ] || exec <bin>/gsdt-notify --hook`) from a
  // shell that exec's the program, so the hook's parent is the process that runs the session: the
  // window only when it runs its own server, else the shared daemon, which is no pid
  // (codexParentPid). Asked once: when the note is new or has no pid yet; a note that holds a pid
  // keeps it (a note written before this rule may hold the daemon's: it goes at SessionEnd, or after
  // FORGET_MS). A parent of 1 (the hook was orphaned) is no pid.
  let pidEnv: number;
  if (provider === 'codex') pidEnv = old !== null && old.pid > 1 ? old.pid : codexParentPid(ppid, env);
  else pidEnv = Number.parseInt(env.CLAUDE_PID ?? '', 10);
  const note: SessionNote = {
    id,
    title: str('session_title') || (old?.title ?? ''),
    cwd,
    top: normalizePath(top),
    main: normalizePath(main),
    state,
    since: sameWait ? (old as SessionNote).since : now,
    updated: now,
    last,
    transcript: str('transcript_path') || (old?.transcript ?? ''),
    pid: Number.isFinite(pidEnv) && pidEnv > 1 ? pidEnv : (old?.pid ?? 0),
    provider,
    ...(state === 'background' && backgroundTaskIds !== undefined ? { backgroundTaskIds } : {}),
  };
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(note)}\n`);
  renameSync(tmp, file);
  // a new turn is a cheap moment to forget sessions that died without saying so
  if (event === 'UserPromptSubmit') prune(dir, now);
  return note;
}

/**
 * The live sessions of one repo (its main checkout), oldest state first. Read-only: a
 * dead session's note is skipped here and removed by the next hook.
 */
export function readSessions(main: string, env: NodeJS.ProcessEnv = process.env, now: number = Date.now()): SessionNote[] {
  const dir = sessionsDir(env);
  /** one `ps` per call, and only when a Codex note with no pid asks */
  let windows: boolean | null | undefined;
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  const want = normalizePath(main);
  const out: SessionNote[] = [];
  for (const f of names) {
    if (!f.endsWith('.json')) continue;
    const note = readNote(path.join(dir, f));
    if (note === null || normalizePath(note.main) !== want) continue;
    const a = alive(note.pid);
    if (a === false) continue;
    // a Codex note with no pid (its hooks ran from the shared daemon): gone when no Codex window
    // runs on this machine at all; `ps` cannot tell: the UNKNOWN_PID_MS rule below. Hidden, not deleted.
    if (a === null && note.provider === 'codex') {
      if (windows === undefined) windows = codexWindowRuns(env);
      if (windows === false) continue;
    }
    if (a === null && now - note.updated > UNKNOWN_PID_MS) continue;
    if (now - note.updated > FORGET_MS) continue;
    const activity = transcriptActivity(note);
    if (note.state === 'asking' && activity - note.updated > ANSWERED_MS) {
      // no hook says "the prompt was answered": the transcript moving on does
      note.state = 'working';
      note.since = activity;
      note.last = '';
    }
    note.updated = Math.max(note.updated, activity);
    // The daemon and an unrelated window cannot confirm that this turn is still running.
    if (a === null && note.provider === 'codex' && note.state === 'working') note.state = 'unknown';
    // This also covers old hook installations and tasks with no completion hook.
    if (note.state === 'background' && now - note.updated >= BACKGROUND_FRESH_MS) note.state = 'unknown';
    out.push(note);
  }
  return out.sort((x, y) => x.since - y.since || (x.id < y.id ? -1 : 1));
}

/** "now", "5m", "2h", "3d" */
export function ago(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** Is it the user's move in this session? */
export const yourTurn = (n: Pick<SessionNote, 'state'>): boolean => n.state === 'waiting' || n.state === 'asking';
