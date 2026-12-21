// gsdt-phase-report engine (docs/plan-phase-speed.md §5): where one phase's time went, read from
// Claude Code transcripts and Codex session logs. Read-only; writes nothing, calls nothing.
//
// It reports only what the records show, with what is missing listed apart. It never guesses:
// a session it cannot tie to the phase's folder is counted as missing, a wait is a test wait only
// when it is linked to that run, and an owner wait is named only for a question asked with a
// question tool. There is no model time, no run-size class and no pass mark.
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
//    their *_output by call_id; the shell command only as a literal `cmd:` inside an `exec` cell
//    (JavaScript) or in exec_command / shell arguments; `"exit_code": N` and `"session_id": N` in
//    the output; write_stdin(session_id) and wait(cell_id) polls; helpers by parent_thread_id.
//    A typed prompt is a user message; a background completion only shows through a poll.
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

/** a command line split into simple commands (unquoted words); `bg` = ended by a lone `&` */
export function splitShell(s: string): Array<{ words: string[]; bg: boolean }> {
  const out: Array<{ words: string[]; bg: boolean }> = [];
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
  const endSeg = (bg: boolean): void => {
    endWord();
    if (words.length) out.push({ words, bg });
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
    else if (c === ';' || c === '\n' || c === '\r') endSeg(false);
    else if (c === '&' && s[i + 1] === '&') {
      endSeg(false);
      i++;
    } else if (c === '|') {
      endSeg(false);
      if (s[i + 1] === '|') i++;
    } else if (c === '&' && (s[i + 1] === '>' || s[i - 1] === '>' || s[i - 1] === '<')) {
      word += c; // a redirection: 2>&1, &>file
      inWord = true;
    } else if (c === '&') endSeg(true);
    else {
      word += c;
      inWord = true;
    }
  }
  endSeg(false);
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
const WRAPS = new Set(['env', 'time', 'nice', 'nohup', 'command', 'exec', 'caffeinate', 'xvfb-run']);

function testWords(words: string[], extra: RegExp | null, depth = 0): boolean {
  if (depth > 4) return false;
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
    break;
  }
  if (!w.length) return false;
  const b = path.basename(w[0] as string);
  if (['bash', 'sh', 'zsh'].includes(b)) {
    const k = w.findIndex((x, i) => i > 0 && /^-[a-z]*c$/.test(x));
    if (k > 0 && w[k + 1] !== undefined) return countTests(w[k + 1] as string, extra, depth + 1).tests > 0;
    return false;
  }
  if (SHOWS.has(b)) return false;
  const s = [b, ...w.slice(1)].join(' ');
  if (extra !== null && extra.test(s)) return true;
  if (RUNNERS.some((r) => r.test(s))) return true;
  if (!PMS.has(b) && !PM_RUNNERS.has(b)) return false;
  // a package manager: find the script or the program it runs
  let i = 1;
  const skipOpts = (): void => {
    while (i < w.length && (w[i] as string).startsWith('-') && w[i] !== '--') {
      const o = w[i] as string;
      i++;
      if (!o.includes('=') && PM_VALUE.has(o)) i++;
    }
  };
  const inner = (): boolean => {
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
  if (sub === undefined) return false;
  if (['exec', 'dlx', 'x'].includes(sub)) {
    i++;
    return inner();
  }
  if (sub === 'run' || sub === 'run-script') {
    i++;
    skipOpts();
    return TEST_SCRIPT.test(w[i] ?? '');
  }
  if (sub === 't' || TEST_SCRIPT.test(sub)) return true;
  // yarn, pnpm and bun run a script or a program by its bare name
  if (b !== 'npm') return testWords(w.slice(i), extra, depth + 1);
  return false;
}

/** how many test commands a command line runs, how many commands it has, whether it only sleeps */
export function countTests(cmd: string, extra: RegExp | null, depth = 0): { tests: number; cmds: number; sleepOnly: boolean; bg: boolean } {
  const segs = splitShell(cmd);
  let tests = 0;
  let bg = false;
  for (const s of segs) {
    if (testWords(s.words, extra, depth)) {
      tests++;
      if (s.bg) bg = true;
    }
  }
  const sleepOnly = segs.length > 0 && segs.every((s) => s.words[0] === 'sleep');
  return { tests, cmds: segs.length, sleepOnly, bg };
}

// ── records → threads ───────────────────────────────────────────────────────

type Call = {
  id: string | null;
  t: number | null;
  cmds: string[] | null; // shell commands; null = not a shell call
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
  status: 'passed' | 'failed' | 'interrupted' | 'not_shown';
  exits: number[];
  cut: boolean;
  job: string | null; // a job this result starts (still running)
  outPath: string;
  agentId: string;
};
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
        const call: Call = { id, t, cmds: null, unreadable: 0, background: false, question: name === 'AskUserQuestion', edit: EDIT_TOOLS.has(name), spawn: name === 'Agent' || name === 'Task', input, polls: [] };
        if (name === 'Bash') {
          if (isStr(input.command)) call.cmds = [input.command];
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
          status: interrupted ? 'interrupted' : b.is_error === true ? 'failed' : 'passed',
          exits: [],
          cut: isStr(tur.persistedOutputPath) || tur.truncated === true,
          job: isStr(tur.backgroundTaskId) && tur.backgroundTaskId !== '' ? `task:${tur.backgroundTaskId}` : null,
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
  'bad_times', 'reversed_times', 'malformed_lines', 'results_unlinked', 'commands_unreadable',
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

/** the JS string literal starting at s[i] (", ' or `), or null when it is not a plain literal */
function jsLiteral(s: string, i: number): string | null {
  const q = s[i];
  if (q !== '"' && q !== "'" && q !== '`') return null;
  let out = '';
  for (let k = i + 1; k < s.length; k++) {
    const c = s[k] as string;
    if (c === '\\') {
      const n = s[++k];
      out += n === 'n' ? '\n' : n === 't' ? '\t' : (n ?? '');
      continue;
    }
    if (c === q) return out;
    if (q === '`' && c === '$' && s[k + 1] === '{') return null;
    out += c;
  }
  return null;
}

/** the shell commands an exec cell runs (literal cmd: values) and the number it names unreadably */
export function execCommands(input: string): { cmds: string[]; unreadable: number; polls: string[] } {
  const cmds: string[] = [];
  let unreadable = 0;
  for (const m of input.matchAll(/exec_command\s*\(/g)) {
    const rest = input.slice((m.index as number) + m[0].length, (m.index as number) + m[0].length + 4000);
    const k = /["']?\bcmd["']?\s*:\s*/.exec(rest);
    const lit = k ? jsLiteral(rest, k.index + k[0].length) : null;
    if (lit === null) unreadable++;
    else cmds.push(lit);
  }
  const polls = [...input.matchAll(/write_stdin\s*\(\s*\{[^}]*?\bsession_id["']?\s*:\s*(\d+)/g)].map((x) => `sess:${x[1]}`);
  return { cmds, unreadable, polls };
}

function outText(p: Obj): string {
  const o = p.output;
  if (isStr(o)) return o;
  if (Array.isArray(o)) return o.filter(isDict).map((x) => (isStr(x.text) ? x.text : '')).join('\n');
  if (isDict(o) && isStr(o.content)) return o.content;
  return '';
}

function codexRecs(objs: Obj[], root: boolean): Rec[] {
  const recs: Rec[] = [];
  const typedEvents = objs.some((o) => o.type === 'event_msg' && isDict(o.payload) && o.payload.type === 'user_message');
  const seenCall = new Set<string>();
  const seenOut = new Set<string>();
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
      const call: Call = { id, t, cmds: null, unreadable: 0, background: false, question: name === 'request_user_input', edit: name === 'apply_patch', spawn: name === 'spawn_agent', input: {}, polls: [] };
      if (name === 'exec' && isStr(p.input)) {
        const e = execCommands(p.input);
        if (e.cmds.length || e.unreadable) {
          call.cmds = e.cmds;
          call.unreadable = e.unreadable;
        }
        call.polls = e.polls;
      } else if (name === 'exec_command') {
        call.cmds = isStr(args.cmd) ? [args.cmd] : [];
        if (!isStr(args.cmd)) call.unreadable = 1;
      } else if (name === 'shell' || name === 'local_shell') {
        const a = name === 'shell' ? args.command : isDict(p.action) ? p.action.command : undefined;
        if (Array.isArray(a) && a.every(isStr)) {
          const v = a as string[];
          call.cmds = [['bash', 'sh', 'zsh'].includes(path.basename(v[0] ?? '')) && /^-[a-z]*c$/.test(v[1] ?? '') && v[2] !== undefined ? v[2] : v.join(' ')];
        } else {
          call.cmds = [];
          call.unreadable = 1;
        }
      } else if (name === 'write_stdin' && (typeof args.session_id === 'number' || isStr(args.session_id))) {
        call.polls = [`sess:${String(args.session_id)}`];
      } else if (name === 'wait' && isStr(args.cell_id)) {
        call.polls = [`cell:${args.cell_id}`];
      }
      recs.push({ t, kind: 'call', call });
      continue;
    }
    if (o.type === 'response_item' && (p.type === 'custom_tool_call_output' || p.type === 'function_call_output') && isStr(p.call_id)) {
      if (seenOut.has(p.call_id)) continue;
      seenOut.add(p.call_id);
      const text = outText(p);
      const exits = [...text.matchAll(/"exit_code"\s*:\s*(-?\d+)/g), ...text.matchAll(/Process exited with code (-?\d+)/g)].map((m) => Number(m[1]));
      const sess = /"session_id"\s*:\s*(\d+)/.exec(text) ?? /Process running with session ID (\d+)/.exec(text);
      const cell = /cell ID:? ([A-Za-z0-9_-]{1,80})/i.exec(text);
      const job = exits.length === 0 ? (sess ? `sess:${sess[1]}` : cell ? `cell:${cell[1]}` : null) : null;
      const res: Res = {
        id: p.call_id,
        t,
        status: exits.length === 1 ? (exits[0] === 0 ? 'passed' : 'failed') : 'not_shown',
        exits,
        cut: /truncated/i.test(text),
        job,
        outPath: '',
        agentId: '',
      };
      recs.push({ t, kind: 'result', res });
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
  const kids = new Map<string, string[]>();
  for (const [id, ms] of byId) {
    const par = ms.find((m) => m.parent !== '')?.parent ?? '';
    if (par !== '') kids.set(par, [...(kids.get(par) ?? []), id]);
  }
  const roots = [...byId].filter(([, ms]) => ms.every((m) => m.parent === '') && ms.some((m) => pathMatch(targets, m.cwd))).map(([id]) => id).sort();
  const out: Thread[] = [];
  const done = new Set<string>();
  const load = (id: string, parent: Thread | null): Thread => {
    const ms = (byId.get(id) ?? []).slice().sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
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
  for (const r of roots) {
    const th = load(r, null);
    done.add(r);
    const queue: Array<[string, Thread]> = (kids.get(r) ?? []).sort().map((k) => [k, th]);
    while (queue.length) {
      const [id, par] = queue.shift() as [string, Thread];
      if (done.has(id)) continue;
      done.add(id);
      const h = load(id, par);
      par.children.push(h);
      for (const k of (kids.get(id) ?? []).sort()) queue.push([k, h]);
    }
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
  launches: number;
  byAgent: Record<Agent, number>;
  ended: { passed: number; failed: number; interrupted: number; not_shown: number };
  cut: number;
  background: number;
  backgroundEnded: number;
  pollsLinked: number;
  noEnd: number;
  shared: number;
  testCalls: number;
  shellCalls: number;
  bgEnd: { completed: number; failed: number; killed: number; not_shown: number };
  runs: Iv[];
  waits: Iv[];
  questions: Iv[];
  typed: Iv[];
  helperGap: Iv[];
  unclassified: Iv[];
  sleeps: Iv[];
};
type PerThread = { launches: number; edits: number; calls: number; paired: number };

function measure(th: Thread, tot: Totals, miss: Missing, extra: RegExp | null): PerThread {
  const pt: PerThread = { launches: 0, edits: 0, calls: 0, paired: 0 };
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
  // jobs: a running launch, by its job key (task:/sess:/cell:) and, for Claude, its log path and call id
  type Job = { tests: number; start: number | null; ended: boolean; path: string; callId: string };
  const noResult: string[] = [];
  const seenNotes = new Set<string>();
  const jobs = new Map<string, Job>();
  const paired: Iv[] = [];
  const endRecs = new Set<Rec>(); // records that end a gap as part of a test run (a poll call, a completion)
  const pairOf = (c: Call): Iv | null => {
    const res = c.id !== null ? results.get(c.id) : undefined;
    if (!res) return null;
    if (c.t === null || res.t === null) return null;
    if (res.t < c.t) return null;
    return [c.t, res.t];
  };
  const complete = (j: Job, t: number | null, status: string): void => {
    if (j.ended) return;
    j.ended = true;
    if (j.tests > 0) {
      tot.backgroundEnded += j.tests;
      const k = status === 'completed' ? 'completed' : status === 'failed' ? 'failed' : status === 'killed' || status === 'stopped' ? 'killed' : 'not_shown';
      tot.bgEnd[k] += j.tests;
      if (j.start !== null && t !== null && t >= j.start) tot.runs.push([j.start, t]);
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
      // polls: by job key, by a Claude job's id fields, by its log path
      const polled: Job[] = [];
      for (const k of c.polls) {
        const j = jobs.get(k);
        if (j) polled.push(j);
        else miss.results_unlinked++;
      }
      for (const [k, j] of jobs) {
        if (!k.startsWith('task:') || polled.includes(j)) continue;
        const id = k.slice(5);
        const inp = c.input;
        const hit =
          [inp.task_id, inp.bash_id, inp.shell_id].some((v) => v === id) ||
          (j.path.length >= 4 && (inp.file_path === j.path || (c.cmds ?? []).some((x) => x.includes(j.path))));
        if (hit) polled.push(j);
      }
      for (const j of polled) {
        if (j.tests === 0) continue;
        tot.pollsLinked++;
        endRecs.add(r);
        if (iv) tot.waits.push(iv);
        if (res && res.exits.length > 0) complete(j, res.t, res.exits.every((x) => x === 0) ? 'completed' : 'failed');
      }
      if (c.cmds !== null && c.id !== null) tot.shellCalls++;
      if (c.cmds !== null && c.id !== null && !polled.length) {
        let tests = 0;
        let sleepOnly = c.cmds.length > 0;
        let inShellBg = false;
        for (const cmd of c.cmds) {
          const n = countTests(cmd, extra);
          tests += n.tests;
          sleepOnly = sleepOnly && n.sleepOnly;
          inShellBg = inShellBg || n.bg;
        }
        if (sleepOnly && iv) tot.sleeps.push(iv);
        if (tests > 0) {
          tot.testCalls++;
          tot.launches += tests;
          tot.byAgent[th.agent] += tests;
          pt.launches += tests;
          const job = res?.job ?? null;
          if (c.background || job !== null || inShellBg) {
            tot.background += tests;
            const j: Job = { tests, start: c.t, ended: false, path: res?.outPath ?? '', callId: c.id ?? '' };
            if (job !== null) jobs.set(job, j);
            else if (c.id !== null) jobs.set(`call:${c.id}`, j);
          } else if (!res) {
            tot.noEnd += tests;
          } else {
            if (iv) tot.runs.push(iv);
            if (res.cut) tot.cut++;
            const several = tests > 1 || (th.agent === 'codex' && c.cmds.length > 1);
            if (tests > 1) tot.shared += tests;
            else if (several) tot.ended.not_shown++;
            else tot.ended[res.status]++;
          }
        } else if (res?.job) {
          jobs.set(res.job, { tests: 0, start: c.t, ended: false, path: res.outPath, callId: c.id ?? '' });
        } else if (c.background) {
          jobs.set(`call:${c.id}`, { tests: 0, start: c.t, ended: false, path: '', callId: c.id });
        }
      } else if (c.background && c.id !== null && res?.job) {
        jobs.set(res.job, { tests: 0, start: c.t, ended: false, path: res.outPath, callId: c.id });
      } else if (c.spawn && c.id !== null) {
        jobs.set(`call:${c.id}`, { tests: 0, start: c.t, ended: false, path: '', callId: c.id });
      }
    }
    if (r.note) {
      const n = r.note;
      const nk = `${n.taskId}\0${n.toolUseId}\0${n.status}`;
      if (seenNotes.has(nk)) continue; // the same notification, queued and delivered
      seenNotes.add(nk);
      let j = n.taskId !== '' ? jobs.get(`task:${n.taskId}`) : undefined;
      if (!j && n.toolUseId !== '') j = [...jobs.values()].find((x) => x.callId === n.toolUseId);
      if (!j && n.toolUseId !== '' && calls.has(n.toolUseId)) continue; // a known call ended (a helper)
      if (!j) {
        miss.results_unlinked++;
        continue;
      }
      if (j.tests > 0) endRecs.add(r);
      complete(j, r.t, n.status);
    }
  }
  for (const j of jobs.values()) if (j.tests > 0 && !j.ended) tot.noEnd += j.tests;
  // a background call often has no tool_result: its notification is its end
  const ended = new Set([...jobs.values()].filter((j) => j.ended).map((j) => j.callId));
  for (const id of noResult) if (!ended.has(id)) miss.calls_no_result++;
  // gaps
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
    const iv: Iv = [a, bt];
    if (b.kind === 'typed') tot.typed.push(iv);
    else if (endRecs.has(b)) tot.waits.push(iv);
    else if (spans.some(([s, e]) => s < bt && e > a)) tot.helperGap.push(iv);
    else tot.unclassified.push(iv);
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
    launches: 0, byAgent: { claude: 0, codex: 0 }, ended: { passed: 0, failed: 0, interrupted: 0, not_shown: 0 }, cut: 0,
    background: 0, backgroundEnded: 0, pollsLinked: 0, noEnd: 0, shared: 0, testCalls: 0, shellCalls: 0,
    bgEnd: { completed: 0, failed: 0, killed: 0, not_shown: 0 },
    runs: [], waits: [], questions: [], typed: [], helperGap: [], unclassified: [], sleeps: [],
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

  const plans = new Map<string, { helpers: number; seconds: number; launches: number; edits: number }>();
  const unassigned = { helpers: 0, seconds: 0, launches: 0, edits: 0 };
  for (const h of helpers) {
    const row = h.plan === null ? unassigned : plans.get(h.plan) ?? { helpers: 0, seconds: 0, launches: 0, edits: 0 };
    if (h.plan !== null) plans.set(h.plan, row);
    const p = per.get(h) as PerThread;
    row.helpers++;
    row.seconds += h.start !== null && h.end !== null ? h.end - h.start : 0;
    row.launches += p.launches;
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
    test_run_seconds: r0(unionSec(tot.runs)),
    test_wait_seconds: r0(unionSec(tot.waits)),
    test_seconds_once: r0(unionSec([...tot.runs, ...tot.waits])),
    question_seconds: r0(unionSec(tot.questions)),
    typed_gap: cnt(tot.typed),
    helper_gap: cnt(tot.helperGap),
    unclassified_gap: cnt(tot.unclassified),
    sleep_unlinked: cnt(tot.sleeps),
    test_commands_no_known_end: tot.noEnd,
    gap_over_seconds: GAP_SECONDS,
  };
  const tests = {
    shell_calls: tot.shellCalls,
    test_calls: tot.testCalls,
    launches: tot.launches,
    by_agent: tot.byAgent,
    ended_in_call: tot.ended,
    output_cut: tot.cut,
    background: tot.background,
    background_ended: tot.backgroundEnded,
    background_end_status: tot.bgEnd,
    polls_linked: tot.pollsLinked,
    no_end: tot.noEnd,
    shared_result: tot.shared,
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
      edits: p.edits,
      test_launches: p.launches,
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
      plans: planRows.map(([plan, r]) => ({ plan, helpers: r.helpers, helper_seconds: r0(r.seconds), launches: r.launches, edits: r.edits })),
      unassigned: { helpers: unassigned.helpers, helper_seconds: r0(unassigned.seconds), launches: unassigned.launches, edits: unassigned.edits },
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
  L.push(`  ${padR('ID', 12)}${padR('AGENT', 8)}${padR('ROLE', 22)}${padR('PLAN', 8)}${padR('START', 18)}${padR('SPAN', 10)}${padR('CALLS', 7)}${padR('PAIRED', 8)}${padR('EDITS', 7)}TESTS`);
  for (const s of sessions) {
    const st = all.find((t) => t.rid === s.id) as Thread;
    L.push(`  ${padR(s.id, 12)}${padR(s.agent, 8)}${padR(s.role, 22)}${padR(s.plan ?? '–', 8)}${padR(localTime(st.start), 18)}${padR(dur(s.span_seconds), 10)}${padR(String(s.tool_calls), 7)}${padR(String(s.paired_calls), 8)}${padR(String(s.edits), 7)}${s.test_launches}`);
  }
  L.push('');
  L.push('TIME (from the records; overlapping intervals counted once)');
  const row = (label: string, v: string): string => `  ${padR(label, Math.max(46, label.length + 2))}${v}`;
  L.push(row('phase wall time (first → last record)', `${dur(time.wall_seconds)}  (${localTime(first)} → ${localTime(last)})`));
  L.push(row('covered by session or helper spans', dur(time.covered_seconds)));
  L.push(row('helper time, summed (kept apart)', dur(time.helper_seconds_summed)));
  L.push(row('test runs', dur(time.test_run_seconds)));
  L.push(row('waits linked to a test run', dur(time.test_wait_seconds)));
  L.push(row('test runs and linked waits, counted once', dur(time.test_seconds_once)));
  L.push(row('test commands with no known end (time NOT in the test total)', String(tot.noEnd)));
  L.push(row('open questions (question tool)', dur(time.question_seconds)));
  L.push(row(`gaps over ${GAP_SECONDS}s ending in a typed message`, `${dur(time.typed_gap.seconds)} (${time.typed_gap.count})`));
  L.push(row(`gaps over ${GAP_SECONDS}s while a helper worked`, `${dur(time.helper_gap.seconds)} (${time.helper_gap.count})`));
  L.push(row(`gaps over ${GAP_SECONDS}s, unclassified`, `${dur(time.unclassified_gap.seconds)} (${time.unclassified_gap.count})`));
  L.push(row('plain sleeps, not linked (unclassified)', `${dur(time.sleep_unlinked.seconds)} (${time.sleep_unlinked.count})`));
  L.push('');
  L.push('TESTS (a call whose own command runs a test)');
  L.push(row('shell calls', String(tot.shellCalls)));
  L.push(row('calls that run a test', String(tot.testCalls)));
  L.push(row('test commands inside them', `${tests.launches}  (claude ${tot.byAgent.claude}, codex ${tot.byAgent.codex})`));
  L.push(row('ended in the call', `passed ${tot.ended.passed}, failed ${tot.ended.failed}, interrupted ${tot.ended.interrupted}, not shown ${tot.ended.not_shown}`));
  L.push(row('output cut', String(tot.cut)));
  L.push(row('in the background / end linked', `${tot.background} / ${tot.backgroundEnded}`));
  L.push(row('background ends', `completed ${tot.bgEnd.completed}, failed ${tot.bgEnd.failed}, killed ${tot.bgEnd.killed}, not shown ${tot.bgEnd.not_shown}`));
  L.push(row('polls linked to a test run', String(tot.pollsLinked)));
  L.push(row('test commands sharing one call\'s result', String(tot.shared)));
  L.push(row('test commands with no known end', String(tot.noEnd)));
  if (tot.shellCalls >= 20 && tot.testCalls * 50 < tot.shellCalls) {
    L.push("  Few shell calls run a known test runner: a project's own test script is counted only with --test-pattern.");
  }
  L.push('');
  L.push('PLANS (helpers whose plan is unambiguous)');
  L.push(`  ${padR('PLAN', 12)}${padR('HELPERS', 9)}${padR('HELPER TIME', 13)}${padR('TESTS', 7)}EDITS`);
  for (const [plan, r] of planRows) L.push(`  ${padR(plan, 12)}${padR(String(r.helpers), 9)}${padR(dur(r.seconds), 13)}${padR(String(r.launches), 7)}${r.edits}`);
  L.push(`  ${padR('unassigned', 12)}${padR(String(unassigned.helpers), 9)}${padR(dur(unassigned.seconds), 13)}${padR(String(unassigned.launches), 7)}${unassigned.edits}`);
  L.push('');
  L.push('MISSING EVIDENCE');
  const labels: Array<[keyof Missing, string]> = [
    ['sessions_not_tied', 'sessions that cannot be tied to the phase'],
    ['helpers_not_found', 'helper calls with no helper log'],
    ['helper_logs_unlinked', 'helper logs linked to no call'],
    ['calls_no_result', 'calls with no result'],
    ['calls_no_id', 'calls with no id'],
    ['calls_no_time', 'calls or results with no usable time'],
    ['reversed_times', 'results timed before their call'],
    ['bad_times', 'records with no usable time'],
    ['malformed_lines', 'lines that are not JSON'],
    ['results_unlinked', 'results or polls linked to no call or run'],
    ['commands_unreadable', 'shell commands that cannot be read'],
  ];
  for (const [k, label] of labels) L.push(row(label, String(miss[k])));
  L.push('');
  L.push("Not measured: model time, and a project's own test script unless --test-pattern names it. Edits count recorded writes, not roles.");
  return { rc: 0, stdout: `${L.join('\n')}\n`, stderr: '' };
}
