// gsdt-phase-report engine (docs/plan-phase-speed.md §5): where one phase's time went, read from
// Claude Code transcripts and Codex session logs. Read-only; writes nothing, calls nothing.
//
// It reports only what the records show, with what is missing listed apart. It never guesses:
// a session it cannot tie to the phase's folder is counted as missing; a test among other shell
// commands is a compound call with no outcome; a poll is a call that reads a test still running;
// an owner wait is named only for a question asked with a question tool. There is no model time,
// no run-size class and no pass mark.
//
// Record text is untrusted: commands, paths, prompts, descriptions and results are matched and
// counted, never printed. The output holds fixed labels, allow-listed role names, ids the report
// makes itself (S1, S1.H2), checked numbers and times.
//
// What the records can pair (checked against the key names of real logs, never their text):
//  - Claude Code: a tool_use (id, input) and its tool_result (tool_use_id, is_error) with the
//    record's timestamp; a Bash call's command; toolUseResult.interrupted / timedOutAfterMs,
//    .backgroundTaskId + .backgroundOutputPath for a background run, and a later
//    <task-notification> with <task-id>, <tool-use-id> and <status>; a typed prompt (origin human);
//    helpers in <session>/subagents/agent-<id>.jsonl, linked by meta toolUseId or the result's
//    agentId. No exit code is recorded: is_error is the only failure sign. A background call
//    often has no tool_result at all: it ends with a queued notification (an attachment of type
//    queued_command, or a queue-operation enqueue, holding the same tags). Only user, assistant
//    and system records carry the session's times; metadata kinds have none by design, and a
//    helper log starts with context records copied at its dispatch, which are skipped.
//  - Codex: response_item custom_tool_call / function_call / local_shell_call with call_id and
//    their *_output by call_id; the shell command only as a literal `cmd:` of an
//    exec_command({…}) call inside an `exec` cell (JavaScript), or in exec_command / shell
//    arguments (a shell argv is one command). An exec cell's output starts with its own header
//    (Script completed / Wall time / Output:); exec_command's own result object (output,
//    wall_time_seconds, exit_code or session_id) is the only status read, never the command's
//    text. write_stdin(session_id) and wait(cell_id) polls; helpers by parent_thread_id. A typed
//    prompt is a user message; a background completion only shows through a poll.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { codexMeta, codexTyped, isHuman, projdir, tsEpoch, type CodexMeta } from './batch-report.ts';
import { sessionLogs } from './codex-wait.ts';
import { normalizePath, relUnder } from './spawn.ts';

type Obj = Record<string, unknown>;
type Agent = 'claude' | 'codex';
const isDict = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** a gap between two records counts when it is longer than this */
export const GAP_SECONDS = 60;

/** role names that may be printed; anything else is "other" */
const ROLES = new Set([
  'session', 'helper', 'general-purpose', 'Explore', 'Plan', 'worker', 'explorer', 'default',
  'gsd-executor', 'gsd-planner', 'gsd-verifier', 'gsd-plan-checker', 'gsd-phase-researcher',
  'gsd-code-reviewer', 'gsd-code-fixer', 'gsd-ui-researcher', 'gsd-ui-checker', 'gsd-ui-auditor',
  'gsd-nyquist-auditor', 'gsd-pattern-mapper', 'gsd-integration-checker', 'gsd-debugger',
  'gsd-security-auditor', 'gsd-assumptions-analyzer', 'gsd-advisor-researcher', 'gsd-doc-writer',
]);
const role = (v: unknown, dflt: string): string => (isStr(v) && v !== '' ? (ROLES.has(v) ? v : 'other') : dflt);

// ── test commands ───────────────────────────────────────────────────────────

/** one simple command of a command line: its unquoted words and the operator that ends it */
export type Seg = { words: string[]; op: '' | '&&' | '||' | ';' | '|' | '&' };

/** a command line split into simple commands, keeping each one's closing operator */
export function splitShell(s: string): Seg[] {
  const out: Seg[] = [];
  let words: string[] = [];
  let word = '';
  let inWord = false;
  let q = '';
  let depth = 0;
  const endWord = (): void => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endSeg = (op: Seg['op']): void => {
    endWord();
    if (words.length) out.push({ words, op });
    else if (out.length && op !== '') (out[out.length - 1] as Seg).op = op;
    words = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (q === "'") {
      if (c === "'") q = '';
      else word += c;
      continue;
    }
    if (q === '"') {
      if (c === '\\' && i + 1 < s.length) word += s[++i];
      else if (c === '"') q = '';
      else word += c;
      continue;
    }
    if (depth > 0) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      word += c;
      continue;
    }
    if (c === '\\' && i + 1 < s.length) {
      word += s[++i];
      inWord = true;
    } else if (c === "'" || c === '"') {
      q = c;
      inWord = true;
    } else if (c === '$' && s[i + 1] === '(') {
      depth = 1;
      word += '$(';
      i++;
      inWord = true;
    } else if (c === ' ' || c === '\t') endWord();
    else if (c === ';' || c === '\n' || c === '\r') endSeg(';');
    else if (c === '&' && s[i + 1] === '&') {
      endSeg('&&');
      i++;
    } else if (c === '|' && s[i + 1] === '|') {
      endSeg('||');
      i++;
    } else if (c === '|') endSeg('|');
    else if (c === '&' && (s[i + 1] === '>' || s[i - 1] === '>' || s[i - 1] === '<')) {
      word += c; // a redirection: 2>&1, &>file
      inWord = true;
    } else if (c === '&') endSeg('&');
    else {
      word += c;
      inWord = true;
    }
  }
  endSeg('');
  return out;
}

/** a test runner, matched on the command actually run (its program's base name first) */
const RUNNERS: RegExp[] = [
  /^node(\s+\S+)*\s+--test(\s|=|$)/,
  /^(vitest|jest|mocha|ava|pytest|py\.test|rspec|phpunit|ctest)(\s|$)/,
  /^playwright\s+test(\s|$)/,
  /^cypress\s+run(\s|$)/,
  /^python[0-9.]*(\s+-\S+)*\s+-m\s+(pytest|unittest)(\s|$)/,
  /^(go|cargo|flutter|dart|dotnet|deno|bun|swift|mix)\s+test(\s|$)/,
  /^cargo\s+nextest\s+run(\s|$)/,
  /^(mvn|mvnw|gradle|gradlew)(\s+\S+)*\s+test(\s|$)/,
  /^make\s+(test|check)(\s|$)/,
  /^bundle\s+exec\s+(rspec|rake\s+test)(\s|$)/,
  /^rake\s+test(\s|$)/,
];
/** a package script that is a test script: test, test:<x>, test-<x>, test.<x>, test_<x> */
const TEST_SCRIPT = /^test([:._-].*)?$/;
const PMS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const PM_RUNNERS = new Set(['npx', 'pnpx', 'bunx']);
/** package-manager options that take a value */
const PM_VALUE = new Set(['--filter', '-F', '--dir', '-C', '--prefix', '-w', '--workspace', '--cwd', '-p', '--package', '--config', '--loglevel']);
/** programs that only show text: a test command in their arguments is printed or searched, not run */
const SHOWS = new Set(['echo', 'printf', 'cat', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'sed', 'awk', 'tail', 'head', 'less', 'more', 'jq', 'wc', 'ls', 'git', 'gh', 'sort', 'uniq', 'tee', 'cut', 'tr', 'diff', 'find', 'stat', 'file', 'which', 'type', 'man', 'true', 'false', 'test', '[', 'sleep']);
/** programs that read a file: such a command with a job's log as an argument reads that job */
const READERS = new Set(['cat', 'tail', 'head', 'grep', 'egrep', 'fgrep', 'rg', 'wc', 'less', 'more', 'sed', 'awk']);
/** programs that only pass a command's output on, cut or searched: a test piped only to these ran */
const FILTERS = new Set(['tail', 'head', 'grep', 'egrep', 'rg', 'tee', 'cat', 'sed', 'awk', 'cut', 'sort', 'uniq', 'wc', 'tr', 'less']);
const WRAPS = new Set(['env', 'time', 'nice', 'nohup', 'command', 'exec', 'caffeinate', 'xvfb-run']);
const SHELLS = new Set(['bash', 'sh', 'zsh']);

/** the words of a simple command without env assignments and wrappers (env, timeout, uv run, …) */
function unwrap(words: string[]): string[] {
  let w = [...words];
  for (;;) {
    while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0] as string)) w.shift();
    const b = path.basename(w[0] ?? '');
    if (WRAPS.has(b)) {
      w.shift();
      while (w.length && (w[0] as string).startsWith('-')) w.shift();
      continue;
    }
    if (b === 'timeout') {
      w.shift();
      while (w.length && (w[0] as string).startsWith('-')) w.shift();
      w.shift();
      continue;
    }
    if (['uv', 'poetry', 'pipenv'].includes(b) && w[1] === 'run') {
      w = w.slice(2);
      while (w.length && (w[0] as string).startsWith('-')) w.shift();
      continue;
    }
    return w;
  }
}

/** 0 = no test; 1 = a test command; 2 = a shell (bash -c) whose script holds a test among other work */
function testWords(words: string[], extra: RegExp | null, depth = 0): 0 | 1 | 2 {
  if (depth > 4) return 0;
  const w = unwrap(words);
  if (!w.length) return 0;
  const b = path.basename(w[0] as string);
  if (SHELLS.has(b)) {
    const k = w.findIndex((x, i) => i > 0 && /^-[a-z]*c$/.test(x));
    if (k > 0 && w[k + 1] !== undefined) {
      const c = classifyLine(w[k + 1] as string, extra, depth + 1);
      return c.tests === 0 ? 0 : c.simple ? 1 : 2;
    }
    return 0;
  }
  if (SHOWS.has(b)) return 0;
  const s = [b, ...w.slice(1)].join(' ');
  if (extra !== null && extra.test(s)) return 1;
  if (RUNNERS.some((r) => r.test(s))) return 1;
  if (!PMS.has(b) && !PM_RUNNERS.has(b)) return 0;
  // a package manager: find the script or the program it runs
  let i = 1;
  const skipOpts = (): void => {
    while (i < w.length && (w[i] as string).startsWith('-') && w[i] !== '--') {
      const o = w[i] as string;
      i++;
      if (!o.includes('=') && PM_VALUE.has(o)) i++;
    }
  };
  const inner = (): 0 | 1 | 2 => {
    skipOpts();
    if (w[i] === '--') i++;
    return testWords(w.slice(i), extra, depth + 1);
  };
  skipOpts();
  if (PM_RUNNERS.has(b)) return inner();
  if (b === 'yarn' && w[i] === 'workspace') {
    i += 2;
    skipOpts();
  }
  const sub = w[i];
  if (sub === undefined) return 0;
  if (['exec', 'dlx', 'x'].includes(sub)) {
    i++;
    return inner();
  }
  if (sub === 'run' || sub === 'run-script') {
    i++;
    skipOpts();
    return TEST_SCRIPT.test(w[i] ?? '') ? 1 : 0;
  }
  if (sub === 't' || TEST_SCRIPT.test(sub)) return 1;
  // yarn, pnpm and bun run a script or a program by its bare name
  if (b !== 'npm') return testWords(w.slice(i), extra, depth + 1);
  return 0;
}

/** what one shell command (a line, or an argv) is */
export type CmdKind = {
  /** test commands in it */
  tests: number;
  /** a test command is the only real command: nothing before it but `cd <dir> &&`, nothing after */
  simple: boolean;
  /** one test command whose output goes only through output filters (`… | tail -n 40`): it ran,
   * its status is hidden by the pipe */
  filtered: boolean;
  sleepOnly: boolean;
  /** the test is sent to the background inside the shell (`… &`) */
  inShellBg: boolean;
};

export function classifyLine(line: string, extra: RegExp | null, depth = 0): CmdKind {
  return classifySegs(splitShell(line), extra, depth);
}
function classifySegs(segs: Seg[], extra: RegExp | null, depth: number): CmdKind {
  let tests = 0;
  let compound = false;
  let inShellBg = false;
  for (const s of segs) {
    const k = testWords(s.words, extra, depth);
    if (k > 0) tests++;
    if (k === 2) compound = true;
    if (k > 0 && s.op === '&') inShellBg = true;
  }
  // simple: [cd <dir> &&]* <test> — the test closes the line, and nothing else runs
  const lead = segs.slice(0, -1);
  const last = segs[segs.length - 1];
  const simple =
    !compound &&
    tests === 1 &&
    last !== undefined &&
    last.op === '' &&
    testWords(last.words, extra, depth) === 1 &&
    lead.every((s) => s.op === '&&' && s.words[0] === 'cd' && s.words.length <= 2);
  // filtered: [cd <dir> &&]* <test> | <filter> [| <filter>]… — nothing else runs, nothing after
  let filtered = false;
  if (!compound && tests === 1 && !inShellBg) {
    let i = 0;
    while (i < segs.length && (segs[i] as Seg).op === '&&' && (segs[i] as Seg).words[0] === 'cd' && (segs[i] as Seg).words.length <= 2) i++;
    const t = segs[i];
    const rest = segs.slice(i + 1);
    filtered =
      t !== undefined &&
      t.op === '|' &&
      testWords(t.words, extra, depth) === 1 &&
      rest.length > 0 &&
      rest.every((s, k) => FILTERS.has(path.basename(s.words[0] ?? '')) && (k === rest.length - 1 ? s.op === '' : s.op === '|'));
  }
  const sleepOnly = segs.length > 0 && segs.every((s) => unwrap(s.words)[0] === 'sleep');
  return { tests, simple, filtered, sleepOnly, inShellBg };
}
/** an argv is one command: element 0 is the program; `bash -c <script>` is read as a line */
export function classifyArgv(argv: string[], extra: RegExp | null): CmdKind {
  if (SHELLS.has(path.basename(argv[0] ?? '')) && /^-[a-z]*c$/.test(argv[1] ?? '') && argv[2] !== undefined) return classifyLine(argv[2], extra);
  const k = argv.length ? testWords(argv, extra) : 0;
  return { tests: k > 0 ? 1 : 0, simple: k === 1, filtered: false, sleepOnly: unwrap(argv)[0] === 'sleep', inShellBg: false };
}
/** the command reads the file `p` (a reader program, also inside until/while/if, with p as an argument) */
export function readsFile(line: string, p: string): boolean {
  if (p.length < 4) return false;
  for (const s of splitShell(line)) {
    let w = [...s.words];
    while (w.length && ['until', 'while', 'do', 'then', 'if', '!', 'else'].includes(w[0] as string)) w.shift();
    w = unwrap(w);
    if (READERS.has(path.basename(w[0] ?? '')) && w.slice(1).includes(p)) return true;
  }
  return false;
}

// ── records → threads ───────────────────────────────────────────────────────

/** a shell command as recorded: a command line, or an argv (one command) */
type Cmd = { line: string } | { argv: string[] };
type Call = {
  id: string | null;
  t: number | null;
  tool: string;
  cmds: Cmd[] | null; // shell commands; null = not a shell call
  unreadable: number;
  background: boolean;
  question: boolean;
  edit: boolean;
  spawn: boolean;
  input: Obj;
  polls: string[]; // codex job keys it polls
};
type Res = {
  id: string;
  t: number | null;
  /** Claude: the error flag (no exit code is recorded); Codex: the exit code of the tool's own envelope */
  status: Status;
  /** a poll's result shows its job ended (Codex: an envelope with an exit code, or a finished cell) */
  ends: boolean;
  cut: boolean;
  job: string | null; // the job this result starts (still running), from the tool's own envelope
  /** every running job the envelopes name (a call that ran several commands) */
  jobs: string[];
  /** several envelopes for one command: tied to none */
  ambiguous: boolean;
  outPath: string;
  agentId: string;
};
type Status = 'no_error_flag' | 'error_flag' | 'interrupted' | 'exit_0' | 'exit_other' | 'status_hidden_by_pipe' | 'not_shown';
type Rec = { t: number | null; kind: 'typed' | 'call' | 'result' | 'note' | 'other'; call?: Call; res?: Res; note?: { taskId: string; toolUseId: string; status: string } };
export type Thread = {
  agent: Agent;
  kind: 'session' | 'helper';
  role: string;
  plan: string | null;
  parent: Thread | null;
  children: Thread[];
  recs: Rec[];
  bad: number; // records with no usable time
  malformed: number;
  start: number | null;
  end: number | null;
  rid: string;
};

function parseLines(raw: string): { objs: Obj[]; malformed: number } {
  const objs: Obj[] = [];
  let malformed = 0;
  for (const line of raw.split(/\r\n|\r|\n/)) {
    if (line.trim() === '') continue;
    let o: unknown;
    try {
      o = JSON.parse(line);
    } catch {
      malformed++;
      continue;
    }
    if (isDict(o)) objs.push(o);
    else malformed++;
  }
  return { objs, malformed };
}
function readText(f: string): string | null {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return null;
  }
}
const timeOf = (o: Obj): number | null => {
  const t = tsEpoch(o);
  return t !== null && Number.isFinite(t) ? t : null;
};

function newThread(agent: Agent, kind: 'session' | 'helper', r: string, parent: Thread | null): Thread {
  return { agent, kind, role: r, plan: null, parent, children: [], recs: [], bad: 0, malformed: 0, start: null, end: null, rid: '' };
}
function finish(th: Thread): void {
  for (const r of th.recs) {
    if (r.t === null) {
      th.bad++;
      continue;
    }
    if (th.start === null || r.t < th.start) th.start = r.t;
    if (th.end === null || r.t > th.end) th.end = r.t;
  }
}

/** the plan a helper worked on, when its words name exactly one */
export function planOf(descs: string[], prompts: string[], phase: string | null): string | null {
  const ids = new Set<string>();
  const add = (ph: string, pl: string): void => {
    const [i, f] = ph.split('.') as [string, string | undefined];
    const pn = parseInt(i, 10);
    if (phase !== null && (pn !== parseInt(phase.split('.')[0] as string, 10) || (f ?? '') !== (phase.split('.')[1] ?? ''))) return;
    ids.add(`${String(pn).padStart(2, '0')}${f !== undefined ? `.${f}` : ''}-${String(parseInt(pl, 10)).padStart(2, '0')}`);
  };
  for (const d of descs) for (const m of d.matchAll(/(?<![\w.-])(\d{1,3}(?:\.\d{1,2})?)-(\d{1,3})(?![\w-])/g)) add(m[1] as string, m[2] as string);
  for (const p of [...descs, ...prompts]) for (const m of p.matchAll(/(?<![\w.-])(\d{1,3}(?:\.\d{1,2})?)-(\d{1,3})-PLAN\.md/g)) add(m[1] as string, m[2] as string);
  return ids.size === 1 ? ([...ids][0] as string) : null;
}

const pathMatch = (targets: string[], p: string): boolean => {
  if (p === '') return false;
  const c = normalizePath(p).replace(/\/+$/, '');
  return targets.some((t) => t === c || relUnder(t, c) !== c);
};

// ── Claude Code ─────────────────────────────────────────────────────────────

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const NOTE_RE = /^\s*<task-notification>/;
const tag = (s: string, name: string): string => {
  const m = new RegExp(`<${name}>([^<]{0,200})</${name}>`).exec(s);
  return m ? (m[1] as string).trim() : '';
};

function claudeRecs(objs: Obj[], seen: Set<string>, owner: (o: Obj) => boolean, helperFile: boolean): Rec[] {
  const recs: Rec[] = [];
  const seenCall = new Set<string>();
  let ownSeen = false;
  for (const o of objs) {
    if (isStr(o.uuid)) {
      if (!owner(o) || seen.has(o.uuid)) continue;
      seen.add(o.uuid);
    }
    if (!helperFile && o.isSidechain === true) continue;
    // Only conversation records carry the session's own times. Metadata kinds have no time by
    // design, and a helper log starts with context records copied at its dispatch: neither counts.
    const conv = o.type === 'user' || o.type === 'assistant' || o.type === 'system';
    const att = isDict(o.attachment) ? o.attachment : {};
    let noteText: string | null = null;
    if (o.type === 'attachment' && att.type === 'queued_command' && isStr(att.prompt) && NOTE_RE.test(att.prompt)) noteText = att.prompt;
    else if (o.type === 'queue-operation' && o.operation === 'enqueue' && isStr(o.content) && NOTE_RE.test(o.content)) noteText = o.content;
    if (!conv && noteText === null) continue;
    if (helperFile && !ownSeen && !conv) continue;
    if (conv) ownSeen = true;
    const t = timeOf(o);
    if (noteText !== null) {
      if (t !== null) recs.push({ t, kind: 'note', note: { taskId: tag(noteText, 'task-id'), toolUseId: tag(noteText, 'tool-use-id'), status: tag(noteText, 'status') } });
      continue;
    }
    const m = isDict(o.message) ? o.message : {};
    const content = Array.isArray(m.content) ? m.content.filter(isDict) : [];
    if (o.type === 'assistant') {
      const uses = content.filter((b) => b.type === 'tool_use');
      if (!uses.length) {
        recs.push({ t, kind: 'other' });
        continue;
      }
      for (const b of uses) {
        const id = isStr(b.id) && b.id !== '' ? b.id : null;
        if (id !== null) {
          if (seenCall.has(id)) continue; // a streamed message repeats its calls
          seenCall.add(id);
        }
        const name = isStr(b.name) ? b.name : '';
        const input = isDict(b.input) ? b.input : {};
        const call: Call = { id, t, tool: name, cmds: null, unreadable: 0, background: false, question: name === 'AskUserQuestion', edit: EDIT_TOOLS.has(name), spawn: name === 'Agent' || name === 'Task', input, polls: [] };
        if (name === 'Bash') {
          if (isStr(input.command)) call.cmds = [{ line: input.command }];
          else {
            call.cmds = [];
            call.unreadable = 1;
          }
          call.background = input.run_in_background === true || input.run_in_background === 'true';
        }
        recs.push({ t, kind: 'call', call });
      }
      continue;
    }
    if (o.type !== 'user') {
      recs.push({ t, kind: 'other' });
      continue;
    }
    const text = isStr(m.content) ? m.content : '';
    if (NOTE_RE.test(text)) {
      recs.push({ t, kind: 'note', note: { taskId: tag(text, 'task-id'), toolUseId: tag(text, 'tool-use-id'), status: tag(text, 'status') } });
      continue;
    }
    const results = content.filter((b) => b.type === 'tool_result' && isStr(b.tool_use_id));
    if (results.length) {
      const tur = results.length === 1 && isDict(o.toolUseResult) ? o.toolUseResult : {};
      for (const b of results) {
        const interrupted = tur.interrupted === true || typeof tur.timedOutAfterMs === 'number';
        const res: Res = {
          id: b.tool_use_id as string,
          t,
          status: interrupted ? 'interrupted' : b.is_error === true ? 'error_flag' : 'no_error_flag',
          ends: false,
          cut: isStr(tur.persistedOutputPath) || tur.truncated === true,
          job: isStr(tur.backgroundTaskId) && tur.backgroundTaskId !== '' ? `task:${tur.backgroundTaskId}` : null,
          jobs: isStr(tur.backgroundTaskId) && tur.backgroundTaskId !== '' ? [`task:${tur.backgroundTaskId}`] : [],
          ambiguous: false,
          outPath: isStr(tur.backgroundOutputPath) ? tur.backgroundOutputPath : isStr(tur.outputFile) ? tur.outputFile : '',
          agentId: isStr(tur.agentId) ? tur.agentId : '',
        };
        recs.push({ t, kind: 'result', res });
      }
      continue;
    }
    recs.push({ t, kind: !helperFile && isHuman(o) ? 'typed' : 'other' });
  }
  return recs;
}

const MISSING_KEYS = [
  'sessions_not_tied', 'helpers_not_found', 'helper_logs_unlinked', 'calls_no_result', 'calls_no_id', 'calls_no_time',
  'bad_times', 'reversed_times', 'malformed_lines', 'results_unlinked', 'commands_unreadable', 'logs_conflicting',
] as const;
type Missing = Record<(typeof MISSING_KEYS)[number], number>;

function loadClaude(home: string, dir: string, targets: string[], phase: string | null, miss: Missing): Thread[] {
  const pdir = projdir(home, [dir]);
  let names: string[] = [];
  try {
    names = readdirSync(pdir).filter((n) => n.endsWith('.jsonl') && !n.startsWith('.')).sort();
  } catch {
    return [];
  }
  type F = { sid: string; objs: Obj[]; malformed: number };
  const tied: F[] = [];
  for (const n of names) {
    const f = path.join(pdir, n);
    try {
      if (statSync(f).isDirectory()) continue;
    } catch {
      continue;
    }
    const raw = readText(f);
    if (raw === null) continue;
    const { objs, malformed } = parseLines(raw);
    const first = objs.find((o) => isStr(o.cwd) && o.cwd !== '');
    if (!first) {
      miss.sessions_not_tied++;
      continue;
    }
    if (!pathMatch(targets, first.cwd as string)) continue; // another folder (a sibling with a like name)
    tied.push({ sid: n.slice(0, -'.jsonl'.length), objs, malformed });
  }
  // a record copied into a handed-over session belongs to the session it names, else the first file
  const homeOf = new Map<string, string>();
  const named = new Set<string>(); // uuids already placed in the session they name
  for (const f of tied) {
    for (const o of f.objs) {
      if (!isStr(o.uuid) || named.has(o.uuid)) continue;
      if (o.sessionId === f.sid) {
        homeOf.set(o.uuid, f.sid);
        named.add(o.uuid);
      } else if (!homeOf.has(o.uuid)) homeOf.set(o.uuid, f.sid);
    }
  }
  const seen = new Set<string>();
  const out: Thread[] = [];
  for (const f of tied) {
    const th = newThread('claude', 'session', 'session', null);
    th.recs = claudeRecs(f.objs, seen, (o) => homeOf.get(o.uuid as string) === f.sid, false);
    th.malformed = f.malformed;
    finish(th);
    // helpers
    const sub = path.join(pdir, f.sid, 'subagents');
    const metaOf = new Map<string, Obj>();
    const byTool = new Map<string, string>();
    let files: string[] = [];
    try {
      files = readdirSync(sub);
    } catch {
      /* none */
    }
    for (const n of files.filter((x) => x.startsWith('agent-') && x.endsWith('.meta.json'))) {
      const aid = n.slice('agent-'.length, -'.meta.json'.length);
      const raw = readText(path.join(sub, n));
      let meta: unknown;
      try {
        meta = raw === null ? null : JSON.parse(raw);
      } catch {
        meta = null;
      }
      if (!isDict(meta)) continue;
      metaOf.set(aid, meta);
      if (isStr(meta.toolUseId)) byTool.set(meta.toolUseId, aid);
    }
    const logs = new Set(files.filter((x) => x.startsWith('agent-') && x.endsWith('.jsonl')).map((x) => x.slice('agent-'.length, -'.jsonl'.length)));
    const used = new Set<string>();
    const queue: Thread[] = [th];
    while (queue.length) {
      const p = queue.shift() as Thread;
      const resAgent = new Map<string, string>();
      for (const r of p.recs) if (r.res && r.res.agentId !== '') resAgent.set(r.res.id, r.res.agentId);
      for (const r of p.recs) {
        const c = r.call;
        if (!c || !c.spawn || c.id === null) continue;
        const aid = byTool.get(c.id) || resAgent.get(c.id) || '';
        if (aid === '' || !/^[A-Za-z0-9_-]+$/.test(aid) || !logs.has(aid)) {
          miss.helpers_not_found++;
          continue;
        }
        if (used.has(aid)) continue;
        used.add(aid);
        const meta = metaOf.get(aid) ?? {};
        const h = newThread('claude', 'helper', role(isStr(meta.agentType) && meta.agentType !== '' ? meta.agentType : c.input.subagent_type, 'general-purpose'), p);
        const raw = readText(path.join(sub, `agent-${aid}.jsonl`)) ?? '';
        const { objs, malformed } = parseLines(raw);
        h.recs = claudeRecs(objs, seen, () => true, true);
        h.malformed = malformed;
        const descs = [meta.description, c.input.description].filter(isStr);
        h.plan = planOf(descs, [c.input.prompt].filter(isStr), phase);
        finish(h);
        p.children.push(h);
        queue.push(h);
      }
    }
    for (const aid of logs) if (!used.has(aid)) miss.helper_logs_unlinked++;
    out.push(th);
  }
  return out;
}

// ── Codex ───────────────────────────────────────────────────────────────────

/** a JS string literal in a cell: [start, end) and its value (null: a template with ${…}) */
type Lit = { end: number; value: string | null };

/** the cell's code with comments and string contents blanked (same length), and its string literals */
function jsScan(src: string): { mask: string; lits: Map<number, Lit> } {
  const mask = src.split('');
  const lits = new Map<number, Lit>();
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b && k < mask.length; k++) if (mask[k] !== '\n') mask[k] = ' ';
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;
    if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i);
      const end = e < 0 ? src.length : e;
      blank(i, end);
      i = end;
    } else if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      const end = e < 0 ? src.length : e + 2;
      blank(i, end);
      i = end;
    } else if (c === '"' || c === "'" || c === '`') {
      let v: string | null = '';
      let k = i + 1;
      for (; k < src.length; k++) {
        const d = src[k] as string;
        if (d === '\\') {
          const n = src[++k];
          if (v !== null) v += n === 'n' ? '\n' : n === 't' ? '\t' : (n ?? '');
          continue;
        }
        if (d === c) break;
        if (c === '`' && d === '$' && src[k + 1] === '{') v = null;
        if (v !== null) v += d;
      }
      const end = Math.min(k + 1, src.length);
      lits.set(i, { end, value: k < src.length ? v : null });
      blank(i + 1, end - 1);
      i = end;
    } else i++;
  }
  return { mask: mask.join(''), lits };
}

/** the index of the bracket closing the one at `open` in the mask, or -1 */
function closing(mask: string, open: number): number {
  let depth = 0;
  for (let k = open; k < mask.length; k++) {
    const c = mask[k];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) return k;
    }
  }
  return -1;
}

/** the top-level `key: value` entries of an object literal spanning [a, b] (the braces), or null */
function objEntries(src: string, mask: string, lits: Map<number, Lit>, a: number, b: number): Map<string, { lit: Lit | null; raw: string }> | null {
  if (mask[a] !== '{' || mask[b] !== '}') return null;
  const out = new Map<string, { lit: Lit | null; raw: string }>();
  const parts: Array<[number, number]> = [];
  let depth = 0;
  let from = a + 1;
  for (let k = a + 1; k < b; k++) {
    const c = mask[k];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      parts.push([from, k]);
      from = k + 1;
    }
  }
  parts.push([from, b]);
  for (let [x, y] of parts) {
    while (x < y && /\s/.test(mask[x] as string)) x++;
    while (y > x && /\s/.test(mask[y - 1] as string)) y--;
    if (x === y) continue;
    let key: string;
    let k: number;
    const kl = lits.get(x);
    if (kl) {
      if (kl.value === null) return null;
      key = kl.value;
      k = kl.end;
    } else {
      const m = /^[A-Za-z_$][\w$]*/.exec(mask.slice(x, y));
      if (!m) return null;
      key = m[0];
      k = x + m[0].length;
    }
    while (k < y && /\s/.test(mask[k] as string)) k++;
    if (mask[k] !== ':') {
      out.set(key, { lit: null, raw: '' }); // a shorthand or a spread: not a literal value
      continue;
    }
    k++;
    while (k < y && /\s/.test(mask[k] as string)) k++;
    const vl = lits.get(k);
    out.set(key, { lit: vl && vl.end === y ? vl : null, raw: src.slice(k, y) });
  }
  return out;
}

/**
 * The shell commands an exec cell runs and the jobs it polls. Only the literal call shapes
 * `exec_command({cmd: "<literal>", …})` and `write_stdin({session_id: <number>, …})` are read, in
 * the cell's code (never in its comments or strings), each argument within its own parentheses.
 * Any other exec_command call is unreadable.
 */
export function execCommands(input: string): { cmds: string[]; unreadable: number; polls: string[] } {
  const { mask, lits } = jsScan(input);
  const cmds: string[] = [];
  const polls: string[] = [];
  let unreadable = 0;
  for (const m of mask.matchAll(/(?<![\w$])(exec_command|write_stdin)\s*\(/g)) {
    const open = (m.index as number) + m[0].length - 1;
    const close = closing(mask, open);
    let a = open + 1;
    let b = close - 1;
    while (a <= b && /\s/.test(mask[a] as string)) a++;
    while (b >= a && /\s/.test(mask[b] as string)) b--;
    const obj = close < 0 || mask[a] !== '{' || closing(mask, a) !== b ? null : objEntries(input, mask, lits, a, b);
    if (m[1] === 'exec_command') {
      const v = obj?.get('cmd')?.lit?.value;
      if (isStr(v)) cmds.push(v);
      else unreadable++;
    } else {
      const raw = obj?.get('session_id')?.raw ?? '';
      if (/^\d{1,12}$/.test(raw)) polls.push(`sess:${raw}`);
    }
  }
  return { cmds, unreadable, polls };
}

function outText(p: Obj): string {
  const o = p.output;
  if (isStr(o)) return o;
  if (Array.isArray(o)) return o.filter(isDict).map((x) => (isStr(x.text) ? x.text : '')).join('\n');
  if (isDict(o) && isStr(o.content)) return o.content;
  return '';
}
/** the tool's own header lines, before its fixed `Output:` line, and what follows; null when there is none */
function header(text: string): { head: string[]; body: string[] } | null {
  const lines = text.split(/\r?\n/);
  const k = lines.findIndex((l) => l.trim() === 'Output:');
  return k >= 0 ? { head: lines.slice(0, k), body: lines.slice(k + 1) } : null;
}
type Env = { exit: number | null; sess: string | null };
/**
 * exec_command's and write_stdin's own result object: `output` (the command's text, a string),
 * `wall_time_seconds`, and exactly one of `exit_code` (ended) or `session_id` (still running); no
 * other keys but `chunk_id` and `original_token_count`. Anything else is the command's text.
 */
function envObj(j: unknown): Env | null {
  if (!isDict(j)) return null;
  const allowed = new Set(['output', 'wall_time_seconds', 'exit_code', 'session_id', 'chunk_id', 'original_token_count']);
  if (Object.keys(j).some((k) => !allowed.has(k))) return null;
  if (!isStr(j.output) || typeof j.wall_time_seconds !== 'number') return null;
  const ex = typeof j.exit_code === 'number' && Number.isInteger(j.exit_code) ? j.exit_code : null;
  const se = typeof j.session_id === 'number' && Number.isInteger(j.session_id) ? String(j.session_id) : null;
  if ((ex === null) === (se === null) || ('exit_code' in j && ex === null) || ('session_id' in j && se === null)) return null;
  return { exit: ex, sess: se };
}
const parseJson = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
/** the result envelopes in a tool's output: [] when none can be read */
function envelopes(name: string, text: string): Env[] {
  if (name === 'exec') {
    // a cell's own header (Script completed / Wall time / Output:); the script's lines that are a
    // whole exec_command or write_stdin result object, as the script printed it
    const h = header(text);
    if (!h || !/^Script completed\b/.test(h.head[0] ?? '')) return [];
    return h.body.map((l) => envObj(parseJson(l.trim()))).filter((e): e is Env => e !== null);
  }
  if (name === 'exec_command' || name === 'write_stdin') {
    const h = header(text);
    if (h) {
      let exit: number | null = null;
      let sess: string | null = null;
      for (const l of h.head) {
        const e = /^Process exited with code (-?\d{1,6})\s*$/.exec(l);
        const r = /^Process running with session ID (\d{1,12})\s*$/.exec(l);
        if (e) exit = Number(e[1]);
        if (r) sess = r[1] as string;
      }
      return (exit === null) === (sess === null) ? [] : [{ exit, sess }];
    }
    const e = envObj(parseJson(text.trim()));
    return e ? [e] : [];
  }
  return [];
}
/** status, the jobs it starts and whether a poll's job ended, read only from the tool's envelope */
function codexResult(call: Call | undefined, text: string): { status: Status; job: string | null; jobs: string[]; ends: boolean; ambiguous: boolean } {
  const out = { status: 'not_shown' as Status, job: null as string | null, jobs: [] as string[], ends: false, ambiguous: false };
  if (!call) return out;
  const name = call.tool;
  const st = (code: number): Status => (code === 0 ? 'exit_0' : 'exit_other');
  if (name === 'shell' || name === 'local_shell') {
    const j = parseJson(text);
    const md = isDict(j) && isDict(j.metadata) ? j.metadata : {};
    if (typeof md.exit_code === 'number' && Number.isInteger(md.exit_code)) out.status = st(md.exit_code);
    return out;
  }
  if (name === 'wait') {
    const h = header(text);
    out.ends = h !== null && /^Script (completed|failed)\b/.test(h.head[0] ?? '');
    return out;
  }
  if (name === 'exec') {
    const h = header(text);
    const run = h ? /^Script running with cell ID ([A-Za-z0-9_-]{1,80})\s*$/.exec(h.head[0] ?? '') : null;
    if (run) {
      out.job = `cell:${run[1]}`;
      out.jobs = [out.job];
      return out;
    }
  }
  const envs = envelopes(name, text);
  out.jobs = envs.filter((e) => e.sess !== null).map((e) => `sess:${e.sess}`);
  // one envelope ties to the call only when the call ran one command or one poll
  const units = (call.cmds?.length ?? 0) + call.unreadable + call.polls.length;
  if (units !== 1) return out;
  if (envs.length > 1) {
    out.ambiguous = true;
    out.jobs = [];
    return out;
  }
  const e = envs[0];
  if (!e) return out;
  if (e.exit !== null) {
    out.status = st(e.exit);
    out.ends = true;
  } else out.job = `sess:${e.sess}`;
  return out;
}

function codexRecs(objs: Obj[], root: boolean): Rec[] {
  const recs: Rec[] = [];
  const typedEvents = objs.some((o) => o.type === 'event_msg' && isDict(o.payload) && o.payload.type === 'user_message');
  const seenCall = new Set<string>();
  const seenOut = new Set<string>();
  const byCall = new Map<string, Call>();
  for (const o of objs) {
    if (o.type === 'session_meta') continue;
    const t = timeOf(o);
    const p = isDict(o.payload) ? o.payload : {};
    if (o.type === 'response_item' && (p.type === 'custom_tool_call' || p.type === 'function_call' || p.type === 'local_shell_call')) {
      const id = isStr(p.call_id) && p.call_id !== '' ? p.call_id : null;
      if (id !== null) {
        if (seenCall.has(id)) continue;
        seenCall.add(id);
      }
      const name = isStr(p.name) ? p.name : p.type === 'local_shell_call' ? 'local_shell' : '';

      let args: Obj = {};
      if (isStr(p.arguments)) {
        try {
          const a = JSON.parse(p.arguments);
          if (isDict(a)) args = a;
        } catch {
          /* not JSON */
        }
      }
      const call: Call = { id, t, tool: name, cmds: null, unreadable: 0, background: false, question: name === 'request_user_input', edit: name === 'apply_patch', spawn: name === 'spawn_agent', input: {}, polls: [] };
      if (name === 'exec' && isStr(p.input)) {
        const e = execCommands(p.input);
        if (e.cmds.length || e.unreadable) {
          call.cmds = e.cmds.map((line) => ({ line }));
          call.unreadable = e.unreadable;
        }
        call.polls = e.polls;
      } else if (name === 'exec_command') {
        call.cmds = isStr(args.cmd) ? [{ line: args.cmd }] : [];
        if (!isStr(args.cmd)) call.unreadable = 1;
      } else if (name === 'shell' || name === 'local_shell') {
        const a = name === 'shell' ? args.command : isDict(p.action) ? p.action.command : undefined;
        if (Array.isArray(a) && a.length > 0 && a.every(isStr)) call.cmds = [{ argv: a as string[] }];
        else {
          call.cmds = [];
          call.unreadable = 1;
        }
      } else if (name === 'write_stdin' && ((typeof args.session_id === 'number' && Number.isInteger(args.session_id)) || (isStr(args.session_id) && /^\d{1,12}$/.test(args.session_id)))) {
        call.polls = [`sess:${String(args.session_id)}`];
      } else if (name === 'wait' && isStr(args.cell_id) && /^[A-Za-z0-9_-]{1,80}$/.test(args.cell_id)) {
        call.polls = [`cell:${args.cell_id}`];
      }
      if (id !== null) byCall.set(id, call);
      recs.push({ t, kind: 'call', call });
      continue;
    }
    if (o.type === 'response_item' && (p.type === 'custom_tool_call_output' || p.type === 'function_call_output') && isStr(p.call_id)) {
      if (seenOut.has(p.call_id)) continue;
      seenOut.add(p.call_id);
      const r = codexResult(byCall.get(p.call_id), outText(p));
      recs.push({ t, kind: 'result', res: { id: p.call_id, t, status: r.status, ends: r.ends, cut: false, job: r.job, jobs: r.jobs, ambiguous: r.ambiguous, outPath: '', agentId: '' } });
      continue;
    }
    let typed = false;
    if (root) {
      if (typedEvents) typed = o.type === 'event_msg' && p.type === 'user_message';
      else typed = o.type === 'response_item' && codexTyped(o);
    }
    recs.push({ t, kind: typed ? 'typed' : 'other' });
  }
  return recs;
}

function loadCodex(home: string, targets: string[], phase: string | null, miss: Missing): Thread[] {
  const metas: CodexMeta[] = [];
  for (const f of sessionLogs(home)) {
    if (!path.basename(f).startsWith('rollout-')) continue;
    const m = codexMeta(f); // the first line only
    if (m) metas.push(m);
  }
  const byId = new Map<string, CodexMeta[]>();
  for (const m of metas) byId.set(m.id, [...(byId.get(m.id) ?? []), m]);
  const kids = new Map<string, Set<string>>();
  for (const m of metas) if (m.parent !== '') kids.set(m.parent, (kids.get(m.parent) ?? new Set()).add(m.id));
  // each file is checked on its own first line before its body is read: a root file must name the
  // phase's folder and no parent, a helper file the parent it was reached from
  const isRootFile = (m: CodexMeta): boolean => m.parent === '' && pathMatch(targets, m.cwd);
  const roots = [...byId].filter(([, ms]) => ms.some(isRootFile)).map(([id]) => id).sort();
  const out: Thread[] = [];
  const done = new Set<string>();
  const load = (id: string, parent: Thread | null, parentId: string): Thread => {
    const all = byId.get(id) ?? [];
    const ms = all.filter((m) => (parent === null ? isRootFile(m) : m.parent === parentId)).sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    miss.logs_conflicting += all.length - ms.length;
    const lines = new Set<string>();
    const objs: Obj[] = [];
    let malformed = 0;
    let meta: Obj = {};
    for (const m of ms) {
      const raw = readText(m.file) ?? '';
      for (const line of raw.split(/\r\n|\r|\n/)) {
        if (line.trim() === '' || lines.has(line)) continue; // a handed-over log repeats its history
        lines.add(line);
        let o: unknown;
        try {
          o = JSON.parse(line);
        } catch {
          malformed++;
          continue;
        }
        if (!isDict(o)) {
          malformed++;
          continue;
        }
        if (o.type === 'session_meta' && isDict(o.payload) && Object.keys(meta).length === 0) meta = o.payload;
        objs.push(o);
      }
    }
    const th = newThread('codex', parent ? 'helper' : 'session', parent ? role(meta.agent_role, 'helper') : 'session', parent);
    th.recs = codexRecs(objs, parent === null);
    th.malformed = malformed;
    if (parent) {
      const first = objs.find((o) => o.type === 'response_item' && codexTyped(o));
      const p = first && isDict(first.payload) && Array.isArray(first.payload.content) ? first.payload.content.filter(isDict).map((c) => (isStr(c.text) ? c.text : '')).join('\n') : '';
      th.plan = planOf([], [p], phase);
    }
    finish(th);
    return th;
  };
  const kidsOf = (id: string): string[] => [...(kids.get(id) ?? [])].sort();
  const spawnGap = (th: Thread): void => {
    // a spawn call with no child thread of its own: the helper's log is missing
    const spawns = th.recs.filter((r) => r.call?.spawn).length;
    if (spawns > th.children.length) miss.helpers_not_found += spawns - th.children.length;
  };
  for (const r of roots) {
    const th = load(r, null, '');
    done.add(r);
    const all: Thread[] = [th];
    const queue: Array<[string, Thread, string]> = kidsOf(r).map((k) => [k, th, r]);
    while (queue.length) {
      const [id, par, pid] = queue.shift() as [string, Thread, string];
      if (done.has(id)) continue;
      done.add(id);
      const h = load(id, par, pid);
      par.children.push(h);
      all.push(h);
      for (const k of kidsOf(id)) queue.push([k, h, id]);
    }
    for (const t of all) spawnGap(t);
    out.push(th);
  }
  return out;
}

// ── measuring ───────────────────────────────────────────────────────────────

type Iv = [number, number];
function unionSec(ivs: Iv[]): number {
  const s = ivs.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let tot = 0;
  let cs = -Infinity;
  let ce = -Infinity;
  for (const [a, b] of s) {
    if (a > ce) {
      if (ce > cs) tot += ce - cs;
      cs = a;
      ce = b;
    } else if (b > ce) ce = b;
  }
  if (ce > cs) tot += ce - cs;
  return tot;
}

type Totals = {
  shellCalls: number;
  simpleCalls: number;
  filteredCalls: number;
  compoundCalls: number;
  compoundCommands: number;
  byAgent: Record<Agent, number>;
  ended: Record<Status, number>;
  cut: number;
  background: number;
  backgroundEnded: number;
  bgEnd: { completed: number; failed: number; killed: number; exit_0: number; exit_other: number; status_hidden_by_pipe: number; not_shown: number };
  polls: number;
  noEnd: number;
  fgRuns: Iv[];
  bgRuns: Iv[];
  pollIvs: Iv[];
  compound: Iv[];
  questions: Iv[];
  typed: Iv[];
  helperGap: Iv[];
  unclassified: Iv[];
  sleeps: Iv[];
};
type PerThread = { tests: number; edits: number; calls: number; paired: number };

/** the parts of [a, b] covered by the intervals, merged */
function overlap(a: number, b: number, ivs: Iv[]): Iv[] {
  const cut = ivs.map(([s, e]): Iv => [Math.max(a, s), Math.min(b, e)]).filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0]);
  const out: Iv[] = [];
  for (const [s, e] of cut) {
    const l = out[out.length - 1];
    if (l && s <= l[1]) l[1] = Math.max(l[1], e);
    else out.push([s, e]);
  }
  return out;
}

const OUTPUT_TOOLS = new Set(['TaskOutput', 'BashOutput']);

function measure(th: Thread, tot: Totals, miss: Missing, extra: RegExp | null): PerThread {
  const pt: PerThread = { tests: 0, edits: 0, calls: 0, paired: 0 };
  miss.malformed_lines += th.malformed;
  miss.bad_times += th.bad;
  const calls = new Map<string, Call>();
  const results = new Map<string, Res>();
  for (const r of th.recs) {
    if (r.call) {
      pt.calls++;
      if (r.call.edit) pt.edits++;
      if (r.call.id === null) miss.calls_no_id++;
      else if (!calls.has(r.call.id)) calls.set(r.call.id, r.call);
    }
    if (r.res && !results.has(r.res.id)) results.set(r.res.id, r.res);
  }
  for (const id of results.keys()) if (!calls.has(id)) miss.results_unlinked++;
  // a job: something the records show still running after its call returned
  type Job = { tests: number; compound: boolean; piped?: boolean; start: number | null; ended: boolean; path: string; callId: string; key: string };
  const jobs: Job[] = [];
  const byKey = new Map<string, Job>(); // one link per identified job: a key seen twice is ambiguous
  const ambiguous = new Set<string>();
  const addJob = (j: Job): void => {
    jobs.push(j);
    if (j.key === '') return;
    if (byKey.has(j.key) || ambiguous.has(j.key)) {
      byKey.delete(j.key);
      ambiguous.add(j.key);
      return;
    }
    byKey.set(j.key, j);
  };
  const noResult: string[] = [];
  const seenNotes = new Set<string>();
  const paired: Iv[] = [];
  const pairOf = (c: Call): Iv | null => {
    const res = c.id !== null ? results.get(c.id) : undefined;
    if (!res || c.t === null || res.t === null || res.t < c.t) return null;
    return [c.t, res.t];
  };
  const running = (j: Job, t: number | null): boolean => !j.ended && t !== null && j.start !== null && t >= j.start;
  const complete = (j: Job, t: number | null, status: keyof Totals['bgEnd']): void => {
    if (j.ended) return;
    j.ended = true;
    const iv: Iv | null = j.start !== null && t !== null && t >= j.start ? [j.start, t] : null;
    if (j.compound) {
      if (iv) tot.compound.push(iv);
    } else if (j.tests > 0) {
      tot.backgroundEnded += j.tests;
      tot.bgEnd[j.piped && status !== 'killed' ? 'status_hidden_by_pipe' : status] += j.tests;
      if (iv) tot.bgRuns.push(iv);
    }
  };
  for (const r of th.recs) {
    if (r.call) {
      const c = r.call;
      const res = c.id !== null ? results.get(c.id) : undefined;
      const iv = pairOf(c);
      if (c.id !== null) {
        if (!res) noResult.push(c.id);
        else if (c.t !== null && res.t !== null && res.t < c.t) miss.reversed_times++;
        else if (!iv) miss.calls_no_time++;
      }
      if (iv) {
        paired.push(iv);
        pt.paired++;
      }
      if (c.question && iv) tot.questions.push(iv);
      miss.commands_unreadable += c.unreadable;
      // a poll: it reads a job that is still running (an output tool for its id, a reader of its log)
      const polled: Job[] = [];
      for (const k of c.polls) {
        const j = byKey.get(k);
        if (j && running(j, c.t)) polled.push(j);
        else miss.results_unlinked++;
      }
      for (const j of jobs) {
        if (!j.key.startsWith('task:') || polled.includes(j) || !running(j, c.t) || byKey.get(j.key) !== j) continue;
        const id = j.key.slice(5);
        const inp = c.input;
        const hit =
          (OUTPUT_TOOLS.has(c.tool) && [inp.task_id, inp.bash_id, inp.shell_id].some((v) => v === id)) ||
          (c.tool === 'Read' && j.path.length >= 4 && inp.file_path === j.path) ||
          (c.tool === 'Bash' && j.path.length >= 4 && (c.cmds ?? []).some((x) => 'line' in x && readsFile(x.line, j.path)));
        if (hit) polled.push(j);
      }
      for (const j of polled) {
        if (j.tests > 0 && !j.compound) {
          tot.polls++;
          if (iv) tot.pollIvs.push(iv);
        }
        // only a poll that reads one job can end it (Claude's job ends come from notifications)
        if (res && res.ends && polled.length === 1) complete(j, res.t, res.status === 'exit_0' ? 'exit_0' : res.status === 'exit_other' ? 'exit_other' : 'not_shown');
      }
      if (c.cmds !== null && c.id !== null) tot.shellCalls++;
      if (c.cmds !== null && c.id !== null && !polled.length) {
        const kinds = c.cmds.map((x) => ('line' in x ? classifyLine(x.line, extra) : classifyArgv(x.argv, extra)));
        const tests = kinds.reduce((s, k) => s + k.tests, 0);
        const sleepOnly = kinds.length > 0 && c.unreadable === 0 && kinds.every((k) => k.sleepOnly);
        const inShellBg = kinds.some((k) => k.inShellBg);
        if (sleepOnly && iv) tot.sleeps.push(iv);
        const one = tests === 1 && kinds.length === 1 && c.unreadable === 0 && !inShellBg;
        const piped = one && (kinds[0] as CmdKind).filtered;
        const simple = (one && (kinds[0] as CmdKind).simple) || piped;
        const job = res?.job ?? null;
        const bg = c.background || job !== null;
        if (tests > 0) {
          pt.tests += tests;
          tot.byAgent[th.agent] += tests;
        }
        if (tests > 0 && !simple) {
          // a test command among other work: not known to have run, nor what the status belongs to
          tot.compoundCalls++;
          tot.compoundCommands += tests;
          const keys = res?.jobs.length ? res.jobs : [''];
          if (bg || keys[0] !== '') for (const key of keys) addJob({ tests, compound: true, start: c.t, ended: false, path: res?.outPath ?? '', callId: c.id, key });
          else if (iv) tot.compound.push(iv);
        } else if (simple) {
          if (piped) tot.filteredCalls++;
          else tot.simpleCalls++;
          if (bg) {
            tot.background++;
            addJob({ tests: 1, compound: false, piped, start: c.t, ended: false, path: res?.outPath ?? '', callId: c.id, key: job ?? '' });
          } else if (!res) {
            tot.noEnd++;
          } else {
            if (res.ambiguous) miss.results_unlinked++;
            if (iv) tot.fgRuns.push(iv);
            if (res.cut) tot.cut++;
            // a pipe's status is the last filter's: the test's own is not recorded
            tot.ended[piped && res.status !== 'interrupted' ? 'status_hidden_by_pipe' : res.status]++;
          }
        } else if (bg) {
          addJob({ tests: 0, compound: false, start: c.t, ended: false, path: res?.outPath ?? '', callId: c.id, key: job ?? '' });
        }
      } else if (c.background && c.id !== null) {
        addJob({ tests: 0, compound: false, start: c.t, ended: false, path: res?.outPath ?? '', callId: c.id, key: res?.job ?? '' });
      } else if (c.spawn && c.id !== null) {
        addJob({ tests: 0, compound: false, start: c.t, ended: false, path: '', callId: c.id, key: '' });
      }
    }
    if (r.note) {
      const n = r.note;
      const nk = `${n.taskId}\0${n.toolUseId}\0${n.status}`;
      if (seenNotes.has(nk)) continue; // the same notification, queued and delivered
      seenNotes.add(nk);
      // linked by its task id, else by its call id; two candidates = ambiguous, left unassigned
      const cands = new Set<Job>();
      if (n.taskId !== '') {
        const j = byKey.get(`task:${n.taskId}`);
        if (j) cands.add(j);
      }
      if (!cands.size && n.toolUseId !== '') for (const j of jobs) if (j.callId === n.toolUseId) cands.add(j);
      if (cands.size === 1) {
        const j = [...cands][0] as Job;
        const st = n.status === 'completed' ? 'completed' : n.status === 'failed' ? 'failed' : n.status === 'killed' || n.status === 'stopped' ? 'killed' : 'not_shown';
        complete(j, r.t, st);
        continue;
      }
      if (!cands.size && n.toolUseId !== '' && calls.has(n.toolUseId)) continue; // a known call ended (a helper)
      miss.results_unlinked++;
    }
  }
  for (const j of jobs) if (j.tests > 0 && !j.compound && !j.ended) tot.noEnd += j.tests;
  // a background call often has no tool_result: a recorded end is its end
  const ended = new Set(jobs.filter((j) => j.ended).map((j) => j.callId));
  for (const id of noResult) if (!ended.has(id)) miss.calls_no_result++;
  // gaps between records: the part a helper's own span covers, the rest by what ends the gap
  const timed = th.recs.filter((r) => r.t !== null).map((r, i) => ({ r, i })).sort((a, b) => (a.r.t as number) - (b.r.t as number) || a.i - b.i).map((x) => x.r);
  const spans: Iv[] = [];
  const walk = (x: Thread): void => {
    for (const k of x.children) {
      if (k.start !== null && k.end !== null) spans.push([k.start, k.end]);
      walk(k);
    }
  };
  walk(th);
  for (let i = 1; i < timed.length; i++) {
    const a = (timed[i - 1] as Rec).t as number;
    const b = timed[i] as Rec;
    const bt = b.t as number;
    if (bt - a <= GAP_SECONDS) continue;
    if (paired.some(([s, e]) => s <= a && e >= bt)) continue;
    if (b.kind === 'typed') {
      tot.typed.push([a, bt]);
      continue;
    }
    const busy = overlap(a, bt, spans);
    tot.helperGap.push(...busy);
    let from = a;
    for (const [s, e] of [...busy, [bt, bt] as Iv]) {
      if (s > from) tot.unclassified.push([from, s]);
      from = Math.max(from, e);
    }
  }
  return pt;
}

// ── the report ──────────────────────────────────────────────────────────────

export type PhaseReportOpts = {
  /** the phase worktree's path (it may be gone) */
  dir: string;
  phase: string | null;
  from: 'phase' | 'dir';
  claudeHome: string | null;
  codexHome: string | null;
  testPattern: RegExp | null;
  json: boolean;
};

const r0 = (x: number): number => Math.round(x);
function isoTime(e: number | null): string | null {
  if (e === null) return null;
  const d = new Date(Math.round(e) * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function localTime(e: number | null): string {
  if (e === null) return '–';
  const d = new Date(Math.round(e) * 1000);
  const p = (x: number, w = 2): string => String(x).padStart(w, '0');
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function dur(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s / 60}m`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}
const padR = (s: string, n: number): string => s + ' '.repeat(Math.max(0, n - s.length));

export function phaseReport(o: PhaseReportOpts): { rc: number; stdout: string; stderr: string } {
  const miss = Object.fromEntries(MISSING_KEYS.map((k) => [k, 0])) as Missing;
  const targets = [normalizePath(path.resolve(o.dir)).replace(/\/+$/, '')];
  let onDisk = false;
  try {
    onDisk = statSync(o.dir).isDirectory();
    const real = normalizePath(realpathSync(o.dir)).replace(/\/+$/, '');
    if (!targets.includes(real)) targets.push(real);
  } catch {
    /* gone */
  }
  const roots: Thread[] = [];
  if (o.claudeHome !== null) roots.push(...loadClaude(o.claudeHome, o.dir, targets, o.phase, miss));
  if (o.codexHome !== null) roots.push(...loadCodex(o.codexHome, targets, o.phase, miss));
  roots.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || (a.agent < b.agent ? -1 : a.agent > b.agent ? 1 : 0));
  const all: Thread[] = [];
  const name = (th: Thread, id: string): void => {
    th.rid = id;
    all.push(th);
    th.children.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    th.children.forEach((k, i) => name(k, `${id}.H${i + 1}`));
  };
  roots.forEach((r, i) => name(r, `S${i + 1}`));

  const tot: Totals = {
    shellCalls: 0, simpleCalls: 0, filteredCalls: 0, compoundCalls: 0, compoundCommands: 0, byAgent: { claude: 0, codex: 0 },
    ended: { no_error_flag: 0, error_flag: 0, interrupted: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 0, not_shown: 0 },
    cut: 0, background: 0, backgroundEnded: 0,
    bgEnd: { completed: 0, failed: 0, killed: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 0, not_shown: 0 },
    polls: 0, noEnd: 0,
    fgRuns: [], bgRuns: [], pollIvs: [], compound: [], questions: [], typed: [], helperGap: [], unclassified: [], sleeps: [],
  };
  const per = new Map<Thread, PerThread>();
  for (const th of all) per.set(th, measure(th, tot, miss, o.testPattern));

  const times = all.flatMap((t) => [t.start, t.end]).filter((x): x is number => x !== null);
  const first = times.length ? Math.min(...times) : null;
  const last = times.length ? Math.max(...times) : null;
  const spanIv = (t: Thread): Iv | null => (t.start !== null && t.end !== null ? [t.start, t.end] : null);
  const covered = unionSec(all.map(spanIv).filter((x): x is Iv => x !== null));
  const helpers = all.filter((t) => t.kind === 'helper');
  const hsum = helpers.reduce((s, t) => s + (t.start !== null && t.end !== null ? t.end - t.start : 0), 0);
  const cnt = (ivs: Iv[]): { count: number; seconds: number } => ({ count: ivs.length, seconds: r0(unionSec(ivs)) });

  type PlanRow = { helpers: number; seconds: number; tests: number; edits: number };
  const plans = new Map<string, PlanRow>();
  const unassigned: PlanRow = { helpers: 0, seconds: 0, tests: 0, edits: 0 };
  for (const h of helpers) {
    const row = h.plan === null ? unassigned : plans.get(h.plan) ?? { helpers: 0, seconds: 0, tests: 0, edits: 0 };
    if (h.plan !== null) plans.set(h.plan, row);
    const p = per.get(h) as PerThread;
    row.helpers++;
    row.seconds += h.start !== null && h.end !== null ? h.end - h.start : 0;
    row.tests += p.tests;
    row.edits += p.edits;
  }
  const planRows = [...plans].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const agents = (['claude', 'codex'] as Agent[]).filter((a) => all.some((t) => t.agent === a));
  const time = {
    first: isoTime(first),
    last: isoTime(last),
    wall_seconds: first !== null && last !== null ? r0(last - first) : 0,
    covered_seconds: r0(covered),
    helper_seconds_summed: r0(hsum),
    simple_test_call_seconds: r0(unionSec(tot.fgRuns)),
    background_test_run_seconds: r0(unionSec(tot.bgRuns)),
    test_run_seconds: r0(unionSec([...tot.fgRuns, ...tot.bgRuns])),
    poll_seconds: r0(unionSec(tot.pollIvs)),
    test_and_poll_seconds_once: r0(unionSec([...tot.fgRuns, ...tot.bgRuns, ...tot.pollIvs])),
    compound_seconds: r0(unionSec(tot.compound)),
    test_commands_no_known_end: tot.noEnd,
    question_seconds: r0(unionSec(tot.questions)),
    typed_gap: cnt(tot.typed),
    helper_gap: cnt(tot.helperGap),
    unclassified_gap: cnt(tot.unclassified),
    sleep_unlinked: cnt(tot.sleeps),
    gap_over_seconds: GAP_SECONDS,
  };
  const tests = {
    shell_calls: tot.shellCalls,
    simple_test_calls: tot.simpleCalls,
    filtered_test_calls: tot.filteredCalls,
    compound_calls: tot.compoundCalls,
    compound_test_commands: tot.compoundCommands,
    test_commands_total: tot.simpleCalls + tot.filteredCalls + tot.compoundCommands,
    by_agent: tot.byAgent,
    ended_in_call: tot.ended,
    output_cut: tot.cut,
    background: tot.background,
    background_ended: tot.backgroundEnded,
    background_end_status: tot.bgEnd,
    polls_of_running_test: tot.polls,
    no_known_end: tot.noEnd,
  };
  const sessions = all.map((t) => {
    const p = per.get(t) as PerThread;
    return {
      id: t.rid,
      agent: t.agent,
      kind: t.kind,
      parent: t.parent ? t.parent.rid : null,
      role: t.role,
      plan: t.plan,
      start: isoTime(t.start),
      end: isoTime(t.end),
      span_seconds: t.start !== null && t.end !== null ? r0(t.end - t.start) : 0,
      records: t.recs.length,
      tool_calls: p.calls,
      paired_calls: p.paired,
      edit_calls: p.edits,
      test_commands: p.tests,
    };
  });
  const scope = { from: o.from, worktree_on_disk: onDisk };
  if (o.json) {
    const j = {
      report: 'gsdt-phase-report',
      phase: o.phase,
      scope,
      agents,
      sessions,
      time,
      tests,
      plans: planRows.map(([plan, r]) => ({ plan, helpers: r.helpers, helper_seconds: r0(r.seconds), test_commands: r.tests, edit_calls: r.edits })),
      unassigned: { helpers: unassigned.helpers, helper_seconds: r0(unassigned.seconds), test_commands: unassigned.tests, edit_calls: unassigned.edits },
      missing: miss,
    };
    return { rc: 0, stdout: `${JSON.stringify(j, null, 1)}\n`, stderr: '' };
  }
  const L: string[] = [];
  L.push(`gsdt-phase-report — ${o.phase !== null ? `phase ${o.phase}` : 'a phase folder (--dir)'}`);
  if (!all.length) {
    L.push('gsdt-phase-report: no session records found for this phase.');
    if (miss.sessions_not_tied) L.push(`  sessions in the phase's Claude folder that name no folder: ${miss.sessions_not_tied}`);
    return { rc: 0, stdout: `${L.join('\n')}\n`, stderr: '' };
  }
  L.push(`scope: ${o.from === 'dir' ? 'the folder given with --dir' : 'the phase worktree'} (on disk: ${onDisk ? 'yes' : 'no'}) · agents: ${agents.join(', ')}`);
  L.push('');
  L.push('SESSIONS');
  L.push(`  ${padR('ID', 12)}${padR('AGENT', 8)}${padR('ROLE', 22)}${padR('PLAN', 8)}${padR('START', 18)}${padR('SPAN', 10)}${padR('CALLS', 7)}${padR('PAIRED', 8)}${padR('EDIT CALLS', 12)}TEST CMDS`);
  for (const s of sessions) {
    const st = all.find((t) => t.rid === s.id) as Thread;
    L.push(`  ${padR(s.id, 12)}${padR(s.agent, 8)}${padR(s.role, 22)}${padR(s.plan ?? '–', 8)}${padR(localTime(st.start), 18)}${padR(dur(s.span_seconds), 10)}${padR(String(s.tool_calls), 7)}${padR(String(s.paired_calls), 8)}${padR(String(s.edit_calls), 12)}${s.test_commands}`);
  }
  L.push('');
  L.push('TIME (from the records; overlapping intervals counted once)');
  const row = (label: string, v: string): string => `  ${padR(label, Math.max(46, label.length + 2))}${v}`;
  L.push(row('phase wall time (first → last record)', `${dur(time.wall_seconds)}  (${localTime(first)} → ${localTime(last)})`));
  L.push(row('covered by session or helper spans', dur(time.covered_seconds)));
  L.push(row('helper time, summed (kept apart)', dur(time.helper_seconds_summed)));
  L.push(row('simple and filtered test calls, call → result', dur(time.simple_test_call_seconds)));
  L.push(row('background test runs, launch → recorded end (the test ran; no agent need have waited)', dur(time.background_test_run_seconds)));
  L.push(row('test runs, both kinds, counted once', dur(time.test_run_seconds)));
  L.push(row('polls of a running test, call → result', dur(time.poll_seconds)));
  L.push(row('test runs and polls, counted once', dur(time.test_and_poll_seconds_once)));
  L.push(row('compound calls that include a test command (may include other work)', dur(time.compound_seconds)));
  L.push(row('test commands with no known end (time NOT in the test total)', String(tot.noEnd)));
  L.push(row('open questions (question tool)', dur(time.question_seconds)));
  L.push(row(`gaps over ${GAP_SECONDS}s ending in a typed message`, `${dur(time.typed_gap.seconds)} (${time.typed_gap.count})`));
  L.push(row(`gaps over ${GAP_SECONDS}s, the part a helper's span covers`, `${dur(time.helper_gap.seconds)} (${time.helper_gap.count})`));
  L.push(row(`gaps over ${GAP_SECONDS}s, unclassified`, `${dur(time.unclassified_gap.seconds)} (${time.unclassified_gap.count})`));
  L.push(row('plain sleeps (unclassified)', `${dur(time.sleep_unlinked.seconds)} (${time.sleep_unlinked.count})`));
  L.push('');
  L.push('TESTS (a call whose own command runs a test)');
  L.push(row('shell calls', String(tot.shellCalls)));
  L.push(row('simple test calls (the test is the only command)', `${tot.simpleCalls}  (all test commands: claude ${tot.byAgent.claude}, codex ${tot.byAgent.codex})`));
  L.push(row('filtered test calls (one test piped only to output filters)', String(tot.filteredCalls)));
  L.push(row('compound calls with a test command', String(tot.compoundCalls)));
  L.push(row('test commands in compound calls: not known to have run', String(tot.compoundCommands)));
  L.push(row('ended in the call, Claude (no exit code is recorded)', `no error flag ${tot.ended.no_error_flag}, error flag ${tot.ended.error_flag}, interrupted ${tot.ended.interrupted}`));
  L.push(row('ended in the call, Codex', `exit code 0 ${tot.ended.exit_0}, other exit code ${tot.ended.exit_other}`));
  L.push(row('ended in the call, status hidden by a pipe', String(tot.ended.status_hidden_by_pipe)));
  L.push(row('returned, status not shown', String(tot.ended.not_shown)));
  L.push(row('output cut', String(tot.cut)));
  L.push(row('in the background / end recorded', `${tot.background} / ${tot.backgroundEnded}`));
  L.push(row('background ends, notification status', `completed ${tot.bgEnd.completed}, failed ${tot.bgEnd.failed}, killed ${tot.bgEnd.killed}; status hidden by a pipe ${tot.bgEnd.status_hidden_by_pipe}`));
  L.push(row('background ends, Codex exit code', `0 ${tot.bgEnd.exit_0}, other ${tot.bgEnd.exit_other}; not shown ${tot.bgEnd.not_shown}`));
  L.push(row('polls of a running test', String(tot.polls)));
  L.push(row('simple and filtered test commands with no known end', String(tot.noEnd)));
  if (tot.shellCalls >= 20 && (tot.simpleCalls + tot.filteredCalls + tot.compoundCalls) * 50 < tot.shellCalls) {
    L.push("  Few shell calls run a known test runner: a project's own test script is counted only with --test-pattern.");
  }
  L.push('');
  L.push('PLANS (helpers whose plan is unambiguous)');
  L.push(`  ${padR('PLAN', 12)}${padR('HELPERS', 9)}${padR('HELPER TIME', 13)}${padR('TEST CMDS', 11)}EDIT CALLS`);
  for (const [plan, r] of planRows) L.push(`  ${padR(plan, 12)}${padR(String(r.helpers), 9)}${padR(dur(r.seconds), 13)}${padR(String(r.tests), 11)}${r.edits}`);
  L.push(`  ${padR('unassigned', 12)}${padR(String(unassigned.helpers), 9)}${padR(dur(unassigned.seconds), 13)}${padR(String(unassigned.tests), 11)}${unassigned.edits}`);
  L.push('');
  L.push('MISSING EVIDENCE');
  const labels: Array<[keyof Missing, string]> = [
    ['sessions_not_tied', 'sessions that cannot be tied to the phase'],
    ['logs_conflicting', 'logs of a known session id that name another folder or parent (not read)'],
    ['helpers_not_found', 'helper calls with no helper log'],
    ['helper_logs_unlinked', 'helper logs linked to no call'],
    ['calls_no_result', 'calls with no result'],
    ['calls_no_id', 'calls with no id'],
    ['calls_no_time', 'calls or results with no usable time'],
    ['reversed_times', 'results timed before their call'],
    ['bad_times', 'records with no usable time'],
    ['malformed_lines', 'lines that are not JSON'],
    ['results_unlinked', 'results or polls linked to no call or run, or to more than one'],
    ['commands_unreadable', 'shell commands that cannot be read'],
  ];
  for (const [k, label] of labels) L.push(row(label, String(miss[k])));
  L.push('');
  L.push("Not measured: model time, and a project's own test script unless --test-pattern names it. Edit calls are calls of an edit tool, whatever their result; they are not roles.");
  return { rc: 0, stdout: `${L.join('\n')}\n`, stderr: '' };
}
