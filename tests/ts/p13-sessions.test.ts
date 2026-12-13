// Session notes (src/sessions.ts) and gsdt-list's "in flight" section (renderFlight, buildFlight in
// src/commands/list.ts): what each hook event writes, what a reader shows, and the section's text.
// Every note lives in a throwaway folder (XDG_CONFIG_HOME), never in the real ~/.config.
// Run: node --test tests/ts/p13-sessions.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildFlight, renderFlight, type Flight } from '../../src/commands/list.ts';
import { ago, codexWindowArgs, lastLine, payloadProvider, psRows, readSessions, recordHook, removeNote, sessionsDir, yourTurn } from '../../src/sessions.ts';
import { WIN, normalizePath } from '../../src/spawn.ts';
import { tmp } from './helpers.ts';

const PKG = path.resolve(import.meta.dirname, '../..');
const T0 = 1_800_000_000_000;
const MIN = 60_000;

function repo(name: string, conf: string): string {
  const R = `${tmp()}/${name}`;
  mkdirSync(R, { recursive: true });
  spawnSync('git', ['init', '-q', '-b', 'main', R]);
  if (conf !== '') writeFileSync(`${R}/.gsd.conf`, conf);
  return R;
}
/** an env whose notes folder is a new throwaway one; pid = the "Claude" of these sessions */
const envWith = (pid: string): NodeJS.ProcessEnv => ({ XDG_CONFIG_HOME: `${tmp()}/config`, CLAUDE_PID: pid });
const ME = String(process.pid);

test('lastLine: the question when there is one, else the last line; markdown dropped; cut short', () => {
  assert.equal(lastLine('Done.\n\n**Which one, 1 or 2?**\n\n1. **a** (recommended)\n2. b\n'), 'Which one, 1 or 2?');
  assert.equal(lastLine('I fixed it.\n\nAll `tests` pass.\n'), 'All tests pass.');
  assert.equal(lastLine('Details at https://example.test/?id=1\nAll tests passed.'), 'All tests passed.');
  assert.equal(lastLine('Is it?\n' + 'x\n'.repeat(20)), 'x', 'a question far above the end is not the wait');
  assert.equal(lastLine(''), '');
  assert.equal(lastLine('  \n\n'), '');
  const long = lastLine(`${'word '.repeat(80)}?`);
  assert.equal(Array.from(long).length, 160);
  assert.ok(long.endsWith('…'));
});

test('ago', () => {
  assert.deepEqual([0, 59_000, MIN, 59 * MIN, 60 * MIN, 47 * 60 * MIN, 48 * 60 * MIN, -5].map(ago), ['now', 'now', '1m', '59m', '1h', '47h', '2d', 'now']);
});

test('recordHook: a turn starts, ends, asks, and the session closes', () => {
  const R = repo('shop', 'base = main\n');
  const env = envWith(ME);
  const ev = (event: string, more: Record<string, unknown> = {}, at = T0) => recordHook({ hook_event_name: event, session_id: 'abc-1', cwd: R, ...more }, '/', env, at);
  const a = ev('UserPromptSubmit', { session_title: 'shop-4-more', transcript_path: '/nowhere/t.jsonl' });
  assert.deepEqual(
    [a?.state, a?.title, a?.since, a?.last, a?.pid, a?.main, a?.top, a?.transcript],
    ['working', 'shop-4-more', T0, '', process.pid, normalizePath(R), normalizePath(R), '/nowhere/t.jsonl'],
  );
  // a second prompt in the same turn keeps "since"
  assert.equal(ev('UserPromptSubmit', {}, T0 + MIN)?.since, T0);
  const b = ev('Stop', { last_assistant_message: 'Built.\n\nShall I merge it?', background_tasks: [] }, T0 + 2 * MIN);
  assert.deepEqual([b?.state, b?.since, b?.last, b?.title], ['waiting', T0 + 2 * MIN, 'Shall I merge it?', 'shop-4-more']);
  assert.ok(b !== null && yourTurn(b));
  // "Claude is waiting for your input" a minute later says nothing new
  assert.equal(ev('Notification', { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' }, T0 + 3 * MIN), null);
  assert.equal(readSessions(R, env, T0 + 3 * MIN)[0]?.last, 'Shall I merge it?');
  // the user answers; the next turn ends with background work still running
  ev('UserPromptSubmit', {}, T0 + 10 * MIN);
  const c = ev('Stop', { last_assistant_message: 'Tests are running.', background_tasks: [{ id: 'x' }] }, T0 + 11 * MIN);
  assert.equal(c?.state, 'background');
  assert.ok(c !== null && !yourTurn(c));
  assert.equal(ev('Notification', { notification_type: 'idle_prompt' }, T0 + 12 * MIN), null);
  // A normal Stop leaves the session open without asking the user to act.
  const idle = ev('Stop', { last_assistant_message: 'All tests passed.' }, T0 + 13 * MIN);
  assert.ok(idle !== null && !yourTurn(idle));
  assert.equal(idle.state, 'idle');
  // a question box, then its dialog's notification: one wait, the question kept
  ev('UserPromptSubmit', {}, T0 + 20 * MIN);
  const q = ev('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'One phase or two?' }] } }, T0 + 21 * MIN);
  assert.deepEqual([q?.state, q?.last], ['asking', 'One phase or two?']);
  const q2 = ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission' }, T0 + 21 * MIN + 2000);
  assert.deepEqual([q2?.state, q2?.last, q2?.since], ['asking', 'One phase or two?', T0 + 21 * MIN]);
  assert.equal(ev('PreToolUse', { tool_name: 'Bash' }, T0 + 22 * MIN), null);
  assert.equal(ev('Notification', { notification_type: 'agent_completed' }, T0 + 22 * MIN), null);
  assert.equal(ev('SessionStart', {}, T0 + 22 * MIN), null);
  // a permission prompt mid-turn
  ev('UserPromptSubmit', {}, T0 + 30 * MIN);
  assert.deepEqual(
    ((n) => [n?.state, n?.last])(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }, T0 + 31 * MIN)),
    ['asking', 'Claude needs your permission to use Bash'],
  );
  assert.equal(readdirSync(sessionsDir(env)).length, 1);
  assert.equal(ev('SessionEnd', { reason: 'other' }, T0 + 40 * MIN), null);
  assert.deepEqual(readdirSync(sessionsDir(env)), []);
  assert.deepEqual(readSessions(R, env, T0 + 40 * MIN), []);
});

test('background work stays visible until the last tracked helper exits', () => {
  const R = repo('helpers', 'base = main\n');
  const env = envWith(ME);
  const ev = (event: string, more: Record<string, unknown>, at: number) =>
    recordHook({ hook_event_name: event, session_id: 'parent', cwd: R, ...more }, '/', env, at);
  ev('Stop', {
    last_assistant_message: 'The helpers are running.',
    background_tasks: [{ id: 'a', type: 'subagent' }, { id: 'b', type: 'subagent' }],
  }, T0);
  // A notice without a task ID cannot say which tracked task finished.
  assert.equal(ev('Notification', { notification_type: 'agent_completed' }, T0 + MIN), null);
  assert.equal(ev('SubagentStop', { agent_id: 'unrelated' }, T0 + 2 * MIN), null);
  const stale = readSessions(R, env, T0 + 60 * MIN)[0];
  assert.deepEqual([stale?.state, stale?.updated], ['unknown', T0]);
  const one = ev('SubagentStop', { agent_id: 'a' }, T0 + 3 * MIN);
  assert.deepEqual([one?.state, one?.since, one?.updated, one?.backgroundTaskIds], ['background', T0, T0 + 3 * MIN, ['b']]);
  assert.equal(ev('SubagentStop', { agent_id: 'a' }, T0 + 4 * MIN), null);
  ev('SubagentStop', { agent_id: 'b' }, T0 + 5 * MIN);
  const after = readSessions(R, env, T0 + 60 * MIN)[0];
  assert.deepEqual([after?.state, after?.last, after?.updated], ['idle', 'Background work ended.', T0 + 5 * MIN]);
  assert.ok(after !== undefined && !yourTurn(after));
  // A completion for tasks reported without IDs makes activity uncertain.
  ev('Stop', { background_tasks: [{}] }, T0 + 10 * MIN);
  assert.equal(ev('Notification', { notification_type: 'agent_completed' }, T0 + 11 * MIN)?.state, 'unknown');
});

test('recordHook: nothing outside a set-up repo, nothing without a session id, a hostile id is made safe', () => {
  const env = envWith(ME);
  const plain = repo('plain', '');
  const trackerOnly = repo('tonly', 'tracker = clickup\n');
  const R = repo('proj', 'base = main\n');
  assert.equal(recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: plain }, '/', env, T0), null);
  assert.equal(recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: trackerOnly }, '/', env, T0), null);
  assert.equal(recordHook({ hook_event_name: 'UserPromptSubmit', cwd: R }, '/', env, T0), null);
  assert.equal(recordHook('nonsense', R, env, T0), null);
  assert.equal(recordHook(null, R, env, T0), null);
  assert.ok(!existsSync(sessionsDir(env)));
  const n = recordHook({ hook_event_name: 'UserPromptSubmit', session_id: '../../x y', cwd: R }, '/', env, T0);
  assert.equal(n?.id, 'xy');
  assert.deepEqual(readdirSync(sessionsDir(env)), ['xy.json']);
  // the cwd falls back to the hook's own folder
  assert.equal(recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 'f' }, R, env, T0)?.main, normalizePath(R));
});

test('readSessions: one repo only, a dead session is skipped, then forgotten; no pid = shown for 3 days', () => {
  const R = repo('one', 'base = main\n');
  const R2 = repo('two', 'base = main\n');
  const env = envWith(ME);
  const dead = { ...env, CLAUDE_PID: '2147483646' };
  const nopid = { ...env, CLAUDE_PID: '' };
  const put = (id: string, cwd: string, e: NodeJS.ProcessEnv, at: number) => recordHook({ hook_event_name: 'Stop', session_id: id, cwd, last_assistant_message: id }, '/', e, at);
  put('late', R, env, T0 + 5 * MIN);
  put('early', R, env, T0);
  put('else', R2, env, T0);
  put('gone', R, dead, T0);
  put('unknown', R, nopid, T0);
  const ids = (repoDir: string, at: number) => readSessions(repoDir, env, at).map((n) => n.id);
  assert.deepEqual(ids(R, T0 + 6 * MIN), ['early', 'unknown', 'late'], 'oldest wait first; the dead one skipped');
  assert.deepEqual(ids(R2, T0 + 6 * MIN), ['else']);
  assert.deepEqual(ids(R, T0 + 4 * 24 * 60 * MIN), ['early', 'late'], 'no pid and 4 days old: not shown');
  assert.deepEqual(ids(`${R}-nope`, T0), []);
  assert.ok(existsSync(`${sessionsDir(env)}/gone.json`), 'a reader removes nothing');
  // the next turn of any session forgets the dead one
  recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 'late', cwd: R }, '/', env, T0 + 7 * MIN);
  assert.ok(!existsSync(`${sessionsDir(env)}/gone.json`));
  assert.ok(existsSync(`${sessionsDir(env)}/early.json`));
  // a note that is not JSON is skipped
  writeFileSync(`${sessionsDir(env)}/bad.json`, '{nope');
  assert.deepEqual(ids(R, T0 + 8 * MIN), ['early', 'unknown', 'late']);
  assert.deepEqual(readSessions(R, { XDG_CONFIG_HOME: `${tmp()}/none` }, T0), []);
});

test('Codex: which agent sent it; each event writes the note; null transcript; the pid is the hook parent', () => {
  // Codex gives a hook no CLAUDE_* variable; its payloads carry turn_id / model
  assert.equal(payloadProvider({ turn_id: 't', model: 'gpt-5' }, {}), 'codex');
  assert.equal(payloadProvider({ model: 'gpt-5' }, {}), 'codex');
  assert.equal(payloadProvider({ turn_id: 't' }, { CLAUDE_PROJECT_DIR: '/x' }), 'claude');
  assert.equal(payloadProvider({ model: 'opus' }, { CLAUDE_PID: '5' }), 'claude');
  assert.equal(payloadProvider({}, {}), 'claude', 'no sign of Codex: Claude, as before');
  const R = repo('cdx', 'base = main\n');
  // the process list is a stub with one Codex window (never the machine's own: a real window may run, or not)
  const ps = `${tmp()}/ps.txt`;
  writeFileSync(ps, `${process.pid} node test\n4242 codex\n`);
  const env: NodeJS.ProcessEnv = { XDG_CONFIG_HOME: `${tmp()}/config`, GSD_PS_STUB: ps };
  const base = { session_id: 'cx-1', cwd: R, transcript_path: null, model: 'gpt-5', permission_mode: 'default' };
  const ev = (event: string, more: Record<string, unknown>, at: number, ppid = process.pid) => recordHook({ hook_event_name: event, ...base, ...more }, '/', env, at, ppid);
  const a = ev('UserPromptSubmit', { turn_id: 't1', prompt: '$gsdt-flow 3' }, T0);
  assert.deepEqual([a?.state, a?.provider, a?.pid, a?.transcript], ['working', 'codex', process.pid, '']);
  const b = ev('PermissionRequest', { turn_id: 't1', tool_name: 'Bash', tool_input: { command: 'git push' } }, T0 + MIN);
  assert.deepEqual([b?.state, b?.last, b?.provider], ['asking', 'asks to run: git push', 'codex']);
  assert.equal(ev('PermissionRequest', { turn_id: 't1' }, T0 + MIN)?.last, 'asks for your approval');
  const c = ev('Stop', { turn_id: 't1', stop_hook_active: false, last_assistant_message: 'Pushed.\n\nMerge now?' }, T0 + 2 * MIN);
  assert.deepEqual([c?.state, c?.last, c?.provider], ['waiting', 'Merge now?', 'codex']);
  // readSessions shows it, marked codex; a dead parent hides it
  assert.deepEqual(readSessions(R, env, T0 + 3 * MIN).map((n) => [n.id, n.provider, n.state]), [['cx-1', 'codex', 'waiting']]);
  // an orphaned hook (parent 1) keeps the pid it had
  assert.equal(ev('UserPromptSubmit', { turn_id: 't2' }, T0 + 4 * MIN, 1)?.pid, process.pid);
  // a fresh session whose hook has no usable parent: no pid, shown for 3 days only
  const d = recordHook({ hook_event_name: 'Stop', ...base, session_id: 'cx-2', turn_id: 't', last_assistant_message: 'ok' }, '/', env, T0, 1);
  assert.equal(d?.pid, 0);
  assert.ok(readSessions(R, env, T0 + 5 * MIN).some((n) => n.id === 'cx-2'));
  assert.ok(!readSessions(R, env, T0 + 4 * 24 * 60 * MIN).some((n) => n.id === 'cx-2'));
  const dead = recordHook({ hook_event_name: 'Stop', ...base, session_id: 'cx-3', turn_id: 't', last_assistant_message: 'ok' }, '/', env, T0, 2147483646);
  assert.equal(dead?.pid, 2147483646);
  assert.ok(!readSessions(R, env, T0 + 5 * MIN).some((n) => n.id === 'cx-3'), 'its Codex is gone');
  // SessionEnd (no model, no permission_mode) removes it
  assert.equal(recordHook({ hook_event_name: 'SessionEnd', session_id: 'cx-1', cwd: R, transcript_path: null, reason: 'other' }, '/', env, T0 + 6 * MIN), null);
  assert.ok(!existsSync(`${sessionsDir(env)}/cx-1.json`));
  // a note written before the field reads as a Claude session
  writeFileSync(`${sessionsDir(env)}/old.json`, JSON.stringify({ id: 'old', main: normalizePath(R), state: 'waiting', since: T0, updated: T0, pid: 0 }));
  assert.equal(readSessions(R, env, T0 + MIN).find((n) => n.id === 'old')?.provider, 'claude');
});

test('Codex: the pid is the window, never the shared daemon; a note with no pid shows only while a Codex window runs', { skip: WIN ? 'no ps on Windows: no pid, the 3-day rule' : false }, () => {
  const R = repo('cdxd', 'base = main\n');
  const ps = `${tmp()}/ps.txt`;
  const daemon = '/Users/x/.codex/packages/app-server-daemon/releases/0.177.3/bin/codex app-server --listen unix:// --managed-daemon';
  writeFileSync(ps, `${process.pid} ${daemon}\n`);
  const env: NodeJS.ProcessEnv = { XDG_CONFIG_HOME: `${tmp()}/config`, GSD_PS_STUB: ps };
  const base = { cwd: R, transcript_path: null, model: 'gpt-5', turn_id: 't' };
  const ev = (id: string, event: string, at: number, ppid: number) => recordHook({ hook_event_name: event, session_id: id, ...base }, '/', env, at, ppid);
  // the hook's parent is the daemon: no pid
  assert.equal(ev('cx-d', 'UserPromptSubmit', T0, process.pid)?.pid, 0);
  // the hook's parent is the window itself (codex -c …): its pid
  writeFileSync(ps, `${process.pid} codex -c model_auto_compact_token_limit=200000 $gsdt-flow 3\n`);
  assert.equal(ev('cx-w', 'UserPromptSubmit', T0, process.pid)?.pid, process.pid);
  // a note that holds a pid keeps it, whatever ps says later
  writeFileSync(ps, `${process.pid} ${daemon}\n`);
  assert.equal(ev('cx-w', 'Stop', T0 + MIN, process.pid)?.pid, process.pid);
  // no ps (the stub file is gone): the parent, as before
  assert.equal(recordHook({ hook_event_name: 'Stop', session_id: 'cx-n', ...base }, '/', { ...env, GSD_PS_STUB: `${tmp()}/none` }, T0, process.pid)?.pid, process.pid);
  const shown = (stub: string) => readSessions(R, { ...env, GSD_PS_STUB: stub }, T0 + 2 * MIN).map((n) => n.id);
  // no Codex window runs (only the daemon and a non-interactive run): the pid-less note is hidden, not deleted
  writeFileSync(ps, `1 ${daemon}\n2 /opt/bin/codex exec --ephemeral -s read-only -\n3 node /usr/local/bin/codex app-server\n`);
  assert.deepEqual(shown(ps), ['cx-n', 'cx-w']);
  assert.ok(existsSync(`${sessionsDir(env)}/cx-d.json`));
  // A window runs, but it cannot confirm that the daemon's session is still working.
  writeFileSync(ps, `1 ${daemon}\n77 codex\n`);
  assert.deepEqual(shown(ps), ['cx-d', 'cx-n', 'cx-w']);
  assert.deepEqual(readSessions(R, env, T0 + 60 * MIN).filter((n) => n.id === 'cx-d').map((n) => [n.state, n.updated]), [['unknown', T0]]);
  // ps cannot tell: the 3-day rule
  assert.deepEqual(shown(`${tmp()}/none`), ['cx-d', 'cx-n', 'cx-w']);
  assert.ok(!readSessions(R, { ...env, GSD_PS_STUB: `${tmp()}/none` }, T0 + 4 * 24 * 60 * MIN).some((n) => n.id === 'cx-d'));
  // what a window is
  assert.deepEqual(['codex', '/a/b/codex -m x hi', 'codex resume', '/x/codex app-server', 'codex exec -', 'codex mcp', 'codex sandbox x', 'codex login', 'codex exec-server', 'node codex', 'codexx'].map(codexWindowArgs), [true, true, true, false, false, false, false, false, false, false, false]);
  // psRows reads the stub: one pid, or all
  writeFileSync(ps, `  5 a b\n6 c\n`);
  assert.deepEqual(psRows({ GSD_PS_STUB: ps }), [[5, 'a b'], [6, 'c']]);
  assert.deepEqual(psRows({ GSD_PS_STUB: ps }, 6), [[6, 'c']]);
  // removeNote: the launcher's remover
  removeNote('cx-d', env);
  assert.ok(!existsSync(`${sessionsDir(env)}/cx-d.json`));
  removeNote('../nope', env);
});

test('readSessions: a prompt that was answered (the transcript moved on) reads as working', () => {
  const R = repo('ans', 'base = main\n');
  const env = envWith(ME);
  const tr = `${tmp()}/t.jsonl`;
  writeFileSync(tr, '{}\n');
  const at = (ms: number) => utimesSync(tr, new Date(ms), new Date(ms));
  at(T0);
  recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 'p', cwd: R, transcript_path: tr }, '/', env, T0);
  recordHook({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'needs you', session_id: 'p', cwd: R }, '/', env, T0 + MIN);
  assert.deepEqual(readSessions(R, env, T0 + 2 * MIN).map((n) => [n.state, n.last]), [['asking', 'needs you']]);
  at(T0 + 5 * MIN); // the tool ran after the user said yes
  const n = readSessions(R, env, T0 + 6 * MIN)[0];
  assert.deepEqual([n?.state, n?.since, n?.last], ['working', T0 + 5 * MIN, '']);
  // …and asks again: a new wait, timed from now
  const again = recordHook({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'needs you again', session_id: 'p', cwd: R }, '/', env, T0 + 9 * MIN);
  assert.deepEqual([again?.state, again?.since, again?.last], ['asking', T0 + 9 * MIN, 'needs you again']);
});

test('renderFlight: marks, next step, age, name, what it last said; nothing in flight = no section', () => {
  const now = T0 + 60 * MIN;
  const f: Flight = {
    now,
    rows: [
      { branch: 'phase-55-arduino', next: 'layout', sessions: [] },
      { branch: 'phase-64-resume', next: 'execute', sessions: [{ state: 'working', since: now - 3 * MIN, title: 'shop-64-resume', last: '' }] },
      {
        branch: 'phase-65-help',
        next: 'layout',
        sessions: [
          { state: 'waiting', since: now - 20 * MIN, title: 'shop-65-help', last: 'Which look for the help panel?' },
          { state: 'background', since: now - MIN, title: '', last: 'Tests are running.' },
        ],
      },
      { branch: 'batch-2026-12-04-fix-a', next: '', sessions: [{ state: 'asking', since: now, title: 'batch-2026-12-04-fix-a', last: 'Claude needs your permission to use Bash' }] },
    ],
    others: [
      { where: 'main checkout', state: 'waiting', since: now - 3 * 60 * MIN, title: 'lab-planning', last: `${'long '.repeat(40)}?` },
      { where: 'hvac-poc', state: 'working', since: now - 2 * MIN, title: 'hvac-poc', last: '' },
      { where: 'codex-side', state: 'waiting', since: now - 5 * MIN, title: 'cx', last: 'Merge now?', provider: 'codex' },
    ],
  };
  const idOf = (b: string): string => (/^phase-([0-9]+)-/.exec(b) ?? [])[1] ?? b;
  assert.equal(
    renderFlight(f, idOf, 80),
    [
      '',
      '  in flight (◆ your turn · ▶ working · · no session seen):',
      '    · 55                      next: layout',
      '    ▶ 64                      next: execute  working 3m · shop-64-resume',
      '    ◆ 65                      next: layout   your turn 20m · shop-65-help',
      '                                             Which look for the help panel?',
      '    ▶ 65                      next: layout   background work reported 1m',
      '    ◆ batch-2026-12-04-fix-a                 asks you now',
      '                                             Claude needs your permission to us…',
      '',
      '  other sessions:',
      '    ◆ main checkout  your turn 3h · lab-planning',
      `                     ${'long '.repeat(11)}lon…`,
      '    ▶ hvac-poc       working 2m',
      '    ◆ codex-side     your turn 5m · codex · cx',
      '                     Merge now?',
      '',
    ].join('\n'),
  );
  assert.equal(renderFlight({ now, rows: [], others: [] }, idOf, 80), '');
  // no next step anywhere: no empty column
  assert.equal(renderFlight({ now, rows: [{ branch: 'batch-x', next: '', sessions: [] }], others: [] }, idOf, 80), '\n  in flight (◆ your turn · ▶ working · · no session seen):\n    · batch-x\n');
});

test('buildFlight: a session belongs to the worktree it stands in; the rest are "other sessions"', () => {
  const R = repo('flight', 'base = main\n');
  const g = (...a: string[]) => assert.equal(spawnSync('git', ['-C', R, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).status, 0, a.join(' '));
  g('commit', '-q', '--allow-empty', '-m', 'init');
  const W = `${path.dirname(R)}/wt`;
  g('worktree', 'add', '-q', '-b', 'phase-3-cart', `${W}/phase-3-cart`);
  g('worktree', 'add', '-q', '-b', 'batch-2026-12-04-x', `${W}/batch-2026-12-04-x`);
  g('worktree', 'add', '-q', '-b', 'side-poc', `${W}/side-poc`);
  g('branch', 'phase-9-not-attached');
  const env = envWith(ME);
  const stop = (id: string, cwd: string, at: number) => recordHook({ hook_event_name: 'Stop', session_id: id, cwd, session_title: id, last_assistant_message: `${id}?` }, '/', env, at);
  stop('in-phase', `${W}/phase-3-cart`, T0);
  stop('in-batch', `${W}/batch-2026-12-04-x`, T0 + MIN);
  stop('in-main', R, T0 + 2 * MIN);
  stop('in-side', `${W}/side-poc`, T0 + 3 * MIN);
  const wt = new Map([
    ['main', R],
    ['phase-3-cart', `${W}/phase-3-cart`],
    ['batch-2026-12-04-x', `${W}/batch-2026-12-04-x`],
    ['side-poc', `${W}/side-poc`],
  ]);
  const f = buildFlight(R, ['phase-3-cart', 'phase-9-not-attached'], ['batch-2026-12-04-x'], wt, readSessions(R, env, T0 + 5 * MIN), T0 + 5 * MIN);
  assert.deepEqual(
    f.rows.map((r) => [r.branch, r.sessions.map((s) => s.title)]),
    [
      ['phase-3-cart', ['in-phase']],
      ['batch-2026-12-04-x', ['in-batch']],
    ],
  );
  assert.deepEqual(
    f.others.map((s) => [s.where, s.title, s.last]),
    [
      ['main checkout', 'in-main', 'in-main?'],
      ['side-poc', 'in-side', 'in-side?'],
    ],
  );
  assert.equal(f.now, T0 + 5 * MIN);
});

test('gsdt-list shows the section from the notes on this machine', () => {
  const R = repo('listed', 'base = main\n');
  const g = (...a: string[]) => assert.equal(spawnSync('git', ['-C', R, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).status, 0, a.join(' '));
  mkdirSync(`${R}/.planning`, { recursive: true });
  writeFileSync(`${R}/.planning/ROADMAP.md`, '# Roadmap\n\n### Phase 3: Cart\n\n- [ ] **Phase 3: Cart**\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'init');
  const env = envWith(ME);
  recordHook({ hook_event_name: 'Stop', session_id: 's', cwd: R, session_title: 'listed-planning', last_assistant_message: 'What next?' }, '/', env);
  const run = (e: NodeJS.ProcessEnv) =>
    spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'list', '--repo', R], { encoding: 'utf8', env: { ...process.env, ...e, COLUMNS: '100', GSD_NO_UPDATE_CHECK: '1', HOME: tmp() } });
  // a Codex session (no CLAUDE_* in the hook's env, a turn_id; its pid = the hook's parent) is shown and named
  recordHook({ hook_event_name: 'UserPromptSubmit', session_id: 'z-cx', cwd: R, transcript_path: null, turn_id: 't', model: 'gpt-5', prompt: 'hi' }, '/', { XDG_CONFIG_HOME: env.XDG_CONFIG_HOME }, Date.now(), process.pid);
  const r = run(env);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\n {2}other sessions:\n {4}◆ main checkout {2}your turn now · listed-planning\n {21}What next\?\n {4}▶ main checkout {2}working now · codex\n/);
  // --json: each session says its agent
  const j = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'list', '--repo', R, '--json'], { encoding: 'utf8', env: { ...process.env, ...env, GSD_NO_UPDATE_CHECK: '1', HOME: tmp() } });
  assert.deepEqual((JSON.parse(j.stdout) as { otherSessions: { provider: string }[] }).otherSessions.map((s) => s.provider), ['claude', 'codex']);
  assert.ok(!r.stdout.includes('in flight'));
  // another machine (no notes): the table alone
  const none = run({ XDG_CONFIG_HOME: `${tmp()}/config` });
  assert.ok(!none.stdout.includes('other sessions') && !none.stdout.includes('in flight'), none.stdout);
});
