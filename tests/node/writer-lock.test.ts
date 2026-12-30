// One writer for each worktree, whoever started it (src/writer-lock.ts, docs/plan-foreman-part1.md "The lock"):
// the record itself, then the commands that take it or ask it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { procOf } from '../../src/ai-run.ts';
import { readWriter, releaseWriter, setHelpers, takeWriter, writerProblem } from '../../src/writer-lock.ts';

const PKG = path.resolve(import.meta.dirname, '../..');
const skip = process.platform === 'win32' ? 'POSIX processes' : false;

/** a set-up repo with a phase worktree, its own settings folder, and live processes to be holders */
function world(): { root: string; main: string; wt: string; env: NodeJS.ProcessEnv; live: () => ChildProcess; end: () => void } {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-lock-')));
  const main = `${root}/main`, wt = `${root}/phase-1-x`;
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: `${root}/config`, GSDT_FLOW_FRESH: '0', PWD: '',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' }; // gsdt-start commits, and a CI machine has no name set
  for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX|GSDT_WRITER|GSDT_JOB|GSD_)/.test(k)) delete env[k];
  const git = (cwd: string, ...a: string[]): void => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd, env, encoding: 'utf8' }).status, 0, a.join(' '));
  mkdirSync(`${main}/.planning/phases/01-x`, { recursive: true });
  writeFileSync(`${main}/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = codex\n');
  writeFileSync(`${main}/.planning/ROADMAP.md`, '# Roadmap\n\n- [ ] **Phase 1: X**\n\n### Phase 1: X\n\n**Goal:** x\n');
  writeFileSync(`${main}/.planning/phases/01-x/01-SCREENS.md`, 'screens: no\nby: test\n');
  git(root, 'init', '-q', '-b', 'main', 'main');
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'init');
  git(main, 'worktree', 'add', '-q', '-b', 'phase-1-x', wt);
  const kids: ChildProcess[] = [];
  return {
    root, main, wt, env,
    live: () => { const c = spawn('sleep', ['60'], { stdio: 'ignore' }); kids.push(c); return c; },
    end: () => { for (const k of kids) k.kill('SIGKILL'); rmSync(root, { recursive: true, force: true }); },
  };
}
const run = (w: { wt: string; env: NodeJS.ProcessEnv }, name: string, args: string[], extra: NodeJS.ProcessEnv = {}): { rc: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, name, ...args], { cwd: w.wt, env: { ...w.env, ...extra }, encoding: 'utf8', input: '', timeout: 30_000 });
  return { rc: r.status, out: r.stdout, err: r.stderr };
};
const dead = { pid: 999_999, start: 'Thu Jan  1 00:00:00 1970' };

test('the lock: one wins, the other is told who holds it; released, it is free', { skip }, () => {
  const w = world();
  try {
    const a = takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: procOf(w.live().pid as number) }, w.env);
    assert.ok(a.ok);
    const b = takeWriter(w.wt, { kind: 'start', phase: '1', holder: procOf(process.pid) }, w.env);
    assert.ok(!b.ok);
    assert.match(b.why, /gsdt-foreman .*process \d+/);
    releaseWriter(w.wt, 'not-its-token', w.env);
    assert.ok(readWriter(w.wt, w.env) !== null, 'only the holder releases');
    releaseWriter(w.wt, a.token, w.env);
    assert.equal(readWriter(w.wt, w.env), null);
  } finally {
    w.end();
  }
});

test('the lock: a dead holder is cleared, but not while one of its helpers lives; a used-again id is no holder', { skip }, () => {
  const w = world();
  try {
    const a = takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: dead }, w.env);
    assert.ok(a.ok);
    const helper = w.live();
    setHelpers(w.wt, a.token, [procOf(helper.pid as number) as { pid: number; start: string }], w.env);
    const b = takeWriter(w.wt, { kind: 'start', phase: '1', holder: procOf(process.pid) }, w.env);
    assert.ok(!b.ok);
    assert.match(b.why, new RegExp(`${helper.pid}`));
    setHelpers(w.wt, a.token, [{ pid: helper.pid as number, start: dead.start }], w.env);
    assert.ok(takeWriter(w.wt, { kind: 'start', phase: '1', holder: procOf(process.pid) }, w.env).ok);
  } finally {
    w.end();
  }
});

test('the lock: ten at once, one winner', { skip }, async () => {
  const w = world();
  try {
    const js = `import {takeWriter} from ${JSON.stringify(`${PKG}/src/writer-lock.ts`)};import {procOf} from ${JSON.stringify(`${PKG}/src/ai-run.ts`)};
      const r=takeWriter(${JSON.stringify(w.wt)},{kind:'foreman',phase:'1',holder:procOf(process.pid)});console.log(r.ok?'won':'lost');setTimeout(()=>{},1500)`;
    // a dead holder first: clearing it must not let two through
    assert.ok(takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: dead }, w.env).ok);
    const said = await Promise.all(Array.from({ length: 10 }, () => new Promise<string>((res) => {
      let o = '';
      const c = spawn(process.execPath, ['--input-type=module', '-e', js], { env: w.env, stdio: ['ignore', 'pipe', 'inherit'] });
      c.stdout.on('data', (d) => { o += String(d); });
      c.on('close', () => res(o.trim()));
    })));
    assert.equal(said.filter((s) => s === 'won').length, 1, said.join(' '));
  } finally {
    w.end();
  }
});

test('gsdt-flow-next in a session: refused while the foreman holds the worktree; reads and a plain terminal go on', { skip }, () => {
  const w = world();
  try {
    const f = takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: procOf(w.live().pid as number) }, w.env);
    assert.ok(f.ok);
    const me = String(w.live().pid);
    const r = run(w, 'flow-next', ['1'], { CLAUDE_PID: me, CLAUDECODE: '1' });
    assert.equal(r.rc, 2, r.out + r.err);
    assert.match(r.err, /gsdt-foreman/);
    assert.equal(r.out, '');
    assert.equal(run(w, 'flow-next', ['1', '--all'], { CLAUDE_PID: me, CLAUDECODE: '1' }).rc, 0);
    assert.equal(run(w, 'flow-next', ['1']).rc, 0);
    assert.equal(run(w, 'flow-next', ['1'], { CLAUDE_PID: me, CLAUDECODE: '1', GSDT_WRITER: f.token }).rc, 0, 'its own job goes on');
  } finally {
    w.end();
  }
});

test('gsdt-flow-next in a session takes the lock for that session, and asks it again without trouble', { skip }, () => {
  const w = world();
  try {
    const me = w.live();
    const s = { CLAUDE_PID: String(me.pid), CLAUDECODE: '1' };
    assert.equal(run(w, 'flow-next', ['1'], s).rc, 0);
    assert.equal(readWriter(w.wt, w.env)?.holder?.pid, me.pid);
    assert.equal(run(w, 'flow-next', ['1'], s).rc, 0);
    assert.match(writerProblem(w.wt, w.env), new RegExp(`session.*${me.pid}`));
  } finally {
    w.end();
  }
});

test('two Codex threads of one shared process are two sessions; a thread whose note is gone holds nothing', { skip }, () => {
  const w = world();
  try {
    const note = (id: string): void => {
      mkdirSync(`${w.root}/config/gsd/sessions`, { recursive: true });
      writeFileSync(`${w.root}/config/gsd/sessions/${id}.json`, JSON.stringify({ id, main: w.main, top: w.wt, cwd: w.wt, state: 'working', since: Date.now(), updated: Date.now(), pid: 0, provider: 'codex' }));
    };
    note('thread-a');
    note('thread-b');
    assert.equal(run(w, 'flow-next', ['1'], { CODEX_THREAD_ID: 'thread-a' }).rc, 0);
    const b = run(w, 'flow-next', ['1'], { CODEX_THREAD_ID: 'thread-b' });
    assert.equal(b.rc, 2);
    assert.match(b.err, /thread-a/);
    rmSync(`${w.root}/config/gsd/sessions/thread-a.json`);
    assert.equal(run(w, 'flow-next', ['1'], { CODEX_THREAD_ID: 'thread-b' }).rc, 0);
  } finally {
    w.end();
  }
});

test('looking at the list takes no lock', { skip }, () => {
  const w = world();
  try {
    run(w, 'list', [], { CLAUDE_PID: String(w.live().pid), CLAUDECODE: '1' });
    assert.equal(readWriter(w.wt, w.env), null);
  } finally {
    w.end();
  }
});

test('gsdt-start, gsdt-wt-new, gsdt-finish and gsdt-wt-finish refuse while the foreman holds the worktree, and change nothing', { skip }, () => {
  const w = world();
  try {
    writeFileSync(`${w.main}/.git/info/exclude`, '.env\n');
    writeFileSync(`${w.main}/.env`, 'A=1\n');
    assert.ok(takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: procOf(w.live().pid as number) }, w.env).ok);
    for (const [name, args] of [['start', ['-p', '1', '--no-launch']], ['wt-new', ['--phase', '1']], ['finish', []], ['wt-finish', ['1']]] as [string, string[]][]) {
      const r = run({ wt: name === 'finish' || name === 'wt-finish' ? w.wt : w.main, env: w.env }, name, args);
      assert.notEqual(r.rc, 0, name);
      assert.match(r.err + r.out, /gsdt-foreman works in this worktree/, `${name}: ${r.err}${r.out}`);
      assert.equal(existsSync(`${w.wt}/.env`), false, `${name} copied a file first`);
    }
  } finally {
    w.end();
  }
});

test('the guard blocks a phase command of another session while the foreman holds the worktree', { skip }, () => {
  const w = world();
  try {
    const f = takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: procOf(w.live().pid as number) }, w.env);
    assert.ok(f.ok);
    const args = ['--command', 'gsd-execute-phase', '--args', '1', '--repo', w.wt];
    const r = run(w, 'worktree-guard', args);
    assert.equal(r.rc, 2);
    assert.match(r.out + r.err, /gsdt-foreman/);
    assert.doesNotMatch(run(w, 'worktree-guard', args, { GSDT_WRITER: f.token }).err, /gsdt-foreman/);
  } finally {
    w.end();
  }
});

/** a session's note, as the hooks write it */
const noteOf = (w: { root: string; main: string; wt: string }, id: string, o: Record<string, unknown>): void => {
  mkdirSync(`${w.root}/config/gsd/sessions`, { recursive: true });
  writeFileSync(`${w.root}/config/gsd/sessions/${id}.json`, JSON.stringify({ id, title: 'my chat', main: w.main, top: w.wt, cwd: w.wt, state: 'idle', since: Date.now(), updated: Date.now(), pid: 0, provider: 'claude', ...o }));
};

test('what runs under the holder passes: a command it started in the background, and a Codex window after /new', { skip }, () => {
  const w = world();
  const c = world();
  try {
    const s = { CLAUDE_PID: String(w.live().pid), CLAUDECODE: '1' };
    assert.equal(run(w, 'flow-next', ['1'], s).rc, 0);
    // a program of the session that asks gsdt-flow-next itself (gsdt-plan), two processes further down
    const deep = spawnSync('sh', ['-c', `(sh -c '"${process.execPath}" "${PKG}/src/launch.mjs" flow-next 1; echo rc=$?') & wait`], { cwd: w.wt, env: { ...w.env, ...s }, encoding: 'utf8' });
    assert.match(deep.stdout, /rc=0/, deep.stderr);
    noteOf(c, 'old', { provider: 'codex', state: 'working' });
    noteOf(c, 'new', { provider: 'codex', state: 'working' });
    assert.equal(run(c, 'flow-next', ['1'], { CODEX_THREAD_ID: 'old' }).rc, 0);
    noteOf(c, 'old', { provider: 'codex', state: 'idle' });
    assert.equal(run(c, 'flow-next', ['1'], { CODEX_THREAD_ID: 'new' }).rc, 0, 'a thread that is not working holds nothing: /new leaves it behind');
  } finally {
    w.end();
    c.end();
  }
});

test('the refusal names the session, since when, its process, and what to do; the other provider gets the same words', { skip }, () => {
  const w = world();
  try {
    const me = w.live();
    noteOf(w, 's1', { pid: me.pid });
    assert.equal(run(w, 'flow-next', ['1'], { CLAUDE_PID: String(me.pid), CLAUDECODE: '1' }).rc, 0);
    const r = run({ wt: w.main, env: w.env }, 'start', ['-p', '1', '--provider', 'codex', '--no-launch']);
    assert.equal(r.rc, 1, r.out);
    for (const re of [/"my chat"/, /since \d{4}-/, new RegExp(`process ${me.pid}`), /Close that session/, /gsdt-start -p 1 --take-over/]) assert.match(r.err, re);
    assert.doesNotMatch(r.err, /\n\s+at /);
  } finally {
    w.end();
  }
});

test('a lock that gsdt-plan borrowed for its session goes back at its end; the session keeps it once it asked itself', { skip }, () => {
  const w = world();
  const as = { ...w.env, CLAUDE_PID: String(w.live().pid), CLAUDECODE: '1', GSDT_FLOW_FRESH: '0' };
  // gsdt-plan asks gsdt-flow-next in its own process; `asks` = the session asks for its next step meanwhile, in another one
  const plan = (asks: boolean, meanwhile = ''): void => {
    const code = `import { borrowSession, sessionTakes } from ${JSON.stringify(pathToFileURL(`${PKG}/src/writer-lock.ts`).href)};
import { spawnSync } from 'node:child_process';
const own = { ...process.env };
borrowSession(${JSON.stringify(w.wt)});
if (sessionTakes(${JSON.stringify(w.wt)}, '1', false) !== '') process.exit(9);
if (${asks} && spawnSync(process.execPath, [${JSON.stringify(`${PKG}/src/launch.mjs`)}, 'flow-next', '1'], { cwd: ${JSON.stringify(w.wt)}, env: own }).status !== 0) process.exit(8);
sessionTakes(${JSON.stringify(w.wt)}, '1', false);
${meanwhile}`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: w.wt, env: as, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  try {
    plan(false);
    assert.equal(readWriter(w.wt, w.env), null, 'free again');
    // the session types a phase command while gsdt-plan goes on: from now on it writes itself
    const guard = `spawnSync(process.execPath, [${JSON.stringify(`${PKG}/src/launch.mjs`)}, 'worktree-guard', '--command', 'gsd-execute-phase', '--args', '1', '--repo', ${JSON.stringify(w.wt)}], { cwd: ${JSON.stringify(w.wt)}, env: own });`;
    plan(false, guard);
    assert.equal(readWriter(w.wt, w.env)?.holder?.pid, Number(as.CLAUDE_PID), 'a guarded command is the session at work');
    releaseWriter(w.wt, readWriter(w.wt, w.env)?.token ?? '', w.env);
    // a second gsdt-plan of the session starts and ends while the first one goes on
    const second = `import { borrowSession, sessionTakes } from ${JSON.stringify(pathToFileURL(`${PKG}/src/writer-lock.ts`).href)}; borrowSession(${JSON.stringify(w.wt)}); sessionTakes(${JSON.stringify(w.wt)}, '1', false);`;
    plan(false, `spawnSync(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(second)}], { env: own });
const { readWriter } = await import(${JSON.stringify(pathToFileURL(`${PKG}/src/writer-lock.ts`).href)});
if (readWriter(${JSON.stringify(w.wt)}) === null) process.exit(7);`);
    assert.equal(readWriter(w.wt, w.env), null, 'the last one gives it back');
    plan(true);
    assert.equal(readWriter(w.wt, w.env)?.holder?.pid, Number(as.CLAUDE_PID), 'the session asked: it is the writer');
    plan(false);
    assert.equal(readWriter(w.wt, w.env)?.holder?.pid, Number(as.CLAUDE_PID), 'it was the writer before');
  } finally {
    w.end();
  }
});

test('--take-over: the owner takes a session left open; not a working one, not the foreman, not from a session or a job', { skip }, () => {
  const w = world();
  try {
    const me = w.live();
    const over = (extra: NodeJS.ProcessEnv = {}): { rc: number | null; out: string; err: string } => run({ wt: w.main, env: w.env }, 'start', ['-p', '1', '--take-over', '--no-launch'], extra);
    assert.equal(run(w, 'flow-next', ['1'], { CLAUDE_PID: String(me.pid), CLAUDECODE: '1' }).rc, 0);
    noteOf(w, 's1', { pid: me.pid, state: 'working' });
    const busy = over();
    assert.match(busy.err, /is working right now/, JSON.stringify([busy, readWriter(w.wt, w.env)]));
    noteOf(w, 's1', { pid: me.pid, state: 'idle' });
    assert.match(over({ GSDT_JOB: 'j1' }).err, /only the owner/);
    assert.match(over({ CLAUDE_PID: String(w.live().pid), CLAUDECODE: '1' }).err, /own terminal/);
    const r = over();
    assert.equal(r.rc, 0, r.err);
    assert.equal(readWriter(w.wt, w.env), null, 'only printed the command: nothing is held');
    assert.ok(takeWriter(w.wt, { kind: 'foreman', phase: '1', holder: procOf(w.live().pid as number) }, w.env).ok);
    assert.match(over().err, /Ctrl-C/);
  } finally {
    w.end();
  }
});
