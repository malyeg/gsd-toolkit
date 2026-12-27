// Full test runs are counted: src/full-run.ts behind `gsdt-worktree-guard --global --full-run`
// (docs/plan-full-runs.md). Made-up session records and throwaway repos; the real ~/.claude is never read.
// Run: node --test tests/ts/p24-full-run.test.ts
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fullRun, fullRunNames, runsOf } from '../../src/full-cmd.ts';
import { fullRunHook, ownerYes } from '../../src/full-run.ts';
import type { HookAnswer } from '../../src/full-run.ts';
import { tmp, write } from './helpers.ts';

// ── the owner's yes, told by its source ─────────────────────────────────────

const T0 = Date.parse('2026-01-05T10:00:00.000Z');
const at = (min: number): string => new Date(T0 + min * 60000).toISOString();
type Line = Record<string, unknown>;
const said = (min: number, text: unknown, more: Line): Line => ({ type: 'user', isSidechain: false, uuid: `u${min}`, timestamp: at(min), message: { role: 'user', content: text }, ...more });
const queued = (min: number, prompt: unknown, origin: string, more: Line = {}): Line => ({
  type: 'attachment', isSidechain: false, uuid: `q${min}`, timestamp: at(min),
  attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: origin }, timestamp: at(min), ...more },
});
const record = (...lines: (Line | string)[]): string => {
  const f = path.join(tmp(), 'session.jsonl');
  writeFileSync(f, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  return f;
};
const human = { kind: 'human' };
const yes = (...lines: (Line | string)[]): boolean => ownerYes(record(...lines), T0).length > 0;

test('a yes: typed, queued, or typed while the agent worked', () => {
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'typed' })));
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'queued' })));
  assert.ok(yes(said(1, [{ type: 'text', text: 'full run ok' }], { origin: human, promptSource: 'typed' })));
  assert.ok(yes(queued(1, 'full run ok', 'human')));
  assert.ok(yes('not json, full run ok', said(1, ' full run ok\n', { origin: human, promptSource: 'typed' })), 'a broken line is passed over');
});

test('no yes: the same words from anybody else', () => {
  const w = 'full run ok';
  for (const [why, line] of [
    ['another session', said(1, w, { origin: { kind: 'peer' }, promptSource: 'system', isMeta: true })],
    ['another session, with a false promptSource', said(1, w, { origin: { kind: 'peer' }, promptSource: 'typed' })],
    ['the news of a task', said(1, w, { origin: { kind: 'task-notification' }, promptSource: 'system' })],
    ['a program', said(1, w, { promptSource: 'sdk' })],
    ['a program that says human', said(1, w, { origin: human, promptSource: 'sdk' })],
    ['human without a promptSource: a first prompt given by a program', said(1, w, { origin: human })],
    ['an accepted suggestion', said(1, w, { origin: human, promptSource: 'suggestion_accepted' })],
    ['no source at all', said(1, w, {})],
    ['the coordinator of a helper', said(1, w, { origin: { kind: 'coordinator' }, isSidechain: true, isMeta: true })],
    ['a helper\'s own record', said(1, w, { origin: human, promptSource: 'typed', isSidechain: true })],
    ['queued by another session', queued(1, w, 'peer', { isMeta: true })],
    ['queued news of a task', queued(1, w, 'task-notification', { commandMode: 'task-notification' })],
    ['queued, source not known', queued(1, w, 'unclassified')],
    ['the agent itself', { type: 'assistant', timestamp: at(1), uuid: 'a', origin: human, promptSource: 'typed', message: { role: 'assistant', content: [{ type: 'text', text: w }] } }],
    ['the output of a command', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], {})],
    ['the output of a command, marked as a person\'s', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], { origin: human, promptSource: 'typed' })],
  ] as [string, Line][]) assert.ok(!yes(line), why);
});

test('no yes: other words, too early, or a record that cannot be read', () => {
  const typed = { origin: human, promptSource: 'typed' };
  for (const t of ['full run ok?', 'is a full run ok', 'full run ok but later', 'no full run ok', 'ok', '"full run ok"']) assert.ok(!yes(said(1, t, typed)), t);
  assert.ok(!yes(said(1, [{ type: 'text', text: 'full run ok' }, { type: 'text', text: 'not yet' }], typed)));
  assert.ok(!yes(said(-1, 'full run ok', typed)), 'before the refusal');
  assert.ok(!yes(said(0, 'full run ok', typed)), 'not later than the refusal');
  assert.ok(!yes({ ...said(1, 'full run ok', typed), timestamp: undefined }), 'no time');
  assert.deepEqual(ownerYes(path.join(tmp(), 'none.jsonl'), T0), []);
  assert.deepEqual(ownerYes(tmp(), T0), [], 'a folder');
  assert.deepEqual(ownerYes('', T0), []);
});

// ── is a command a full run? ─────────────────────────────────────────────────

const RULES = { fullRun: '', test: 'npm test' };
/** a small workspace: the root and the package apps/portal */
const work = (): string => {
  const d = tmp();
  write(path.join(d, 'package.json'), JSON.stringify({ name: 'shop', scripts: { test: 'vitest run', 'test:e2e': 'playwright test', 'test:smoke': 'playwright test smoke', lint: 'eslint .' } }));
  write(path.join(d, 'apps/portal/package.json'), JSON.stringify({ name: '@shop/portal', scripts: { 'test:e2e': 'playwright test' } }));
  return d;
};
/** the full runs a command starts, the script it calls looked into */
const fulls = (command: string, dir: string, rules = RULES): string[] =>
  runsOf(command, dir).flatMap((r) => [r, ...r.inside]).map((r) => fullRun(r, dir, rules)).filter((n) => n !== '');

test('full: the test and e2e scripts and the finish\'s test command, however they are started', () => {
  const d = work();
  for (const [cmd, name] of [
    ['npm test', 'test (shop)'],
    ['npm run test', 'test (shop)'],
    ['CI=1 pnpm test 2>&1 | tail -40', 'test (shop)'],
    ['pnpm test:e2e --reporter=line --workers 4 > /tmp/out.log 2>&1; echo "rc=$?"', 'test:e2e (shop)'],
    ['npx playwright test --reporter=list', 'test:e2e (shop)'],
    ['pnpm exec playwright test', 'test:e2e (shop)'],
    ['npx vitest run', 'test (shop)'],
    ['pnpm --filter portal run test:e2e', 'test:e2e (portal)'],
    ['pnpm --filter=@shop/portal test:e2e', 'test:e2e (portal)'],
    ['cd apps/portal && pnpm test:e2e', 'test:e2e (portal)'],
    ['pnpm -C apps/portal run test:e2e', 'test:e2e (portal)'],
    ['npm run test:e2e -w @shop/portal', 'test:e2e (portal)'],
    ['pnpm -r test', 'test (*)'],
    ['time nice -n 10 timeout 900 pnpm test', 'test (shop)'],
    ['bash -lc "cd apps/portal; pnpm test:e2e"', 'test:e2e (portal)'],
    ['if pnpm test; then echo ok; fi', 'test (shop)'],
    ['(cd apps/portal && pnpm lint); pnpm test:e2e', 'test:e2e (shop)'],
  ] as [string, string][]) assert.deepEqual(fulls(cmd, d), [name], cmd);
  assert.deepEqual(fulls('cargo test', d, { fullRun: '', test: 'cargo test' }), ['cargo test']);
  assert.deepEqual(fulls('python -m pytest -q', d, { fullRun: '', test: 'python -m pytest' }), ['python -m pytest']);
});

test('not full: a file, a filter, a shard, a group, or any doubt', () => {
  const d = work();
  for (const cmd of [
    'pnpm test src/a.test.ts', 'npm test -- src/a.test.ts', 'pnpm test -t "adds two"', 'pnpm test --testNamePattern=adds', 'npx vitest run src/a.test.ts',
    'pnpm test:e2e -g "login"', 'pnpm test:e2e --grep login', 'pnpm test:e2e --shard=1/4', 'pnpm test:e2e --project=chromium', 'pnpm test:e2e --last-failed',
    'pnpm --filter portal run test:e2e tests/login.spec.ts', 'pnpm --filter portal exec playwright test tests/login.spec.ts:12', 'npx playwright test --config other.config.ts',
    'pnpm test $FILES', 'pnpm test "$@"', 'pnpm test $(git diff --name-only)', 'pnpm test `cat list`', 'cd "$DIR" && pnpm test', 'GREP=login pnpm test:e2e', 'export E2E_SPEC=a.ts; pnpm test:e2e',
    'pnpm test:smoke', 'pnpm test:watch', 'pnpm lint', 'pnpm build', 'npm install', 'node --test tests/a.test.ts', 'pytest', 'pnpm test "open quote',
    'echo "pnpm test"', "git commit -m 'pnpm test is green'", 'grep -rn "npm test" docs', 'pkill -f "playwright test"', 'gsdt-finish 3', '# pnpm test',
    "cat > run.sh <<'EOF'\npnpm test\nEOF", "cat <<-EOF > x\n\tpnpm test\n\tEOF\necho done", 'cat package.json | grep test',
  ]) assert.deepEqual(fulls(cmd, d), [], cmd);
  assert.deepEqual(fulls('cargo test parser', d, { fullRun: '', test: 'cargo test' }), []);
  assert.deepEqual(fulls('cargo build', d, { fullRun: '', test: 'cargo test' }), []);
});

test('a script that is called is read one level deep', () => {
  const d = work(), s = tmp();
  write(path.join(s, 'one.sh'), `#!/usr/bin/env bash\nset -euo pipefail\nROOT=${d}\ncd "$ROOT"\nLOG=/tmp/x.log\n# again\npnpm --filter portal run test:e2e \\\n  --reporter=line > "$LOG" 2>&1\n`);
  write(path.join(s, 'two.sh'), `bash ${s}/one.sh\n`);
  write(path.join(s, 'args.sh'), `cd ${d}\npnpm test "$@"\n`);
  write(path.join(s, 'node.js'), '#!/usr/bin/env node\npnpm test\n');
  for (const c of [`bash ${s}/one.sh`, `${s}/one.sh`, `nohup sh ${s}/one.sh &`]) assert.deepEqual(fulls(c, d), ['test:e2e (portal)'], c);
  for (const c of [`bash ${s}/two.sh`, `bash ${s}/args.sh tests/a.spec.ts`, `bash ${s}/args.sh`, `${s}/node.js`, `bash ${s}/none.sh`, `cat ${s}/one.sh`]) assert.deepEqual(fulls(c, d), [], c);
});

test('full_run names the commands itself; a background start is seen', () => {
  const d = work();
  const rules = { fullRun: 'make check; pnpm --filter portal run test:e2e; bash scripts/all.sh', test: 'npm test' };
  assert.deepEqual(fulls('make check', d, rules), ['make check']);
  assert.deepEqual(fulls('cd apps/portal && npm run test:e2e', d, rules), ['test:e2e (portal)']);
  assert.deepEqual(fulls('bash scripts/all.sh', d, rules), ['bash scripts/all.sh']);
  assert.deepEqual(fulls('npm test', d, rules), [], 'only what full_run names');
  assert.deepEqual(fulls('make check-one', d, rules), []);
  assert.deepEqual(['pnpm test > x 2>&1 &', 'pnpm test', 'pnpm dev & pnpm test', 'pnpm test & wait'].map((c) => runsOf(c, d).find((r) => r.words[1] === 'test')?.bg), [true, false, false, false]);
  assert.deepEqual(fullRunNames(d, RULES), ['test (shop)', 'test:e2e (shop)']);
  assert.deepEqual(fullRunNames(d, rules), ['make check', 'test:e2e (portal)', 'bash scripts/all.sh']);
});

// ── the count, through the hook ──────────────────────────────────────────────

const E2E = 'pnpm --filter portal run test:e2e';
/** a set-up repo with the workspace in it, and one session */
function session(conf = 'base = main\n') {
  const dir = work();
  write(path.join(dir, '.gsd.conf'), conf);
  write(path.join(dir, 'src/page.ts'), 'export const a = 1;\n');
  const git = (...a: string[]): string => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main'), git('add', '-A'), git('commit', '-qm', 'one');
  const rec = path.join(tmp(), 's.jsonl');
  writeFileSync(rec, '');
  let n = 0;
  const call = (event: string, id: string, command: string, more: Line = {}): HookAnswer =>
    fullRunHook(JSON.stringify({ session_id: 's', transcript_path: rec, cwd: dir, hook_event_name: event, tool_name: 'Bash', tool_use_id: id, ...more, tool_input: { command, ...(more.tool_input as Line) } }));
  /** starts a command; when it goes on, it takes `min` minutes */
  const run = (command: string, min: number, more: { cwd?: string; out?: string; error?: string } = {}): HookAnswer => {
    const id = `t${n++}`, cwd = more.cwd ?? dir;
    const r = call('PreToolUse', id, command, { cwd });
    if (r.rc !== 0) return r;
    const end = more.error === undefined ? { tool_response: { stdout: more.out ?? '', stderr: '' } } : { error: more.error };
    assert.deepEqual(call(more.error === undefined ? 'PostToolUse' : 'PostToolUseFailure', id, command, { cwd, duration_ms: min * 60000, ...end }), { rc: 0, stdout: '', stderr: '' });
    return r;
  };
  const tell = (line: Line): void => appendFileSync(rec, `${JSON.stringify(line)}\n`);
  const later = (min: number): string => new Date(Date.now() + min * 60000).toISOString();
  const type = (text = 'full run ok', more: Line = { origin: human, promptSource: 'typed' }): void => tell({ ...said(0, text, more), timestamp: later(0.01) });
  return { dir, git, rec, call, run, tell, type, later, edit: (t: string) => writeFileSync(path.join(dir, 'src/page.ts'), t) };
}
const goes = (r: HookAnswer, why = ''): void => assert.deepEqual(r, { rc: 0, stdout: '', stderr: '' }, why);
const held = (r: HookAnswer, re: RegExp): void => (assert.equal(r.rc, 2, 'refused'), assert.match(r.stderr, re));

test('first: as today. second: a reason. third: the owner\'s typed yes, good for one run', () => {
  const s = session();
  goes(s.run(E2E, 19, { error: 'Exit code 1\n  3 failed\n  120 passed (19.0m)' }));
  held(s.run(E2E, 19), /already ran on exactly this code \(19 min, 3 failed, 120 passed\)[^]*Test only what failed first[^]*FULL_RUN_WHY=/);
  held(s.run(`FULL_RUN_WHY="" ${E2E}`, 19), /FULL_RUN_WHY=/);
  goes(s.run(`FULL_RUN_WHY="the port was taken by a crashed server" ${E2E}`, 21));
  const third = s.run(`FULL_RUN_WHY="to see it again" ${E2E}`, 20);
  held(third, /ran 2 times on exactly this code\. Only the owner/);
  assert.match(third.stderr, /The full test run test:e2e \(portal\) ran twice on the same code \(19 min, 3 failed, 120 passed; 21 min\)\. I want to start it once more, because: to see it again\. The narrow way .* type: full run ok\n.*in the terminal/);
  s.type('full run ok', { origin: { kind: 'peer' }, promptSource: 'system' });
  held(s.run(E2E, 20), /Only the owner/);
  s.type();
  goes(s.run(E2E, 20), 'the yes');
  held(s.run(E2E, 20), /ran 3 times/);
  assert.match(readFileSync(path.join(s.dir, '.git/gsdt-full-runs.jsonl'), 'utf8'), /"why":"the port was taken by a crashed server"/);
});

test('one yes is good for one run, also with two suites or two worktrees waiting; a run cut short gives it back', () => {
  const s = session();
  const wt = path.join(tmp(), 'wt');
  s.git('worktree', 'add', '-q', wt);
  const thrice = (cwd: string): HookAnswer => (goes(s.run(E2E, 9, { cwd }), 'its own count'), goes(s.run(`FULL_RUN_WHY=crash ${E2E}`, 9, { cwd })), s.run(E2E, 9, { cwd }));
  held(thrice(s.dir), /Only the owner/);
  held(thrice(wt), /Only the owner/);
  s.type();
  goes(s.run(E2E, 1), 'cut short after a minute');
  goes(s.run(E2E, 9), 'the same yes');
  held(s.run(E2E, 9, { cwd: wt }), /Only the owner/);
});

test('a change of code starts the count again; a commit, a plan or a document does not', () => {
  const s = session();
  goes(s.run(E2E, 9));
  write(path.join(s.dir, '.planning/STATE.md'), 'x'), write(path.join(s.dir, 'docs/a.txt'), 'x'), write(path.join(s.dir, 'README.md'), 'x');
  held(s.run(E2E, 9), /already ran/);
  s.edit('export const a = 2;\n');
  goes(s.run(E2E, 9), 'new code');
  s.git('add', '-A'), s.git('commit', '-qm', 'two');
  held(s.run(E2E, 9), /already ran/);
  write(path.join(s.dir, 'src/new.ts'), '1');
  goes(s.run(E2E, 9), 'a new file');
  rmSync(path.join(s.dir, 'src/new.ts'));
  held(s.run(E2E, 9), /already ran/);
  rmSync(path.join(s.dir, 'src/page.ts'));
  goes(s.run(E2E, 9), 'a file gone');
});

test('under 3 minutes never counts; each suite has its own count; a focused run is never held', () => {
  const s = session();
  for (let i = 0; i < 4; i++) goes(s.run(E2E, 2.9));
  goes(s.run(E2E, 9)), goes(s.run('pnpm test', 9)), goes(s.run('pnpm test:e2e', 9), 'the root\'s own');
  for (let i = 0; i < 4; i++) goes(s.run(`${E2E} tests/login.spec.ts`, 9));
  held(s.run('cd apps/portal && npx playwright test --reporter=line', 9), /already ran/);
});

test('a quick suite is not held for the time of another check in the same command', () => {
  const s = session();
  const both = 'npm test 2>&1 | tail -8; node scripts/check-pages.mjs --all; git log --grep test | head';
  goes(s.run(both, 12));
  goes(s.run('npm test', 0.2)), goes(s.run('npm test', 0.2));
  held(s.run(both, 12), /the full run test \(shop\) \+ node scripts\/check-pages\.mjs --all already ran/);
});

test('a background run: counts as long, unless the record shows an early end; a run that is still going is not started twice', async () => {
  const s = session();
  const start = (id: string, command = E2E): HookAnswer => {
    const r = s.call('PreToolUse', id, command, { tool_input: { run_in_background: true } });
    if (r.rc === 0) goes(s.call('PostToolUse', id, command, { duration_ms: 20, tool_input: { run_in_background: true }, tool_response: { stdout: '', backgroundTaskId: `b${id}` } }));
    return r;
  };
  const news = (id: string, min: number, status: string): void => s.tell({ type: 'queue-operation', operation: 'enqueue', timestamp: s.later(min), content: `<task-notification>\n<task-id>b${id}</task-id>\n<status>${status}</status>\n<summary>"x" failed with exit code 1</summary>` });
  goes(start('1')), news('1', 1, 'killed');
  goes(start('2')), s.tell({ type: 'user', timestamp: s.later(2), message: { content: [{ type: 'tool_result', content: '{"message":"Successfully stopped task: b2 (x)"}' }] } });
  goes(start('3'), 'the first two were stopped early'), news('3', 14, 'failed');
  held(start('4'), /already ran on exactly this code \(14 min, exit code 1\)/);
  goes(start('5', `FULL_RUN_WHY=crash ${E2E}`));
  held(start('6'), /ran 2 times/);
  // `&` in the shell: no task, no time
  goes(s.run('pnpm test > /dev/null 2>&1 &', 0));
  held(s.run('pnpm test', 9), /already ran on exactly this code \(time not known\)/);
  // still going: its shell is a child of Claude (here: of this test) in the list of processes
  const slow = 'pnpm test:e2e --workers=7', stub = path.dirname(write(path.join(tmp(), 'pnpm'), '#!/bin/sh\nsleep 60\n', 0o755));
  process.env.CLAUDE_PID = String(process.pid);
  const p = spawn('bash', ['-c', `eval '${slow}' && pwd`], { env: { ...process.env, PATH: `${stub}:${process.env.PATH}` }, stdio: 'ignore', detached: true });
  try {
    await once(p, 'spawn');
    goes(start('7', slow));
    held(start('8', 'pnpm test:e2e'), /is already running on this code/);
  } finally {
    delete process.env.CLAUDE_PID;
    process.kill(-(p.pid as number), 'SIGKILL');
  }
  await once(p, 'close');
  held(start('9', 'pnpm test:e2e'), /already ran/);
});

test('off, a repo that is not set up, and whatever goes wrong: the command runs', () => {
  const off = session('base = main\nfull_run_limit = off\n'), bare = session('');
  rmSync(path.join(bare.dir, '.gsd.conf'));
  for (const s of [off, bare]) for (let i = 0; i < 4; i++) goes(s.run(E2E, 9));
  const s = session();
  goes(s.call('PreToolUse', 'x', E2E, { cwd: '/nowhere/at/all' }));
  goes(s.run('pnpm test "open', 9));
  for (const r of [fullRunHook('not json'), (mkdirSync(path.join(s.dir, '.git/gsdt-full-runs.jsonl')), s.call('PreToolUse', 'y', E2E))]) {
    assert.equal(r.rc, 0);
    assert.match(r.stdout, /^\{"systemMessage":"gsdt: full test runs were not counted for this command \(.*\); it runs"\}\n$/);
  }
});

test('seven launches of one gate, three of them on unchanged code', () => {
  const s = session();
  const sh = write(path.join(tmp(), 'again.sh'), `#!/bin/bash\ncd ${s.dir}\n${E2E} > /tmp/again.log 2>&1\ntail -5 /tmp/again.log\n`);
  const why = 'FULL_RUN_WHY="the gate still owes a clean pass after a flaky one" ';
  goes(s.run('pnpm --filter portal test:e2e --reporter=line', 17), '1');
  held(s.run(`bash ${sh}`, 15), /already ran/);
  goes(s.run(`${why}bash ${sh}`, 15), '2: a clean pass is owed');
  held(s.run(`bash ${sh}`, 19), /Only the owner/); // 3
  held(s.run(`${why}bash ${sh}`, 19), /Only the owner/); // 4
  s.edit('export const a = 3; // the mend\n');
  goes(s.run(`bash ${sh}`, 18), '5: new code');
  goes(s.run(`${why}cd ${s.dir}/apps/portal && pnpm test:e2e`, 15), '6');
  held(s.run(`nohup bash ${sh} &`, 0), /Only the owner/); // 7
});
