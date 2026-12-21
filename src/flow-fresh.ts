// flow-fresh.ts — a fresh Codex session for each new flow step (the Codex twin of the Claude mod
// mods/gsdt-flow-fresh/, docs/codex-gaps.md gaps 1 and 2).
//
// /gsdt-flow runs a phase step after step in one session, and each step used to start with what
// the earlier ones left in the context. Claude's mod clears the session between steps. Codex has
// no mod API and nothing can clear a running session from outside; but `gsdt-start --flow` is the
// PARENT of the Codex window it opens. So:
//  - gsdt-start writes a launch record for the worktree (machine-local, never in a repo) and keeps
//    watching the window (src/stdio.ts runSupervised);
//  - gsdt-flow-next, run by that session, asks freshNeed (the one answer) with the context size
//    read from the session's own log, and on yes prints `fresh=<step>` and tells the agent to end
//    its turn;
//  - once the turn ended (the session's note says `waiting`) and the last gsdt-flow-next output in
//    the log holds that line with nothing typed after it, gsdt-start closes the window and opens a
//    new one on the same phase (a new process = a fresh context), with the exec model for `execute`.
// Nothing here changes what a gate checks: with no record (any session not opened this way, every
// Claude session) gsdt-flow-next prints exactly what it did before.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { codexLogTail, codexTyped } from './batch-report.ts';
import { confGet } from './common.ts';
import { modelValidate, sessionProvider } from './provider.ts';
import { allNotes, noteById, pidAlive } from './sessions.ts';
import type { SessionNote } from './sessions.ts';
import { normalizePath } from './spawn.ts';

/** steps that need what was just said or done in the session: never a fresh start (the mod's set) */
export const KEEP_CONTEXT_STEPS: ReadonlySet<string> = new Set(['ui-decision', 'ui-agree', 'replan', 'done']);
/** a fresh session only when the context holds at least this many tokens (GSDT_FLOW_FRESH_MIN; the mod's number) */
export const FRESH_MIN = 100_000;
/** the step that builds: it may get its own model */
export const EXEC_STEP = 'execute';

export type FreshInput = {
  /** the step gsdt-flow-next names now */
  step: string;
  /** the step the session was opened on (the launch record) */
  startStep: string;
  /** how full the context is now (the last token count of the session's log) */
  tokens: number;
  min: number;
  off: boolean;
  /** the model `execute` gets ('' = no switch) */
  execModel: string;
  /** the model the session runs on now ('' = not known) */
  model: string;
};

/**
 * THE answer to "does this step start in a fresh session", as the mod: never when off; never for
 * the step the session was opened on, nor for a step that needs the context; yes when the context
 * holds at least `min` tokens; also yes, whatever the size, for `execute` when an exec model is set
 * and the session is not on it. `model` = the model the new session gets: the exec model for
 * `execute`, otherwise the one the session is on now (so it stays on the exec model after `execute`).
 */
export function freshNeed(i: FreshInput): { fresh: boolean; model: string } {
  const model = i.step === EXEC_STEP && i.execModel !== '' ? i.execModel : i.model;
  if (i.off || i.step === '' || i.step === i.startStep || KEEP_CONTEXT_STEPS.has(i.step)) return { fresh: false, model };
  if (i.step === EXEC_STEP && i.execModel !== '' && i.model !== i.execModel) return { fresh: true, model };
  return { fresh: i.tokens >= i.min, model };
}

export type FreshSettings = { off: boolean; min: number; execModel: string };

/**
 * The launcher's settings, from ITS environment (the mod's names) and main's `.gsd.conf`:
 * GSDT_FLOW_FRESH=0 = off; GSDT_FLOW_FRESH_MIN=<tokens>; GSDT_FLOW_EXEC_MODEL=0 (or off) = no model
 * switch. The model itself is Codex's own: GSD_CODEX_EXEC_MODEL=<model> wins over `codex_exec_model`
 * (empty or `default` = none). A model NAME in GSDT_FLOW_EXEC_MODEL is the Claude mod's (e.g. opus)
 * and is never given to Codex. A model that is not one model id is none (doctor T059 names a bad key).
 */
export function freshSettings(main: string, env: NodeJS.ProcessEnv = process.env): FreshSettings {
  const off = env.GSDT_FLOW_FRESH === '0';
  const m = env.GSDT_FLOW_FRESH_MIN ?? '';
  const min = /^[0-9]+$/.test(m) ? Number.parseInt(m, 10) : FRESH_MIN;
  const sw = (env.GSDT_FLOW_EXEC_MODEL ?? '').trim();
  const raw = (env.GSD_CODEX_EXEC_MODEL ?? '').trim();
  let execModel = sw === '0' || sw === 'off' || raw === '0' || raw === 'off' ? '' : raw !== '' ? raw : confGet(main, 'codex_exec_model');
  if (execModel === 'default' || modelValidate('codex', execModel) !== null) execModel = '';
  return { off, min, execModel };
}

// ── the launch record ────────────────────────────────────────────────────────────────────────

/** what gsdt-start writes for a worktree it watches; gsdt-flow-next only reads it */
export type LaunchRecord = {
  worktree: string;
  /** the launcher (gsdt-start) */
  pid: number;
  phase: string;
  startStep: string;
  min: number;
  off: boolean;
  execModel: string;
  /** the model the window was opened with ('' = Codex's default) */
  model: string;
  /** ms since the epoch */
  at: number;
};

const nz = (s: string | undefined): string | undefined => (s === undefined || s === '' ? undefined : s);

/** the folder: ${XDG_CONFIG_HOME:-~/.config}/gsd/flow-fresh (machine-local) */
export function freshDir(env: NodeJS.ProcessEnv = process.env): string {
  return `${nz(env.XDG_CONFIG_HOME) ?? `${env.HOME ?? env.USERPROFILE ?? ''}/.config`}/gsd/flow-fresh`;
}

/** a worktree path as both sides see it: the real path, normalized */
function samePath(p: string): string {
  let r = p;
  try {
    r = realpathSync(p);
  } catch {
    // gone: as given
  }
  return normalizePath(r).replace(/\/+$/, '');
}

export function recordPath(worktree: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(freshDir(env), `${createHash('sha1').update(samePath(worktree)).digest('hex')}.json`);
}

export function writeRecord(r: LaunchRecord, env: NodeJS.ProcessEnv = process.env): void {
  const file = recordPath(r.worktree, env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(r)}\n`);
  renameSync(tmp, file);
}

export function removeRecord(worktree: string, env: NodeJS.ProcessEnv = process.env): void {
  rmSync(recordPath(worktree, env), { force: true });
}

export function readRecord(worktree: string, env: NodeJS.ProcessEnv = process.env): LaunchRecord | null {
  try {
    const j = JSON.parse(readFileSync(recordPath(worktree, env), 'utf8')) as Partial<LaunchRecord> | null;
    if (j === null || typeof j !== 'object' || typeof j.pid !== 'number' || typeof j.startStep !== 'string') return null;
    const s = (v: unknown): string => (typeof v === 'string' ? v : '');
    return {
      worktree: s(j.worktree),
      pid: j.pid,
      phase: s(j.phase),
      startStep: j.startStep,
      min: typeof j.min === 'number' && Number.isFinite(j.min) ? j.min : FRESH_MIN,
      off: j.off === true,
      execModel: s(j.execModel),
      model: s(j.model),
      at: typeof j.at === 'number' ? j.at : 0,
    };
  } catch {
    return null;
  }
}

// ── the session's log ────────────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

/** how full the context is now and the model, from the end of a Codex log (0 / '' = not found) */
export function codexContext(file: string): { tokens: number; model: string } {
  let tokens = -1;
  let model = '';
  // the last token count is near the end; a turn_context may be further up: a bigger window then
  for (const bytes of [1 << 20, 16 << 20]) {
    const lines = codexLogTail(file, bytes);
    for (let i = lines.length - 1; i >= 0 && (tokens < 0 || model === ''); i--) {
      const o = lines[i] as Obj;
      const p = isObj(o.payload) ? o.payload : {};
      if (tokens < 0 && o.type === 'event_msg' && p.type === 'token_count' && isObj(p.info) && isObj(p.info.last_token_usage)) {
        const n = p.info.last_token_usage.input_tokens;
        if (typeof n === 'number' && Number.isFinite(n)) tokens = n;
      }
      if (model === '' && o.type === 'turn_context' && typeof p.model === 'string') model = p.model;
    }
    if (tokens >= 0 && model !== '') break;
  }
  return { tokens: Math.max(0, tokens), model };
}

const CALL = new Set(['function_call', 'custom_tool_call', 'local_shell_call']);
const CALL_OUT = new Set(['function_call_output', 'custom_tool_call_output', 'local_shell_call_output']);
const asText = (v: unknown): string => (typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v).replace(/\\n/g, '\n'));
/**
 * A command's output as plain text. Codex logs it in more than one shape, seen in real logs of
 * codex-cli 0.177.3: a string; or a list of `{type: "input_text", text}` parts, where one part's
 * text is itself JSON (`{"chunk_id", "exit_code", "output": "<the text>"}`). Each layer is opened,
 * so the text has its real line ends.
 */
function outText(v: unknown, depth = 0): string {
  if (depth > 6) return '';
  if (typeof v === 'string') {
    const s = v.trim();
    if (s.startsWith('{') || s.startsWith('[')) {
      try {
        const j: unknown = JSON.parse(s);
        // a wrapper is opened; any other JSON (gsdt-flow-next --json's own answer) is the text itself
        if (Array.isArray(j) || (isObj(j) && (j.output !== undefined || j.text !== undefined || j.content !== undefined))) return outText(j, depth + 1);
      } catch {
        // not JSON: the text itself
      }
    }
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => outText(x, depth + 1)).join('\n');
  if (isObj(v)) {
    if (v.output !== undefined) return outText(v.output, depth + 1);
    if (v.text !== undefined) return outText(v.text, depth + 1);
    if (v.content !== undefined) return outText(v.content, depth + 1);
    return '';
  }
  return '';
}
/** The handoff marker on a line of its own (text), or the JSON keys. */
const FRESH_LINE = /(?:^|\n)fresh=([A-Za-z0-9._-]+)(?:[ \t]+model=([A-Za-z0-9._:/-]+))?(?:[ \t]+ui=(yes|no))?[ \t]*(?:\r?\n|$)/;
const FRESH_JSON = /"fresh":"([A-Za-z0-9._-]+)"(?:,"fresh_model":"([^"\\]*)")?(?:,"fresh_ui":"(yes|no)")?/;
type FreshMarker = { step: string; model: string; ui?: string };

/** an output that is `gsdt-flow-next --reviewer`'s answer: its reviewer=, state= and why= lines, and no step= or fresh= */
function reviewerDiag(t: string): boolean {
  const has = (k: string): boolean => new RegExp(`^\\s*${k}=`, 'm').test(t);
  return has('reviewer') && has('state') && has('why') && !has('step') && !has('fresh') && !/"(?:step|fresh)"\s*:/.test(t);
}

/**
 * The last gsdt-flow-next output in a Codex log, read from its end: the `fresh=` it holds, and
 * whether the user typed anything after it. null = no gsdt-flow-next output in the window, or its
 * last one holds no `fresh=`. Text is matched, never printed. The reviewer diagnostic's answer
 * (`reviewerDiag`, by its shape, whatever the call's words) is no flow-next output here.
 */
export function lastFresh(file: string): (FreshMarker & { typedAfter: boolean }) | null {
  const lines = codexLogTail(file, 4 << 20);
  const calls = new Map<string, boolean>();
  let last = -1;
  let text = '';
  lines.forEach((o, i) => {
    if (o.type !== 'response_item' || !isObj(o.payload)) return;
    const p = o.payload;
    const id = typeof p.call_id === 'string' ? p.call_id : '';
    if (id === '') return;
    if (CALL.has(String(p.type))) {
      const input = asText(p.arguments) + asText(p.input) + asText(p.action);
      if (/\bgsdt-flow-next\b/.test(input)) calls.set(id, /\s--auto(?=[\s"'\\]|$)/.test(input));
    } else if (CALL_OUT.has(String(p.type)) && calls.has(id)) {
      const t = outText(p.output);
      // the reviewer diagnostic (`--reviewer`), known by its answer: no next-step answer, it never hides the fresh= before it
      if (reviewerDiag(t)) return;
      last = i;
      text = calls.get(id) ? t : '';
    }
  });
  if (last < 0) return null;
  const m = FRESH_LINE.exec(text) ?? FRESH_JSON.exec(text);
  if (m === null) return null;
  return { step: m[1] as string, model: m[2] ?? '', ...(m[3] ? { ui: m[3] } : {}), typedAfter: lines.slice(last + 1).some(codexTyped) };
}

// ── gsdt-flow-next's question ────────────────────────────────────────────────────────────────

/**
 * For gsdt-flow-next: does `step` start in a fresh session? null (= print as always) unless the
 * caller is a Codex session, a launch record for this worktree names a live launcher, and the note
 * of THIS session (`CODEX_THREAD_ID`: the watched main session; a helper has another id) exists.
 * Reads only; any failure is null.
 */
export function freshFor(worktree: string, step: string, env: NodeJS.ProcessEnv = process.env): { fresh: boolean; model: string } | null {
  try {
    if (sessionProvider(env) !== 'codex') return null;
    const tid = env.CODEX_THREAD_ID ?? '';
    if (tid === '') return null;
    const rec = readRecord(worktree, env);
    if (rec === null || pidAlive(rec.pid) !== true) return null;
    const note = noteById(tid, env);
    if (note === null || note.provider !== 'codex' || note.transcript === '') return null;
    const ctx = codexContext(note.transcript);
    return freshNeed({ step, startStep: rec.startStep, tokens: ctx.tokens, min: rec.min, off: rec.off, execModel: rec.execModel, model: ctx.model !== '' ? ctx.model : rec.model });
  } catch {
    return null;
  }
}

/** the `stop=` text of a step that starts in a fresh session */
export const freshStop = (step: string): string =>
  `this step starts in a fresh session: end your turn now with one short line ("starting a fresh session for ${step}") and do nothing else — do not run run=; gsdt-start reopens Codex on this step`;

// ── the launcher's question ──────────────────────────────────────────────────────────────────

/** the Codex notes of a worktree written since `since` (ms) */
export function worktreeNotes(worktree: string, since: number, env: NodeJS.ProcessEnv = process.env): SessionNote[] {
  const want = samePath(worktree);
  return allNotes(env).filter((n) => n.provider === 'codex' && n.updated >= since && n.cwd !== '' && samePath(n.cwd) === want);
}

/**
 * For the launcher, every poll: the session to restart, or null. Only for a stopped turn
 * (the turn ended; never `working` or `asking`), and the last gsdt-flow-next output in its log holds
 * `fresh=` with nothing typed after it. `id` = the session's note.
 */
export function freshRestart(note: SessionNote): ({ id: string } & FreshMarker) | null {
  if ((note.state !== 'idle' && note.state !== 'waiting') || note.transcript === '') return null;
  const f = lastFresh(note.transcript);
  if (f === null || f.typedAfter) return null;
  const { typedAfter: _, ...marker } = f;
  return { id: note.id, ...marker };
}
