// gsdt-phase-report: the read-only time report of one phase (docs/plan-phase-speed.md §5).
// Every record here is invented: Claude Code transcripts and Codex session logs are written by the
// helpers below into throwaway homes. A secret string sits in a command, a path, a description, a
// prompt, a result, an agent type and a session id; it must never reach stdout or stderr.
// Run: node --test tests/node/phase-report.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { baseEnv, gitOk, gsdt, mkWork } from './g4-env.ts';
import type { Env, Run } from './g4-env.ts';

const SECRET = 'Zq9SECRETx';
const T0 = Date.UTC(2026, 11, 1, 10, 0, 0) / 1000;
const iso = (m: number): string => new Date(Math.round((T0 + m * 60) * 1000)).toISOString();
type J = Record<string, unknown>;

// ── Claude Code transcripts ─────────────────────────────────────────────────
class CL {
  lines: string[] = [];
  n = 0;
  sid: string;
  cwd: string;
  side: boolean;
  tag: string;
  constructor(sid: string, cwd: string, side = false, tag = '') {
    this.sid = sid;
    this.cwd = cwd;
    this.side = side;
    this.tag = tag || sid;
  }
  rec(m: number | string, o: J, uuid?: string): void {
    const ts = typeof m === 'number' ? iso(m) : m;
    this.lines.push(JSON.stringify({ uuid: uuid ?? `${this.tag}-${this.n++}`, sessionId: this.sid, cwd: this.cwd, isSidechain: this.side, timestamp: ts, ...o }));
  }
  calls(m: number | string, tools: Array<[string | null, string, J]>): void {
    const content = tools.map(([id, name, input]) => (id === null ? { type: 'tool_use', name, input } : { type: 'tool_use', id, name, input }));
    this.rec(m, { type: 'assistant', message: { id: `msg-${this.sid}-${this.n}`, role: 'assistant', model: 'claude-opus-5-5', content } });
  }
  call(m: number | string, id: string | null, name: string, input: J): void {
    this.calls(m, [[id, name, input]]);
  }
  bash(m: number, id: string, command: string, extra: J = {}): void {
    this.call(m, id, 'Bash', { command, description: `run ${SECRET}`, ...extra });
  }
  res(m: number, id: string, o: { err?: boolean; tur?: J } = {}): void {
    this.rec(m, {
      type: 'user',
      toolUseResult: { stdout: `out ${SECRET}`, stderr: '', interrupted: false, ...(o.tur ?? {}) },
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `result ${SECRET}`, is_error: o.err ?? false }] },
    });
  }
  typed(m: number, text: string): void {
    this.rec(m, { type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: text } });
  }
  say(m: number | string): void {
    this.rec(m, { type: 'assistant', message: { id: `msg-${this.sid}-${this.n}`, role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: `said ${SECRET}` }] } });
  }
  note(m: number, taskId: string, toolUseId: string, status = 'completed'): void {
    this.rec(m, {
      type: 'user',
      origin: { kind: 'task-notification' },
      message: { role: 'user', content: `<task-notification><task-id>${taskId}</task-id><tool-use-id>${toolUseId}</tool-use-id><output-file>/tmp/${SECRET}</output-file><status>${status}</status><summary>${SECRET}</summary></task-notification>` },
    });
  }
  raw(s: string): void {
    this.lines.push(s);
  }
  write(file: string): void {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${this.lines.join('\n')}\n`);
  }
}
const encode = (p: string): string => p.replace(/[^A-Za-z0-9]/g, '-');
const claudeDir = (home: string, wt: string): string => path.join(home, 'projects', encode(wt));
function helper(home: string, wt: string, sid: string, aid: string, meta: J | null, f: CL): void {
  const d = path.join(claudeDir(home, wt), sid, 'subagents');
  f.write(path.join(d, `agent-${aid}.jsonl`));
  if (meta !== null) writeFileSync(path.join(d, `agent-${aid}.meta.json`), JSON.stringify(meta));
}

// ── Codex session logs ──────────────────────────────────────────────────────
class CX {
  lines: string[] = [];
  id: string;
  constructor(id: string, cwd: string, o: { parent?: string; role?: string; start?: number } = {}) {
    this.id = id;
    const payload: J = { id, cwd, timestamp: iso(o.start ?? 0), base_instructions: { text: SECRET } };
    if (o.parent) payload.source = { subagent: { thread_spawn: { parent_thread_id: o.parent } } };
    if (o.role) payload.agent_role = o.role;
    this.lines.push(JSON.stringify({ timestamp: iso(o.start ?? 0), type: 'session_meta', payload }));
  }
  item(m: number, payload: J): void {
    this.lines.push(JSON.stringify({ timestamp: iso(m), type: 'response_item', payload }));
  }
  exec(m: number, callId: string, input: string): void {
    this.item(m, { type: 'custom_tool_call', id: `ctc_${callId}`, call_id: callId, name: 'exec', input, status: 'completed' });
  }
  fn(m: number, callId: string, name: string, args: J): void {
    this.item(m, { type: 'function_call', id: `fc_${callId}`, call_id: callId, name, arguments: JSON.stringify(args), status: 'completed' });
  }
  out(m: number, callId: string, text: string, kind = 'custom_tool_call_output'): void {
    this.item(m, { type: kind, id: `o_${callId}`, call_id: callId, output: [{ type: 'input_text', text }] });
  }
  typed(m: number, text: string): void {
    this.item(m, { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
  }
  say(m: number): void {
    this.item(m, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: SECRET }] });
  }
  write(home: string, part = ''): void {
    const f = path.join(home, 'sessions', '2026', '12', '01', `rollout-2026-12-01T10-00-00-${this.id}${part}.jsonl`);
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, `${this.lines.join('\n')}\n`);
  }
}
/** an exec cell's output: its own header, then the script's lines (here each a whole exec_command result) */
const cell = (...lines: string[]): string => `Script completed\nWall time 1.0 seconds\nOutput:\n${lines.join('\n')}`;
/** exec_command's or write_stdin's own result object, as a script prints it */
const env = (o: J): string => JSON.stringify({ chunk_id: 'c1', wall_time_seconds: 1.5, original_token_count: 3, output: `out ${SECRET}`, ...o });
const execCmd = (cmd: string): string => `const r = await tools.exec_command({cmd: ${JSON.stringify(cmd)}, yield_time_ms: 1000});\ntext(r.output);`;

// ── a world: throwaway homes ────────────────────────────────────────────────
type World = { work: string; env: Env; claude: string; codex: string };
function world(prefix: string): World {
  const work = mkWork(prefix);
  const claude = path.join(work, 'claude-home');
  const codex = path.join(work, 'codex-home');
  mkdirSync(claude, { recursive: true });
  mkdirSync(codex, { recursive: true });
  const env = baseEnv(work, { TZ: 'UTC', CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex });
  return { work, env, claude, codex };
}
const PR = (w: World, args: string[], cwd?: string): Run => gsdt(w.env, 'gsdt-phase-report', args, { cwd: cwd ?? w.work });
function json(r: Run): J {
  assert.equal(r.status, 0, r.out);
  return JSON.parse(r.stdout) as J;
}
const get = (o: J, p: string): unknown => p.split('.').reduce<unknown>((a, k) => (a as J | undefined)?.[k], o);
function noSecret(r: Run, label: string): void {
  assert.ok(!r.stdout.includes(SECRET.slice(0, 4)), `${label}: secret on stdout\n${r.stdout}`);
  assert.ok(!r.stderr.includes(SECRET.slice(0, 4)), `${label}: secret on stderr\n${r.stderr}`);
}

// ── World A: one Claude phase with helpers, every kind of call ──────────────
const A = world('phrep-a-');
const WT_A = path.join(A.work, 'proj-worktrees', `phase-7-alpha-${SECRET}`); // never created: a deleted worktree
{
  const sid = `main-${SECRET}`;
  const m = new CL(sid, WT_A);
  m.typed(0, `please ${SECRET}`);
  m.bash(1, 'b1', 'npm test');
  m.res(3, 'b1');
  m.bash(4, 'b2', 'npm test'); // the same command again: a second launch
  m.res(6, 'b2', { err: true });
  m.bash(7, 'b3', `cd ${SECRET}/x && npm run build && node --test tests/a.test.ts`); // several commands, one test
  m.res(9, 'b3');
  m.bash(10, 'b4', `echo "npm test; node --test" && grep -n 'npm test' README.md`); // only prints: none
  m.res(10, 'b4');
  m.bash(11, 'b5', 'npm test', { run_in_background: true });
  m.res(11, 'b5', { tur: { backgroundTaskId: 'bgA', backgroundOutputPath: `/tmp/${SECRET}/a.log` } });
  m.bash(11, 'b6', 'node --test', { run_in_background: true });
  m.res(11, 'b6', { tur: { backgroundTaskId: 'bgB', backgroundOutputPath: '/tmp/b.log' } });
  m.bash(12, 'b7', `tail -n 20 /tmp/${SECRET}/a.log`); // partial reads of the log: polls, no launch
  m.res(13, 'b7');
  m.bash(13, 'b8', `tail -n 40 /tmp/${SECRET}/a.log`);
  m.res(14, 'b8');
  m.note(20, 'bgB', 'b6'); // completions out of order
  m.note(25, 'bgA', 'b5');
  m.bash(26, 'b9', 'sleep 120');
  m.res(28, 'b9');
  m.call(30, 'ag1', 'Agent', { subagent_type: 'gsd-executor', description: `Execute plan 07-02 ${SECRET}`, prompt: SECRET, run_in_background: true });
  m.res(30, 'ag1', { tur: { status: 'async_launched', agentId: 'h1' } });
  m.typed(33, 'how is it going'); // typed while a helper works
  m.bash(34, 'b10', 'npm test');
  m.res(35, 'b10', { err: true, tur: { interrupted: true } });
  m.bash(36, 'b11', 'npm test');
  m.res(37, 'b11', { tur: { persistedOutputPath: `/tmp/${SECRET}` } }); // output cut
  m.bash(38, 'b12', 'npm test'); // no result
  m.call(39, null, 'Bash', { command: 'npm test' }); // no id
  m.say('not-a-time'); // a bad time
  m.bash(40, 'b13', 'npm test');
  m.res(39.5, 'b13'); // reversed
  m.raw('{oops not json'); // malformed
  m.call(45, 'q1', 'AskUserQuestion', { questions: [{ question: SECRET }] });
  m.res(50, 'q1');
  m.typed(60, 'ok go on');
  m.say(70);
  m.call(71, 'ag3', 'Agent', { subagent_type: `x${SECRET}`, description: 'Execute plans 07-01 and 07-03', prompt: SECRET });
  m.res(75, 'ag3', { tur: { agentId: 'h3' } });
  m.call(76, 'ag4', 'Agent', { subagent_type: 'general-purpose', description: 'gone', prompt: SECRET });
  m.res(77, 'ag4', { tur: {} });
  m.bash(78, 'b14', 'make verify');
  m.res(79, 'b14');
  m.note(80, 'bgZ', 'toolu-unknown'); // a result linked to nothing
  m.write(path.join(claudeDir(A.claude, WT_A), `${sid}.jsonl`));

  const h1 = new CL(sid, WT_A, true, 'h1');
  h1.bash(31, 'hb1', 'npm test');
  h1.res(32, 'hb1');
  h1.call(31.5, 'he1', 'Edit', { file_path: `/x/${SECRET}`, old_string: SECRET, new_string: SECRET });
  h1.res(31.6, 'he1');
  h1.call(32, 'ag2', 'Agent', { subagent_type: 'Explore', description: 'look', prompt: SECRET });
  h1.res(34, 'ag2', { tur: { agentId: 'h2' } });
  h1.say(36);
  helper(A.claude, WT_A, sid, 'h1', { agentType: 'gsd-executor', description: `Execute plan 07-02 ${SECRET}`, toolUseId: 'ag1' }, h1);
  const h2 = new CL(sid, WT_A, true, 'h2');
  h2.bash(32.5, 'b1', 'npm test'); // the same call id as the main session, in another thread
  h2.res(33, 'b1');
  helper(A.claude, WT_A, sid, 'h2', { agentType: 'Explore', toolUseId: 'ag2' }, h2);
  const h3 = new CL(sid, WT_A, true, 'h3');
  h3.say(72);
  h3.say(74);
  helper(A.claude, WT_A, sid, 'h3', { agentType: `weird-${SECRET}`, toolUseId: 'ag3', description: 'Execute plans 07-01 and 07-03' }, h3);
  const h9 = new CL(sid, WT_A, true, 'h9');
  h9.say(5);
  helper(A.claude, WT_A, sid, 'h9', { agentType: 'Explore', toolUseId: 'nothing' }, h9);

  // a handed-over session: a copy of the first records, then its own work
  const r = new CL(`resumed-${SECRET}`, WT_A);
  r.lines.push(...m.lines.slice(0, 3));
  r.bash(85, 'r1', 'npm test');
  r.res(86, 'r1');
  r.write(path.join(claudeDir(A.claude, WT_A), `resumed-${SECRET}.jsonl`));
}

test('Claude: launches, completions, polls and missing evidence', () => {
  const r = PR(A, ['--dir', WT_A, '--json']);
  noSecret(r, 'A json');
  const j = json(r);
  assert.equal(get(j, 'scope.from'), 'dir');
  assert.equal(get(j, 'scope.worktree_on_disk'), false);
  // simple: b1 b2 b5 b6 b10 b11 b12 b13 + hb1 + h2's b1 + the resumed r1; compound: b3;
  // not b4 b7 b8 b9 b14, not the copied lines
  assert.equal(get(j, 'tests.simple_test_calls'), 11);
  assert.equal(get(j, 'tests.compound_calls'), 1);
  assert.equal(get(j, 'tests.compound_test_commands'), 1);
  assert.equal(get(j, 'tests.test_commands_total'), 12);
  assert.equal(get(j, 'tests.by_agent.claude'), 12);
  assert.equal(get(j, 'tests.ended_in_call.no_error_flag'), 6);
  assert.equal(get(j, 'tests.ended_in_call.error_flag'), 1);
  assert.equal(get(j, 'tests.ended_in_call.interrupted'), 1);
  assert.equal(get(j, 'tests.output_cut'), 1);
  assert.equal(get(j, 'tests.background'), 2);
  assert.equal(get(j, 'tests.background_ended'), 2);
  assert.equal(get(j, 'tests.polls_of_running_test'), 2);
  assert.equal(get(j, 'tests.no_known_end'), 1);
  assert.equal(get(j, 'missing.calls_no_result'), 1);
  assert.equal(get(j, 'missing.calls_no_id'), 1);
  assert.equal(get(j, 'missing.reversed_times'), 1);
  assert.equal(get(j, 'missing.bad_times'), 1);
  assert.equal(get(j, 'missing.malformed_lines'), 1);
  assert.equal(get(j, 'missing.results_unlinked'), 1);
  assert.equal(get(j, 'missing.helpers_not_found'), 1);
  assert.equal(get(j, 'missing.helper_logs_unlinked'), 1);
  assert.equal(get(j, 'missing.sessions_not_tied'), 0);
  // test runs: [1,3] [4,6] [11,25] [31,32] [32.5,33] [34,35] [36,37] [85,86] — 22.5 minutes;
  // the compound call b3 [7,9] is apart
  assert.equal(get(j, 'time.test_run_seconds'), 1350);
  assert.equal(get(j, 'time.compound_seconds'), 120);
});

test('Claude: sessions, helpers, roles and plans', () => {
  const j = json(PR(A, ['--dir', WT_A, '--json']));
  const s = j.sessions as J[];
  assert.deepEqual(s.map((x) => `${x.id} ${x.kind} ${x.role} ${x.plan}`), [
    'S1 session session null',
    'S1.H1 helper gsd-executor 07-02',
    'S1.H1.H1 helper Explore null',
    'S1.H2 helper other null',
    'S2 session session null',
  ]);
  assert.equal(s[1]?.edit_calls, 1);
  const plans = j.plans as J[];
  assert.deepEqual(plans.map((p) => `${p.plan} ${p.helpers} ${p.test_commands} ${p.edit_calls}`), ['07-02 1 1 1']);
  assert.equal(get(j, 'unassigned.helpers'), 2);
});

test('--test-pattern adds launches; an invalid one is a usage error', () => {
  const j = json(PR(A, ['--dir', WT_A, '--json', '--test-pattern', '^make verify']));
  assert.equal(get(j, 'tests.test_commands_total'), 13);
  const bad = PR(A, ['--dir', WT_A, '--test-pattern', '(']);
  assert.equal(bad.status, 64);
});

test('text output keeps to fixed labels', () => {
  const r = PR(A, ['7', '--dir', WT_A]);
  assert.equal(r.status, 0, r.out);
  noSecret(r, 'A text');
  assert.match(r.stdout, /^gsdt-phase-report — phase 7/);
  assert.match(r.stdout, /SESSIONS/);
  assert.match(r.stdout, /MISSING EVIDENCE/);
  assert.doesNotMatch(r.stdout, /model time\s+\d/i);
  assert.doesNotMatch(r.stdout, /%/);
});

// ── World B: gaps, waits and overlaps ───────────────────────────────────────
const B = world('phrep-b-');
const WT_B = path.join(B.work, 'wt', 'phase-3-beta');
{
  const sid = 'sess-b';
  const m = new CL(sid, WT_B);
  m.typed(0, 'go');
  m.bash(1, 't1', 'npm test', { run_in_background: true });
  m.res(1, 't1', { tur: { backgroundTaskId: 'bgT', backgroundOutputPath: '/tmp/t.log' } });
  m.bash(3, 'p1', 'tail /tmp/t.log');
  m.res(5, 'p1');
  m.bash(8, 'p2', 'sleep 30; tail /tmp/t.log'); // a sleep linked to the run by its log
  m.res(12, 'p2');
  m.note(15, 'bgT', 't1');
  m.bash(16, 's1', 'sleep 120'); // a plain sleep: not a test wait
  m.res(18, 's1');
  m.typed(25, 'still there?');
  m.call(26, 'a1', 'Agent', { subagent_type: 'general-purpose', description: 'side job', prompt: 'x', run_in_background: true });
  m.res(26, 'a1', { tur: { status: 'async_launched', agentId: 'hB' } });
  m.say(30);
  m.typed(41, 'next'); // ends a gap while nothing asked a question
  m.call(50, 'q', 'AskUserQuestion', { questions: [] });
  m.res(56, 'q');
  m.say(70);
  m.write(path.join(claudeDir(B.claude, WT_B), `${sid}.jsonl`));
  const h = new CL(sid, WT_B, true, 'hB');
  h.bash(27, 'x', 'ls');
  h.res(28, 'x');
  h.say(40);
  helper(B.claude, WT_B, sid, 'hB', { agentType: 'general-purpose', toolUseId: 'a1' }, h);
}

test('gaps: typed messages, linked waits, sleeps, helpers, questions; overlaps once', () => {
  const r = PR(B, ['--dir', WT_B, '--json']);
  const j = json(r);
  assert.equal(get(j, 'time.wall_seconds'), 4200);
  assert.equal(get(j, 'time.covered_seconds'), 4200);
  assert.equal(get(j, 'time.helper_seconds_summed'), 780);
  assert.equal(get(j, 'time.background_test_run_seconds'), 840);
  assert.equal(get(j, 'time.test_run_seconds'), 840);
  assert.equal(get(j, 'time.poll_seconds'), 360);
  assert.equal(get(j, 'time.test_and_poll_seconds_once'), 840);
  assert.equal(get(j, 'time.question_seconds'), 360);
  assert.deepEqual(get(j, 'time.typed_gap'), { count: 2, seconds: 1080 });
  assert.deepEqual(get(j, 'time.helper_gap'), { count: 1, seconds: 180 }); // [27,30]: the part of [26,30] the helper's span covers
  // main: [1,3] [5,8] [12,15] (a background test ran: no wait is assumed) [26,27] [41,50] [56,70];
  // the helper: [28,40]
  assert.deepEqual(get(j, 'time.unclassified_gap'), { count: 7, seconds: 2640 });
  assert.deepEqual(get(j, 'time.sleep_unlinked'), { count: 1, seconds: 120 });
  assert.equal(get(j, 'tests.test_commands_total'), 1);
  assert.equal(get(j, 'tests.polls_of_running_test'), 2);
});

// ── World C: a real repo, both agents, siblings and an unrelated session ────
const C = world('phrep-c-');
const MAIN_C = path.join(C.work, 'proj');
const WT_C = path.join(C.work, 'proj-worktrees', 'phase-7-alpha');
{
  mkdirSync(MAIN_C, { recursive: true });
  gitOk(C.env, MAIN_C, ['init', '-q', '-b', 'main']);
  writeFileSync(path.join(MAIN_C, 'f'), 'x\n');
  gitOk(C.env, MAIN_C, ['add', 'f']);
  gitOk(C.env, MAIN_C, ['commit', '-qm', 'i']);
  gitOk(C.env, MAIN_C, ['worktree', 'add', '-q', '-b', 'phase-7-alpha', WT_C]);
  gitOk(C.env, MAIN_C, ['branch', 'phase-77-alpha']);

  const root = new CX(`r1-${SECRET}`, WT_C);
  root.typed(0, `$gsdt-flow 7 ${SECRET}`);
  root.exec(1, 'call_1', execCmd('npm test'));
  root.out(2, 'call_1', cell(env({ exit_code: 0 })));
  root.exec(3, 'call_2', `${execCmd('npm test')}\n${execCmd('node --test')}`); // two tests in one call: compound
  root.out(5, 'call_2', cell(env({ exit_code: 0 }), env({ exit_code: 0 })));
  root.exec(6, 'call_3', execCmd('npm test'));
  root.out(6, 'call_3', cell(env({ session_id: 41 }))); // still running
  root.exec(7, 'call_4', 'await tools.write_stdin({session_id: 41, chars: ""});');
  root.out(9, 'call_4', cell(env({ exit_code: 1 })));
  root.exec(10, 'call_5', 'const c = "x"; await tools.exec_command({cmd: `${c} test`});'); // unreadable
  root.out(10, 'call_5', cell(env({ exit_code: 0 })));
  root.fn(11, 'call_6', 'exec_command', { cmd: 'echo npm test' });
  root.out(11, 'call_6', '{"exit_code": 0}', 'function_call_output');
  root.say(12);
  root.write(C.codex);
  const kid = new CX('k1', WT_C, { parent: `r1-${SECRET}`, role: 'worker', start: 2 });
  kid.typed(2, 'Execute .planning/phases/07-alpha/07-01-PLAN.md');
  kid.exec(2, 'call_1', execCmd('npm test')); // the same call id, another thread
  kid.out(3, 'call_1', cell(env({ exit_code: 0 })));
  kid.write(C.codex);

  for (const [id, cwd] of [
    ['sib1', `${WT_C}-beta`],
    ['sib2', path.join(C.work, 'proj-worktrees', 'phase-77-alpha')],
    ['other', path.join(C.work, 'elsewhere')],
  ] as const) {
    const x = new CX(id, cwd);
    x.exec(1, 'c', execCmd('npm test'));
    x.out(2, 'c', '{"exit_code": 0}');
    x.write(C.codex);
  }
  const sibKid = new CX('sibkid', WT_C, { parent: 'sib1' }); // a helper of a sibling, started in this folder
  sibKid.exec(1, 'c', execCmd('npm test'));
  sibKid.write(C.codex);
  writeFileSync(path.join(C.codex, 'sessions', '2026', '12', '01', 'rollout-bad.jsonl'), '{oops\n');

  // the agent switch: Claude worked on the same phase first
  const cl = new CL('claude-c', WT_C);
  cl.bash(-30, 'cb1', 'npm test');
  cl.res(-29, 'cb1');
  cl.write(path.join(claudeDir(C.claude, WT_C), 'claude-c.jsonl'));
  // a sibling whose folder name maps to the same Claude folder (phase-7.alpha → phase-7-alpha)
  const sib = new CL('claude-sib', path.join(C.work, 'proj-worktrees', 'phase-7.alpha'));
  sib.bash(1, 'sb1', 'npm test');
  sib.res(2, 'sb1');
  sib.write(path.join(claudeDir(C.claude, WT_C), 'claude-sib.jsonl'));
  // a session in this folder that records no folder at all: cannot be tied
  const anon = new CL('claude-anon', WT_C);
  anon.lines.push(JSON.stringify({ type: 'user', timestamp: iso(1), message: { role: 'user', content: 'x' } }));
  anon.write(path.join(claudeDir(C.claude, WT_C), 'claude-anon.jsonl'));
}

test('phase number → worktree; both agents; siblings and unrelated sessions stay out', () => {
  const r = PR(C, ['7', '--repo', MAIN_C, '--json']);
  noSecret(r, 'C json');
  const j = json(r);
  assert.equal(get(j, 'scope.from'), 'phase');
  assert.equal(get(j, 'scope.worktree_on_disk'), true);
  assert.deepEqual(j.agents, ['claude', 'codex']);
  assert.deepEqual((j.sessions as J[]).map((s) => `${s.id} ${s.agent} ${s.role} ${s.plan}`), [
    'S1 claude session null',
    'S2 codex session null',
    'S2.H1 codex worker 07-01',
  ]);
  // codex: call_1 + call_3 + the child's call_1 simple, call_2 compound (two); claude: cb1
  assert.equal(get(j, 'tests.test_commands_total'), 6);
  assert.equal(get(j, 'tests.by_agent.codex'), 5);
  assert.equal(get(j, 'tests.by_agent.claude'), 1);
  assert.equal(get(j, 'tests.compound_calls'), 1);
  assert.equal(get(j, 'tests.compound_test_commands'), 2);
  assert.equal(get(j, 'tests.ended_in_call.exit_0'), 2);
  assert.equal(get(j, 'tests.ended_in_call.no_error_flag'), 1);
  assert.equal(get(j, 'tests.background'), 1);
  assert.equal(get(j, 'tests.background_ended'), 1);
  assert.deepEqual(get(j, 'tests.background_end_status'), { completed: 0, failed: 0, killed: 0, exit_0: 0, exit_other: 1, status_hidden_by_pipe: 0, not_shown: 0 });
  assert.equal(get(j, 'tests.polls_of_running_test'), 1);
  assert.equal(get(j, 'missing.commands_unreadable'), 1);
  assert.equal(get(j, 'missing.sessions_not_tied'), 1);
});

test('no phase number: the phase worktree the command runs in', () => {
  const j = json(PR(C, ['--json', '--provider', 'codex'], WT_C));
  assert.equal(get(j, 'phase'), '7');
  assert.equal(get(j, 'tests.test_commands_total'), 5);
  assert.deepEqual(j.agents, ['codex']);
  const t = PR(C, ['--provider', 'claude'], WT_C);
  assert.equal(t.status, 0, t.out);
  noSecret(t, 'C text');
});

test('nothing found: a plain message, and empty JSON', () => {
  const E = world('phrep-e-');
  const gone = path.join(E.work, 'gone', 'phase-9-x');
  const t = PR(E, ['--dir', gone]);
  assert.equal(t.status, 0, t.out);
  assert.match(t.stdout, /no session records/);
  const j = json(PR(E, ['--dir', gone, '--json']));
  assert.deepEqual(j.sessions, []);
  assert.equal(get(j, 'tests.test_commands_total'), 0);
});

test('usage: -h, bad options, bad values', () => {
  const E = world('phrep-u-');
  const h = PR(E, ['-h']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /gsdt-phase-report/);
  for (const args of [['--bogus'], ['abc'], ['7', '8'], ['--provider', 'gemini'], ['--provider', 'custom'], ['--dir'], ['--test-pattern'], ['--repo', path.join(E.work, `no-${SECRET}`)]]) {
    const r = PR(E, args);
    assert.equal(r.status, 64, `${args.join(' ')}: ${r.out}`);
    if (args[0] === '--repo') noSecret(r, 'repo error');
  }
  const notPhase = PR(E, []); // not in a phase worktree, no number
  assert.equal(notPhase.status, 64);
});

// ── World D: what real records do (fix round) ───────────────────────────────
// Helpers dispatched one after another from one parent message start with a copied context
// record timed at the dispatch; a background shell call in a helper often has no tool_result and
// ends with a queued task notification (an attachment); metadata records carry no time by design.
const D = world('phrep-d-');
const WT_D = path.join(D.work, 'wt', 'phase-5-delta');
const WRAPPED = [
  'cd web && pnpm --filter app exec vitest run',
  'CI=1 npx playwright test --project=chromium',
  'pnpm -F api test',
  'npm run test:unit -- --watch=false',
  'yarn workspace web test',
  'yarn jest src',
  'bun test',
  'bunx vitest',
  'pnpm vitest run',
  'npm exec -- mocha',
  'pytest -q tests/',
  'python3 -m pytest',
  'go test ./...',
  'cargo test',
  'flutter test',
  'dotnet test',
  'mvn -q test',
  './gradlew test',
  'node --import tsx --test tests/x.test.ts',
  'npm test 2>&1 | tail -n 50',
];
const NOT_TESTS = [
  'pnpm build && pnpm lint',
  'npm run e2e:server',
  'echo "pnpm test"',
  'grep -rn vitest package.json',
  'npx tsc --noEmit',
  'pnpm run typecheck',
  'cat test.log',
];
{
  const sid = 'sess-d';
  const m = new CL(sid, WT_D);
  m.typed(0, 'go');
  m.calls(1, [
    ['d1', 'Agent', { subagent_type: 'gsd-executor', description: 'Execute plan 05-01', prompt: 'x' }],
    ['d2', 'Agent', { subagent_type: 'gsd-executor', description: 'Execute plan 05-02', prompt: 'x' }],
    ['d3', 'Agent', { subagent_type: 'gsd-executor', description: 'Execute plan 05-03', prompt: 'x' }],
  ]);
  m.res(9, 'd1', { tur: { agentId: 'e1' } });
  m.res(19, 'd2', { tur: { agentId: 'e2' } });
  m.res(29, 'd3', { tur: { agentId: 'e3' } });
  let t = 40;
  for (const [i, c] of [...WRAPPED, ...NOT_TESTS, 'pnpm build && npm test && pnpm test:e2e'].entries()) {
    m.bash(t, `w${i}`, c);
    m.res(t + 0.1, `w${i}`);
    t += 0.2;
  }
  // a background test ended through a queue-operation record of the main session
  m.bash(50, 'mbg', 'npm test', { run_in_background: true });
  m.res(50, 'mbg', { tur: { backgroundTaskId: 'tq' } });
  m.rec(53, { type: 'queue-operation', operation: 'enqueue', content: '<task-notification><task-id>tq</task-id><tool-use-id>mbg</tool-use-id><status>completed</status></task-notification>' });
  m.say(55);
  // metadata with no time by design, and one conversation record that should have one
  m.raw(JSON.stringify({ type: 'ai-title', aiTitle: SECRET }));
  m.raw(JSON.stringify({ type: 'mode', mode: 'x' }));
  m.raw(JSON.stringify({ type: 'user', uuid: 'u-notime', sessionId: sid, cwd: WT_D, message: { role: 'user', content: 'x' } }));
  m.write(path.join(claudeDir(D.claude, WT_D), `${sid}.jsonl`));
  for (const [aid, tool, a, b] of [['e1', 'd1', 1, 9], ['e2', 'd2', 10, 19], ['e3', 'd3', 20, 29]] as const) {
    const h = new CL(sid, WT_D, true, aid);
    h.rec(1, { type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames: [] } }); // copied, timed at the dispatch
    h.rec(a, { type: 'user', message: { role: 'user', content: 'Execute the plan' } });
    if (aid === 'e1') {
      h.bash(2, 'hbg', 'pnpm --filter api exec vitest run', { run_in_background: true }); // no tool_result follows
      h.rec(6, { type: 'attachment', attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task-notification><task-id>tk1</task-id><tool-use-id>hbg</tool-use-id><status>failed</status></task-notification>' } });
    }
    h.say(b);
    helper(D.claude, WT_D, sid, aid, { agentType: 'gsd-executor', toolUseId: tool }, h);
  }
}

test('helpers dispatched from one message each get their own start', () => {
  const j = json(PR(D, ['--dir', WT_D, '--json']));
  assert.equal(get(j, 'phase'), '5'); // from the --dir folder's phase-<N>- name
  const hs = (j.sessions as J[]).filter((s) => s.kind === 'helper');
  assert.deepEqual(hs.map((s) => [s.plan, s.start, s.span_seconds]), [
    ['05-01', iso(1).replace(/\.\d{3}Z$/, 'Z'), 480],
    ['05-02', iso(10).replace(/\.\d{3}Z$/, 'Z'), 540],
    ['05-03', iso(20).replace(/\.\d{3}Z$/, 'Z'), 540],
  ]);
  assert.equal(get(j, 'time.helper_seconds_summed'), 1560);
});

test('background tests end through queued notifications; no-end time is said plainly', () => {
  const r = PR(D, ['--dir', WT_D, '--json']);
  const j = json(r);
  assert.equal(get(j, 'tests.background'), 2);
  assert.equal(get(j, 'tests.background_ended'), 2);
  assert.deepEqual(get(j, 'tests.background_end_status'), { completed: 1, failed: 1, killed: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 0, not_shown: 0 });
  assert.equal(get(j, 'missing.calls_no_result'), 0);
  assert.equal(get(j, 'missing.bad_times'), 1);
  const t = PR(D, ['--dir', WT_D]);
  assert.match(t.stdout, /test commands with no known end \(time NOT in the test total\)\s+0/);
  const a = PR(A, ['--dir', WT_A]);
  assert.match(a.stdout, /test commands with no known end \(time NOT in the test total\)\s+1/);
  assert.match(a.stdout, /background test runs, launch → recorded end \(the test ran; no agent need have waited\)\s+14m/);
});

test('wrapped test runners count; printing or other scripts do not; calls and commands both', () => {
  const j = json(PR(D, ['--dir', WT_D, '--json']));
  // simple: 19 wrapped forms and the two background ones; filtered: the piped one; compound: the
  // chained one (2 commands)
  assert.equal(get(j, 'tests.simple_test_calls'), 21);
  assert.equal(get(j, 'tests.filtered_test_calls'), 1);
  assert.equal(get(j, 'tests.compound_calls'), 1);
  assert.equal(get(j, 'tests.compound_test_commands'), 2);
  assert.equal(get(j, 'tests.test_commands_total'), 24);
  const t = PR(D, ['--dir', WT_D]);
  assert.match(t.stdout, /simple test calls \(the test is the only command\)\s+21/);
  assert.match(t.stdout, /compound calls with a test command\s+1/);
  assert.match(t.stdout, /test commands in compound calls: not known to have run\s+2/);
  assert.doesNotMatch(t.stdout, /Few shell calls run a known test runner/);
});

test('many shell calls and few test launches: one fixed hint', () => {
  const H = world('phrep-h-');
  const wt = path.join(H.work, 'wt', 'phase-6-h');
  const m = new CL('sess-h', wt);
  for (let i = 0; i < 25; i++) {
    m.bash(i, `c${i}`, `./scripts/check-${SECRET}.sh`);
    m.res(i + 0.5, `c${i}`);
  }
  m.write(path.join(claudeDir(H.claude, wt), 'sess-h.jsonl'));
  const r = PR(H, ['--dir', wt]);
  noSecret(r, 'hint');
  assert.match(r.stdout, /a project's own test script is counted only with --test-pattern/);  // also when the hint does not fire, the closing line says what the test total leaves out
  assert.match(r.stdout, /Not measured: model time, and a project's own test script unless --test-pattern names it\./);
  assert.match(r.stdout, /Edit calls are calls of an edit tool, whatever their result/);
});

// ── Second fix round: report less when the records do not prove it ─────────

// R1: a call is a simple test call only when the test is its only real command
test('compound shell calls: counted apart, no outcome, their own time row', () => {
  const W = world('phrep-r1-');
  const wt = path.join(W.work, 'wt', 'phase-4-r1');
  const m = new CL('sess-r1', wt);
  m.typed(0, 'go');
  m.bash(1, 'k1', 'false && npm test'); // never ran
  m.res(2, 'k1');
  m.bash(3, 'k2', 'npm test; echo done'); // the status is echo's
  m.res(5, 'k2');
  m.bash(6, 'k3', 'npm test | tail -5'); // the status is tail's: filtered, status hidden
  m.res(7, 'k3');
  m.bash(8, 'k4', 'sleep 120; npm test'); // two minutes of sleep
  m.res(12, 'k4');
  m.bash(13, 'k5', `cd ${SECRET} && CI=1 npm test`); // simple
  m.res(14, 'k5', { err: true });
  m.call(15, 'e1', 'Edit', { file_path: `/x/${SECRET}`, old_string: 'a', new_string: 'b' }); // R7: a failed edit
  m.res(15.5, 'e1', { err: true });
  m.write(path.join(claudeDir(W.claude, wt), 'sess-r1.jsonl'));
  const j = json(PR(W, ['--dir', wt, '--json']));
  assert.equal(get(j, 'tests.simple_test_calls'), 1);
  assert.equal(get(j, 'tests.filtered_test_calls'), 1);
  assert.equal(get(j, 'tests.compound_calls'), 3);
  assert.equal(get(j, 'tests.compound_test_commands'), 3);
  assert.deepEqual(get(j, 'tests.ended_in_call'), { no_error_flag: 0, error_flag: 1, interrupted: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 1, not_shown: 0 });
  assert.equal(get(j, 'time.test_run_seconds'), 120);
  assert.equal(get(j, 'time.compound_seconds'), 420);
  // R7: an edit call is counted as a call, whatever its result, and named so
  assert.equal((j.sessions as J[])[0]?.edit_calls, 1);
  const t = PR(W, ['--dir', wt]);
  noSecret(t, 'r1');
  assert.match(t.stdout, /compound calls that include a test command \(may include other work\)\s+7m/);
  assert.match(t.stdout, /test commands in compound calls: not known to have run\s+3/);
  assert.match(t.stdout, /ended in the call, Claude \(no exit code is recorded\)\s+no error flag 0, error flag 1, interrupted 0/);
  assert.match(t.stdout, /EDIT CALLS/);
  assert.doesNotMatch(t.stdout, /passed|recorded writes/);
});

function codexWorld(prefix: string, build: (root: CX, home: string, wt: string) => void): { j: J; r: Run } {
  const W = world(prefix);
  const wt = path.join(W.work, 'wt', 'phase-4-cx');
  const root = new CX(`root-${SECRET}`, wt);
  root.typed(0, 'go');
  build(root, W.codex, wt);
  root.write(W.codex);
  const r = PR(W, ['--dir', wt, '--json']);
  noSecret(r, prefix);
  return { j: json(r), r };
}

// R2: each call's argument within its own parentheses; comments and argv elements are no commands
test('Codex cells: a dynamic call then a literal one, a comment, a quoted argv', () => {
  const dyn = codexWorld('phrep-r2a-', (x) => {
    x.exec(1, 'c1', 'const o = {cmd: "ls"};\nawait tools.exec_command(o);\nawait tools.exec_command({cmd: "npm test"});');
    x.out(2, 'c1', cell(env({ exit_code: 0 }), env({ exit_code: 0 })));
  });
  assert.equal(get(dyn.j, 'tests.by_agent.codex'), 1);
  assert.equal(get(dyn.j, 'tests.compound_test_commands'), 1); // a cell with an unreadable call is no simple call
  assert.equal(get(dyn.j, 'missing.commands_unreadable'), 1);
  const comment = codexWorld('phrep-r2b-', (x) => {
    x.exec(1, 'c1', `// tools.exec_command({cmd: "npm test"})\n/* exec_command({cmd: "npm test"}) */\nconst s = 'exec_command({cmd: "npm test"})';\nawait tools.exec_command({cmd: "tail -n 5 /tmp/x.log"});`);
    x.out(2, 'c1', cell(env({ exit_code: 0 })));
  });
  assert.equal(get(comment.j, 'tests.by_agent.codex'), 0);
  assert.equal(get(comment.j, 'missing.commands_unreadable'), 0);
  const argv = codexWorld('phrep-r2c-', (x) => {
    x.fn(1, 'c1', 'shell', { command: ['echo', 'x; npm test'] });
    x.out(2, 'c1', JSON.stringify({ output: '', metadata: { exit_code: 0 } }), 'function_call_output');
    x.fn(3, 'c2', 'shell', { command: ['npm', 'test'] }); // an argv that is a test
    x.out(4, 'c2', JSON.stringify({ output: '', metadata: { exit_code: 3 } }), 'function_call_output');
  });
  assert.equal(get(argv.j, 'tests.by_agent.codex'), 1);
  assert.equal(get(argv.j, 'tests.ended_in_call.exit_other'), 1);
});

// R3: status only from the tool's own envelope; one link per job
test('Codex results: printed status text is no status; two jobs of one cell end apart', () => {
  const { j } = codexWorld('phrep-r3-', (x) => {
    x.exec(1, 'c1', execCmd('npm test'));
    // the command printed status-like text; the envelope says it still runs
    x.out(2, 'c1', cell('{"exit_code": 0}', 'Process exited with code 0', env({ session_id: 55, output: '"exit_code":0 Process exited with code 0' })));
    x.exec(10, 'c2', `${execCmd('npm test')}\n${execCmd('npm test')}`);
    x.out(10, 'c2', cell(env({ session_id: 61 }), env({ session_id: 62 })));
    x.fn(12, 'p1', 'write_stdin', { session_id: 62, chars: '' });
    x.out(13, 'p1', env({ exit_code: 0 }), 'function_call_output');
    x.fn(14, 'p2', 'write_stdin', { session_id: 61, chars: '' });
    x.out(15, 'p2', env({ session_id: 61 }), 'function_call_output'); // still running
    x.fn(18, 'p3', 'write_stdin', { session_id: 61, chars: '' });
    x.out(19, 'p3', env({ exit_code: 1 }), 'function_call_output');
    x.fn(20, 'p4', 'write_stdin', { session_id: 62, chars: '' }); // after its end: no poll of a running job
    x.out(20.5, 'p4', env({ exit_code: 0 }), 'function_call_output');
  });
  assert.equal(get(j, 'tests.simple_test_calls'), 1);
  assert.equal(get(j, 'tests.background'), 1);
  assert.equal(get(j, 'tests.background_ended'), 0);
  assert.equal(get(j, 'tests.no_known_end'), 1);
  assert.equal(get(j, 'tests.ended_in_call.exit_0'), 0);
  assert.equal(get(j, 'tests.compound_test_commands'), 2);
  assert.equal(get(j, 'time.compound_seconds'), 540); // [10, 19]: job 62 ended at 13, job 61 at 19
  assert.equal(get(j, 'missing.results_unlinked'), 1); // p4
});

// R4: a poll reads a running job; helper gaps only where a helper worked
test('polls and gaps: naming a log after the end is no poll; a helper covers only its own minute', () => {
  const W = world('phrep-r4-');
  const wt = path.join(W.work, 'wt', 'phase-4-r4');
  const m = new CL('sess-r4', wt);
  m.typed(0, 'go');
  m.bash(1, 't1', 'npm test', { run_in_background: true });
  m.res(1, 't1', { tur: { backgroundTaskId: 'bgR', backgroundOutputPath: '/tmp/r4.log' } });
  m.bash(2, 'p1', 'echo /tmp/r4.log'); // names the log, reads nothing
  m.res(2.5, 'p1');
  m.bash(3, 'p2', 'wc -l /tmp/r4.log'); // reads it while the test runs
  m.res(3.5, 'p2');
  m.note(5, 'bgR', 't1');
  m.bash(6, 'p3', 'cat /tmp/r4.log'); // reads it after the end
  m.res(6.5, 'p3');
  m.call(7, 'a1', 'Agent', { subagent_type: 'general-purpose', description: 'x', prompt: 'x', run_in_background: true });
  m.res(7, 'a1', { tur: { status: 'async_launched', agentId: 'hR' } });
  m.say(17); // a ten-minute gap
  m.write(path.join(claudeDir(W.claude, wt), 'sess-r4.jsonl'));
  const h = new CL('sess-r4', wt, true, 'hR');
  h.say(8);
  h.say(9); // the helper worked for one minute of it
  helper(W.claude, wt, 'sess-r4', 'hR', { agentType: 'general-purpose', toolUseId: 'a1' }, h);
  const j = json(PR(W, ['--dir', wt, '--json']));
  assert.equal(get(j, 'tests.polls_of_running_test'), 1);
  assert.equal(get(j, 'time.background_test_run_seconds'), 240);
  assert.equal(get(j, 'time.poll_seconds'), 30);
  assert.deepEqual(get(j, 'time.helper_gap'), { count: 1, seconds: 60 });
  assert.deepEqual(get(j, 'time.unclassified_gap'), { count: 3, seconds: 630 }); // [3.5,5] [7,8] [9,17]
});

// R5: each Codex file is checked on its own first line before it is read
test('Codex: a second file with the same session id and another folder is not read', () => {
  const { j } = codexWorld('phrep-r5-', (x, home) => {
    x.exec(1, 'c1', execCmd('npm test'));
    x.out(2, 'c1', cell(env({ exit_code: 0 })));
    const other = new CX(`root-${SECRET}`, path.join(path.dirname(home), `elsewhere-${SECRET}`));
    other.exec(5, 'o1', execCmd('npm test'));
    other.exec(6, 'o2', execCmd('npm test'));
    other.write(home, '-b');
  });
  assert.equal(get(j, 'tests.by_agent.codex'), 1);
  assert.equal(get(j, 'missing.logs_conflicting'), 1);
});

// R7: a spawn with no child thread is a helper with no log
test('Codex: a spawn_agent call with no child thread counts as a helper with no log', () => {
  const { j } = codexWorld('phrep-r7-', (x) => {
    x.fn(1, 's1', 'spawn_agent', { message: SECRET });
    x.out(2, 's1', JSON.stringify({ agent_id: SECRET }), 'function_call_output');
  });
  assert.equal(get(j, 'missing.helpers_not_found'), 1);
});

// R6: the CLI never mislabels a phase or guesses a folder, and its errors echo nothing
test('usage: a phase that contradicts --dir, a branch with no worktree, errors that echo nothing', () => {
  const E = world('phrep-r6-');
  const r = PR(E, ['7', '--dir', path.join(E.work, 'phase-8-demo')]);
  assert.equal(r.status, 64, r.out);
  assert.match(r.stderr, /--dir/);
  assert.equal(PR(E, ['08', '--dir', path.join(E.work, 'phase-8-demo')]).status, 0);
  const nb = PR(C, ['77', '--repo', MAIN_C]); // phase-77-alpha: a branch with no worktree
  assert.equal(nb.status, 64, nb.out);
  assert.match(nb.stderr, /pass --dir/);
  for (const json of [[], ['--json']]) {
    const bad = PR(E, ['--dir', path.join(E.work, 'phase-8-demo'), ...json, '--test-pattern', `(${SECRET}`]);
    assert.equal(bad.status, 64);
    assert.match(bad.stderr, /--test-pattern/);
    noSecret(bad, 'bad pattern');
    const unk = PR(E, [...json, `--${SECRET}`]);
    assert.equal(unk.status, 64);
    assert.match(unk.stderr, /unknown option/);
    noSecret(unk, 'unknown option');
  }
});

// ── Third round: a test piped only to output filters ran; its status is hidden ──
test('filtered test calls: run proven, time counted, status hidden by the pipe', () => {
  const W = world('phrep-f-');
  const wt = path.join(W.work, 'wt', 'phase-4-f');
  const m = new CL('sess-f', wt);
  m.typed(0, 'go');
  m.bash(1, 'f1', `cd ${SECRET} && npm test 2>&1 | tail -n 40`); // filtered
  m.res(3, 'f1');
  m.bash(4, 'f2', 'npm test | tee log.txt | grep -c fail'); // filtered
  m.res(5, 'f2', { err: true }); // grep's status, not the test's
  m.bash(6, 'f3', 'npm test | xargs rm'); // xargs is no output filter: compound
  m.res(7, 'f3');
  m.bash(8, 'f4', 'npm test | tail -5; echo done'); // another command after it: compound
  m.res(9, 'f4');
  m.bash(10, 'f5', 'npm test > out.log 2>&1'); // a redirection is no pipe: simple, its own status
  m.res(11, 'f5', { err: true });
  m.bash(12, 'f6', `cd ${SECRET} && npm test 2>&1 | tail -n 40`, { run_in_background: true });
  m.res(12, 'f6', { tur: { backgroundTaskId: 'bgF', backgroundOutputPath: '/tmp/f.log' } });
  m.note(20, 'bgF', 'f6');
  m.write(path.join(claudeDir(W.claude, wt), 'sess-f.jsonl'));
  const j = json(PR(W, ['--dir', wt, '--json']));
  assert.equal(get(j, 'tests.simple_test_calls'), 1);
  assert.equal(get(j, 'tests.filtered_test_calls'), 3);
  assert.equal(get(j, 'tests.compound_calls'), 2);
  assert.equal(get(j, 'tests.compound_test_commands'), 2);
  assert.equal(get(j, 'tests.test_commands_total'), 6);
  assert.deepEqual(get(j, 'tests.ended_in_call'), { no_error_flag: 0, error_flag: 1, interrupted: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 2, not_shown: 0 });
  assert.equal(get(j, 'tests.background'), 1);
  assert.equal(get(j, 'tests.background_ended'), 1);
  assert.deepEqual(get(j, 'tests.background_end_status'), { completed: 0, failed: 0, killed: 0, exit_0: 0, exit_other: 0, status_hidden_by_pipe: 1, not_shown: 0 });
  assert.equal(get(j, 'time.test_run_seconds'), 720); // [1,3] [4,5] [10,11] [12,20]
  assert.equal(get(j, 'time.compound_seconds'), 120); // [6,7] [8,9]
  const t = PR(W, ['--dir', wt]);
  noSecret(t, 'filtered');
  assert.match(t.stdout, /simple test calls \(the test is the only command\)\s+1/);
  assert.match(t.stdout, /filtered test calls \(one test piped only to output filters\)\s+3/);
  assert.match(t.stdout, /compound calls with a test command\s+2/);
  assert.match(t.stdout, /ended in the call, status hidden by a pipe\s+2/);
});
