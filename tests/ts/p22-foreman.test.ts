// The foreman (docs/plan-foreman.md, docs/plan-foreman-part1.md): its parts as functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Awake, Tracker, childrenOf, endProcs, parsePs, parseStat, mayLive, orphansIn, procAlive, procOf, startProgram } from '../../src/ai-run.ts';
import { aboutHash, answerQuestion, answersOf, closeSet, openSet, ownEdit, saveQuestions, stateDir, waiting, questionText } from '../../src/questions.ts';
import type { Ask } from '../../src/questions.ts';
import { cleanEnv, envFiles, envShut, homeSecrets, jobSettings, managedProblem, movedRefs, ownerFiles, ownerFilesChanged, probeProblem, projectSettingsProblem, secretFiles, keptChanged, plansAndStamp, stampBack } from '../../src/foreman-limits.ts';
import { spawn, spawnSync } from 'node:child_process';
import { mayWait } from '../../src/design-review.ts';
import { renderGroups, type Group } from '../../src/plan-groups.ts';
import { JOB_RECORDS, sheetScreens, browses, EARLY, LATE, LIMITS, leftItem, leftWords, recordsProblem, untested, decide, nothingAsked, planEnd, namedNo, planWords, findingsProblem, recordOf, spentOf, triesOf, yesesOf } from '../../src/foreman.ts';
import { beforeGroup, withGroup, leftNamed, plainWord, leansLeave, onlyLeaves, mendChoices, findFinding, findingIn, leaveIt, leaveProblem, takeBack } from '../../src/foreman-leave.ts';
import type { Finding } from '../../src/foreman-leave.ts';
import { LEFT, LEFT_SAYS, beforeLeft, keepLeft, leftLine, leftLines, leftText, withLeft, openAsks, reviewIn, sinceAsked, twice, reopened } from '../../src/foreman-open.ts';
import { PLAN_OPEN, PLAN_OPEN_SAYS, planOpen } from '../../src/common.ts';
import { findingsAnswers } from '../../src/findings.ts';
import { uiLookState } from '../../src/ui.ts';
import { handChecksChanged } from '../../src/uat.ts';
import type { Facts } from '../../src/foreman.ts';
import { darkRests, groupReview, readRounds, ROUND_END, roundMark } from '../../src/group-review.ts';
import { madeRounds, nothingFound, roundFault, roundPrompt, roundRun, roundsSoFar } from '../../src/foreman-rounds.ts';
import type { MadeRound } from '../../src/foreman-rounds.ts';
import { codexReviewArgs, codexSandboxArgs, reviewPrompt, saveReview, toolDirs, wallHolds } from '../../src/foreman-review.ts';
import { recoverReview, reviewRunDirectory } from '../../src/review-recovery.ts';
import { pidAlive } from '../../src/sessions.ts';
import { startJob, waitJob } from '../../src/foreman-job.ts';
import { askCheck, askTool, boxProblem, checkProfile } from '../../src/foreman-check.ts';
import { acceptText } from '../../src/accept.ts';
import { acceptBoxed } from '../../src/foreman-accept.ts';
import { toolOf } from '../../src/foreman-tools.ts';
import { readJson } from '../../src/questions.ts';
import { numbers } from '../../src/foreman-run.ts';
import { PART, UNREAD, approvalLevel, didWords, dangerIn, dangerWords, findingRoute, joinsScreens, keptAsIs, levelOf, listedFindings, plannedFiles, serious, sortFindings } from '../../src/foreman-level.ts';
import type { JobRecord } from '../../src/foreman-run.ts';
import type { JobAsk } from '../../src/foreman-job.ts';
import { adoptWriter, readWriter, releaseWriter, setHelpers, takeWriter } from '../../src/writer-lock.ts';

const POSIX = process.platform !== 'win32';
const tmp = (): string => realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-p22-')));

// ── starting and stopping a program (src/ai-run.ts) ─────────────────────────

test('ps rows: pid, parent, group and start time; a line that is none is left out', () => {
  const rows = parsePs('  12     1    12 Ss   Thu Dec 24 11:08:14 2026\n   13    12    13 S+ Thu 24 Dec 11:08:15 2026\n   14    12    13 Z+ Thu 24 Dec 11:08:15 2026\nnonsense\n');
  assert.deepEqual(rows, [{ pid: 12, ppid: 1, pgid: 12, start: 'Thu Dec 24 11:08:14 2026' }, { pid: 13, ppid: 12, pgid: 13, start: 'Thu 24 Dec 11:08:15 2026' }]);
});

test('parseStat: a Linux process, whatever its name holds; its start is the count since this boot', () => {
  const text = '4242 (a) b (c) S 7 4200 4200 0 -1 4194304 1 0 0 0 0 0 0 0 20 0 1 0 123456 1 1 1\n';
  assert.deepEqual(parseStat(text, 'ab12'), { pid: 4242, ppid: 7, pgid: 4200, start: '123456@ab12' });
  assert.equal(parseStat('', 'ab12'), null);
  assert.equal(parseStat(text.replace(' S ', ' Z '), 'ab12'), null, 'dead');
});

test('childrenOf: children of children, and everything in the group, never the root itself', () => {
  const r = (pid: number, ppid: number, pgid: number) => ({ pid, ppid, pgid, start: 's' });
  assert.deepEqual(childrenOf([r(10, 1, 10), r(11, 10, 10), r(12, 11, 12), r(13, 1, 10), r(14, 1, 14)], 10).map((p) => p.pid).sort(), [11, 12, 13]);
});

test('a process is the same one only with the same start time', { skip: !POSIX }, () => {
  const me = procOf(process.pid);
  assert.ok(me !== null);
  assert.equal(procAlive(me), true);
  assert.equal(procAlive({ pid: me.pid, start: 'Thu Jan  1 00:00:00 1970' }), false);
});

test('a killed process nobody has fetched yet (a zombie) is not a living one', { skip: !POSIX }, async () => {
  // the shell starts a short one and becomes `sleep`, which never fetches it
  const c = spawn('sh', ['-c', 'sleep 0.6 & echo $!; exec sleep 20'], { stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const pid = Number(String(await new Promise((r) => c.stdout.once('data', r))));
    assert.ok(procOf(pid) !== null, 'it runs');
    await sleep(1500);
    assert.equal(procOf(pid), null);
  } finally {
    c.kill('SIGKILL');
  }
});

test('startProgram: the input goes in, the output and the exit code come out', async () => {
  let said = '';
  const p = startProgram({ cmd: process.execPath, args: ['-e', 'process.stdin.on("data",d=>process.stdout.write("got "+d)).on("end",()=>process.exitCode=3)'], cwd: tmpdir(), env: process.env, input: 'hello', timeoutMs: 20_000, onOut: (s) => { said += s; } });
  const end = await p.done;
  assert.equal(said, 'got hello');
  assert.deepEqual([end.code, end.timedOut, end.stopped, end.startError], [3, false, false, '']);
});

test('startProgram: a program that is not there is said, not thrown', async () => {
  const end = await startProgram({ cmd: 'gsdt-no-such-program', args: [], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 5000 }).done;
  assert.match(end.startError, /ENOENT/);
});

test('startProgram: output to a file, for a program that may outlive its starter', async () => {
  const dir = tmp();
  try {
    const end = await startProgram({ cmd: process.execPath, args: ['-e', 'console.log("a line")'], cwd: dir, env: process.env, input: '', timeoutMs: 20_000, outFile: `${dir}/out` }).done;
    assert.equal(end.code, 0);
    assert.equal(readFileSync(`${dir}/out`, 'utf8'), 'a line\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startProgram: past the limit it is ended, also when it ignores the polite signal', { skip: !POSIX }, async () => {
  const t0 = Date.now();
  const p = startProgram({ cmd: process.execPath, args: ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 500, hardMs: 300 });
  const end = await p.done;
  assert.equal(end.timedOut, true);
  assert.ok(Date.now() - t0 < 5000);
});

test('Awake: a gap far too long for its tick is the computer asleep, and no limit counts it', () => {
  const a = new Awake(30_000, 1000);
  a.look(11_000);
  a.look(21_500);
  assert.equal(a.ms, 20_500);
  a.look(21_500 + 288 * 60_000); // 288 minutes with the lid closed
  assert.equal(a.ms, 20_500);
  a.look(21_500 + 288 * 60_000 + 4000);
  assert.equal(a.ms, 24_500);
  assert.equal(a.since(20_500, 21_500 + 288 * 60_000 + 4000), 5000, 'one second before the sleep and four after it');
  assert.equal(a.since(21_500 + 288 * 60_000 + 1000, 21_500 + 288 * 60_000 + 4000), 3000, 'nothing of it lies in that sleep');
  a.look(0); // the clock was set back
  assert.equal(a.ms, 24_500);
});

/** what a sleeping Mac does to them: all stand still, and the clock goes on */
const freeze = async (pids: number[], ms: number): Promise<void> => {
  for (const p of pids) process.kill(p, 'SIGSTOP');
  await sleep(ms);
  for (const p of pids) process.kill(p, 'SIGCONT');
};

test('startProgram: the limit does not count the time the computer slept', { skip: !POSIX }, async () => {
  const dir = tmp();
  try {
    const work = 'let n=0;const t=setInterval(()=>{if(++n===12)process.exit(0)},50)';
    const js = `import {startProgram} from ${JSON.stringify(path.resolve(import.meta.dirname, '../../src/ai-run.ts'))};
      const p=startProgram({cmd:process.execPath,args:['-e',${JSON.stringify(work)}],cwd:${JSON.stringify(dir)},env:process.env,input:'',timeoutMs:2500,sleepGapMs:900});
      console.log(p.pid);console.log(JSON.stringify(await p.done));`;
    const c = spawn(process.execPath, ['--input-type=module', '-e', js], { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    const closed = new Promise((r) => c.on('close', r));
    await new Promise<void>((r) => c.stdout.on('data', (d) => { said += String(d); r(); }));
    await freeze([c.pid as number, Number(said.split('\n')[0])], 3500);
    await closed;
    const end = JSON.parse(said.split('\n')[1] ?? '{}') as { code: number | null; timedOut: boolean };
    assert.deepEqual([end.code, end.timedOut], [0, false]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Tracker: a helper that left the group and lost its parent is still known, and endProcs ends it', { skip: !POSIX }, async () => {
  // the program starts a helper in a group of its own, waits so it is seen, and ends
  const js = 'const c=require("child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid);setTimeout(()=>process.exit(0),900)';
  let said = '';
  const p = startProgram({ cmd: process.execPath, args: ['-e', js], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 20_000, onOut: (s) => { said += s; } });
  const t = new Tracker(p.pid);
  const timer = setInterval(() => t.look(), 150);
  await p.done;
  clearInterval(timer);
  const helper = Number(said.trim());
  assert.deepEqual(t.living().map((x) => x.pid), [helper]);
  await endProcs(t.living(), 500);
  await sleep(50);
  assert.deepEqual(t.living(), []);
});

// ── questions and answers (src/questions.ts) ────────────────────────────────

const world = (): { env: NodeJS.ProcessEnv; top: string; pd: string; end: () => void } => {
  const root = tmp();
  const pd = `${root}/repo/.planning/phases/01-x`;
  mkdirSync(pd, { recursive: true });
  writeFileSync(`${pd}/01-01-PLAN.md`, 'plan\n');
  writeFileSync(`${pd}/01-REVIEWS.md`, 'findings\n');
  return { env: { XDG_CONFIG_HOME: `${root}/config` }, top: `${root}/repo`, pd, end: () => rmSync(root, { recursive: true, force: true }) };
};
const ASK = [{ text: 'Fix the two real findings?', options: [{ label: 'Yes', effect: 'the plan changes' }, { label: 'No', effect: 'it stays' }], recommended: 1 }, { text: 'Who may rename?', options: [{ label: 'Owner', effect: 'a' }, { label: 'All', effect: 'b' }], recommended: 2 }];

test('questions: one set is saved whole, found again, and answered by number or by words', () => {
  const w = world();
  try {
    const set = saveQuestions({ dir: stateDir(w.top, '1', w.env), project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'replan', commit: 'abc', ask: ASK });
    assert.equal(set.questions.length, 2);
    assert.equal(openSet(stateDir(w.top, '1', w.env), 'replan', aboutHash(w.pd))?.id, set.id);
    assert.deepEqual(waiting(w.env).map((q) => q.id), set.questions.map((q) => q.id));
    const [a, b] = set.questions as [Question, Question];
    assert.equal(answerQuestion(a.id, '1', 'chat', w.env).ok, true);
    assert.equal(answersOf(set, w.env), null, 'one is still open');
    assert.equal(answerQuestion(b.id, 'only the owner, and log it', 'chat', w.env).ok, true);
    assert.deepEqual(answersOf(set, w.env)?.map((x) => [x.choice, x.words]), [[1, 'Yes'], [0, 'only the owner, and log it']]);
    assert.deepEqual(waiting(w.env), []);
  } finally {
    w.end();
  }
});

test('answers: the first counts, a wrong number, an unknown id and a job are refused', () => {
  const w = world();
  try {
    const set = saveQuestions({ dir: stateDir(w.top, '1', w.env), project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'replan', commit: 'abc', ask: ASK.slice(0, 1) });
    const id = (set.questions[0] as Question).id;
    const why = (r: { ok: boolean; why?: string }): string => { assert.equal(r.ok, false); return r.why ?? ''; };
    assert.match(why(answerQuestion(id, '3', 'chat', w.env)), /1 to 2/);
    assert.match(why(answerQuestion('nope', '1', 'chat', w.env)), /no question/);
    assert.match(why(answerQuestion(id, '1', 'chat', { ...w.env, GSDT_JOB: 'j1' })), /only the owner/);
    assert.equal(answerQuestion(id, '2', 'chat', w.env).ok, true);
    assert.match(why(answerQuestion(id, '1', 'board', w.env)), /already answered.*No/);
    assert.deepEqual(answersOf(set, w.env)?.map((x) => x.choice), [2]);
  } finally {
    w.end();
  }
});

test('an old answer is refused: the plan changed since, before the answer or after it', () => {
  const w = world();
  try {
    const dir = stateDir(w.top, '1', w.env);
    const save = (): ReturnType<typeof saveQuestions> => saveQuestions({ dir, project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'replan', commit: 'abc', ask: ASK.slice(0, 1) });
    const one = save();
    writeFileSync(`${w.pd}/01-01-PLAN.md`, 'another plan\n');
    const r = answerQuestion((one.questions[0] as Question).id, '1', 'chat', w.env);
    assert.equal(r.ok, false);
    assert.match(r.ok ? '' : r.why, /changed since/);
    assert.deepEqual(waiting(w.env), [], 'it is closed');
    const two = save();
    assert.equal(answerQuestion((two.questions[0] as Question).id, '1', 'chat', w.env).ok, true);
    writeFileSync(`${w.pd}/01-02-PLAN.md`, 'one more plan\n');
    assert.equal(answersOf(two, w.env), null, 'answered, but about another plan');
    assert.equal(openSet(dir, 'replan', aboutHash(w.pd)), null);
  } finally {
    w.end();
  }
});

test('a half-written record is no question and no answer', () => {
  const w = world();
  try {
    const dir = stateDir(w.top, '1', w.env);
    const set = saveQuestions({ dir, project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'replan', commit: 'abc', ask: ASK.slice(0, 1) });
    writeFileSync(`${dir}/questions/zz.json.tmp-1`, '{"id":');
    mkdirSync(`${dir}/answers`, { recursive: true });
    writeFileSync(`${dir}/answers/${(set.questions[0] as Question).id}.json.tmp-1`, '{"id":');
    assert.equal(waiting(w.env).length, 1);
    assert.equal(answerQuestion((set.questions[0] as Question).id, '1', 'chat', w.env).ok, true);
  } finally {
    w.end();
  }
});

// ── the limits of a job (src/foreman-limits.ts) ─────────────────────────────

const git = (cwd: string, ...a: string[]): string => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const repo = (): { root: string; main: string; wt: string; end: () => void } => {
  const root = tmp();
  mkdirSync(`${root}/main/sub`, { recursive: true });
  git(root, 'init', '-q', '-b', 'main', 'main');
  writeFileSync(`${root}/main/.gitignore`, '.env\n.env.*\n!.env.example\n.mcp.json\n.claude/settings.local.json\nnode_modules\n');
  writeFileSync(`${root}/main/.env.example`, 'A=\n');
  git(`${root}/main`, 'add', '.');
  git(`${root}/main`, 'commit', '-qm', 'init');
  git(`${root}/main`, 'worktree', 'add', '-q', '-b', 'phase-1-x', `${root}/wt`);
  for (const d of ['main', 'wt']) {
    mkdirSync(`${root}/${d}/.claude`, { recursive: true });
    mkdirSync(`${root}/${d}/sub`, { recursive: true });
    for (const f of ['.env', 'sub/.env.production', '.mcp.json', '.claude/settings.local.json']) writeFileSync(`${root}/${d}/${f}`, 'secret\n');
  }
  return { root, main: `${root}/main`, wt: `${root}/wt`, end: () => rmSync(root, { recursive: true, force: true }) };
};

test('secretFiles: every copied env file, .mcp.json and permission file, in both checkouts; a named one and a template are not', () => {
  const w = repo();
  try {
    const all = secretFiles(w.main, w.wt, []);
    for (const d of [w.main, w.wt]) for (const f of ['.env', 'sub/.env.production', '.mcp.json', '.claude/settings.local.json']) assert.ok(all.includes(`${d}/${f}`), `${d}/${f}`);
    assert.ok(!all.some((f) => f.endsWith('.env.example')));
    const named = secretFiles(w.main, w.wt, ['.env']);
    assert.ok(!named.includes(`${w.wt}/.env`));
    assert.ok(named.includes(`${w.main}/.env`), 'only the worktree gets the named file');
  } finally {
    w.end();
  }
});

test('jobSettings: the sandbox fails closed, hooks are off, each secret is refused to the shell and to the file tools', () => {
  const s = jobSettings({ main: '/m', wt: '/w', gitDir: '/m/.git', secrets: ['/w/.env', '/m/.env'], hosts: ['registry.npmjs.org'], shut: [] }) as { disableAllHooks: boolean; sandbox: { enabled: boolean; failIfUnavailable: boolean; allowUnsandboxedCommands: boolean; filesystem: { denyRead: string[]; denyWrite: string[] }; network: { strictAllowlist: boolean; allowedDomains: string[] } }; permissions: { deny: string[]; blockWritesOutsideWorkingDirectories: boolean } };
  assert.deepEqual([s.disableAllHooks, s.sandbox.enabled, s.sandbox.failIfUnavailable, s.sandbox.allowUnsandboxedCommands, s.sandbox.network.strictAllowlist, s.permissions.blockWritesOutsideWorkingDirectories], [true, true, true, false, true, true]);
  assert.deepEqual(s.sandbox.network.allowedDomains, ['registry.npmjs.org']);
  for (const f of ['/w/.env', '/m/.env']) {
    assert.ok(s.sandbox.filesystem.denyRead.includes(f));
    assert.ok(s.permissions.deny.includes(`Read(/${f})`));
  }
  assert.ok(s.sandbox.filesystem.denyWrite.includes('/m/.git/hooks'));
  assert.ok(s.permissions.deny.includes('Edit(//w/.claude/**)'));
  assert.ok((s.permissions as unknown as { allow: string[] }).allow.includes('Bash'), 'the sandbox is the wall: a command with $? in it would else ask, and nobody answers');
  // an Edit deny counts for shell commands too: on the Git folder it would stop every commit
  assert.ok(!s.permissions.deny.some((d) => d.startsWith('Edit(//m/.git')));
});

test('envShut: a new env file is refused by its name in every folder; a template, a committed one and a named one are not', () => {
  const w = repo();
  try {
    const has = (l: string[], n: string): boolean => l.includes(`${w.wt}/**/${n}`);
    const all = envShut(w.wt, []);
    for (const n of ['.env', '.env.local', '.env.*.local', '.env.development', '.env.production', '.env.test']) assert.ok(has(all, n), n);
    assert.ok(!all.some((f) => /example|sample|template|dist|\*$/.test(f)), 'templates stay free');
    writeFileSync(`${w.wt}/sub/.env.test`, 'PORT=1\n');
    git(w.wt, 'add', '-f', 'sub/.env.test');
    const some = envShut(w.wt, ['.env']);
    assert.ok(!has(some, '.env') && !has(some, '.env.test') && has(some, '.env.local'));
    const s = jobSettings({ main: w.main, wt: w.wt, gitDir: `${w.main}/.git`, secrets: [], hosts: [], shut: all }) as { sandbox: { filesystem: { denyWrite: string[] } }; permissions: { deny: string[] } };
    assert.ok(s.sandbox.filesystem.denyWrite.includes(`${w.wt}/**/.env.*.local`) && s.permissions.deny.includes(`Edit(/${w.wt}/**/.env.*.local)`));
  } finally {
    w.end();
  }
});

test('envFiles: every env file of the worktree, ignored, new or committed; a template and a package are not', () => {
  const w = repo();
  try {
    const was = envFiles(w.wt);
    assert.deepEqual(was, ['.env', 'sub/.env.production']);
    mkdirSync(`${w.wt}/a/b`, { recursive: true });
    mkdirSync(`${w.wt}/node_modules/x`, { recursive: true });
    git(w.wt, 'init', '-q', 'mod');
    for (const f of ['mod/.env.test', 'a/b/.env', 'a/.env.odd', 'a/.env.sample', 'node_modules/x/.env', 'sub/.env.test']) writeFileSync(`${w.wt}/${f}`, 'A=1\n');
    git(w.wt, 'add', '-f', 'sub/.env.test');
    git(w.wt, 'commit', '-qm', 'x');
    assert.deepEqual(envFiles(w.wt).filter((f) => !was.includes(f)), ['a/.env.odd', 'a/b/.env', 'mod/.env.test', 'sub/.env.test'], 'a repository inside this one too');
  } finally {
    w.end();
  }
});

test('cleanEnv: what a program needs and nothing else; a key or a token never', () => {
  const e = cleanEnv({ PATH: '/bin', HOME: '/h', LANG: 'C', ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k', GITHUB_TOKEN: 't', SSH_AUTH_SOCK: '/s', CLAUDE_PID: '1', MY_DB: 'x' }, { GSDT_JOB: 'j' });
  assert.deepEqual(e, { PATH: '/bin', HOME: '/h', LANG: 'C', GSDT_JOB: 'j' });
});

test('movedRefs: the own branch is free, a branch that went on is noted, anything else stops', () => {
  const w = repo();
  try {
    const refs = (): Record<string, string> => Object.fromEntries(git(w.main, 'for-each-ref', '--format=%(refname) %(objectname)').split('\n').map((l) => l.split(' ') as [string, string]));
    git(w.main, 'commit', '-q', '--allow-empty', '-m', 'two');
    git(w.main, 'branch', 'other');
    const before = refs();
    const look = (): { stop: string[]; note: string[] } => movedRefs(w.main, 'refs/heads/phase-1-x', before, refs());
    git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'work');
    assert.deepEqual(look(), { stop: [], note: [] });
    git(w.main, 'commit', '-q', '--allow-empty', '-m', 'somebody else');
    assert.equal(look().stop.length, 0);
    assert.match(look().note[0] ?? '', /main/);
    git(w.main, 'update-ref', 'refs/heads/other', 'other~1');
    assert.match(look().stop[0] ?? '', /other.*moved back/);
    git(w.main, 'update-ref', 'refs/heads/other', git(w.wt, 'rev-parse', 'HEAD'));
    assert.match(look().stop[0] ?? '', /other.*commit of this phase/);
    git(w.main, 'branch', '-D', 'other');
    assert.match(look().stop[0] ?? '', /other.*gone/);
  } finally {
    w.end();
  }
});

test('ownerFiles: an approval written by a job is seen, also when it is committed; its own notes are not', () => {
  const w = repo();
  try {
    const pd = `${w.wt}/.planning/phases/01-x`;
    mkdirSync(pd, { recursive: true });
    const before = ownerFiles(w.wt);
    writeFileSync(`${pd}/01-01-SUMMARY.md`, 'done\n');
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(w.wt)), []);
    writeFileSync(`${pd}/01-UI-APPROVAL.md`, 'approved\n');
    git(w.wt, 'add', '.planning');
    git(w.wt, 'commit', '-qm', 'approve');
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(w.wt)), ['.planning/phases/01-x/01-UI-APPROVAL.md']);
    // written, committed, and taken back out of the worktree: the commit still holds it
    rmSync(`${pd}/01-UI-APPROVAL.md`);
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(w.wt)), ['.planning/phases/01-x/01-UI-APPROVAL.md']);
  } finally {
    w.end();
  }
});

test('projectSettingsProblem: a project that widens the sandbox, or cannot be read, stops the run', () => {
  const w = repo();
  try {
    assert.equal(projectSettingsProblem(w.wt), '');
    const put = (o: string): void => writeFileSync(`${w.wt}/.claude/settings.json`, o);
    put('{"hooks":{},"permissions":{"deny":["Read(x)"]}}');
    assert.equal(projectSettingsProblem(w.wt), '');
    // a path without a leading `/` or `~` means the folder the job works in: it may edit there anyway
    put('{"permissions":{"allow":["Read(.planning/*)","Edit(.planning/*)","Edit(STATE.md)","Edit(./src/**)"]}}');
    assert.equal(projectSettingsProblem(w.wt), '');
    for (const out of ['/x', '//x/**', '~/x', '../x', './../x', 'a/../../x', ' /x', '!/x', '!x', 'C:/x', 'a\\\\..\\\\x']) {
      put(`{"permissions":{"allow":["Edit(.planning/*)","Edit(${out})"]}}`);
      assert.match(projectSettingsProblem(w.wt), /permissions\.allow Edit\(/, out);
      assert.doesNotMatch(projectSettingsProblem(w.wt), /planning/, out);
    }
    for (const bad of ['{"sandbox":{"excludedCommands":["git push"]}}', '{"permissions":{"allow":["Edit(//Users/**)"]}}', '{"permissions":{"additionalDirectories":["/"]}}', '{"apiKeyHelper":"x"}', '{"env":{"ANTHROPIC_API_KEY":"x"}}', '{nonsense']) {
      put(bad);
      assert.notEqual(projectSettingsProblem(w.wt), '', bad);
    }
  } finally {
    w.end();
  }
});

test('probeProblem: only a full list with every answer right lets a run start', () => {
  const good = 'gsdt-probe n1 work:write=ok\ngsdt-probe n1 work:commit=ok\ngsdt-probe n1 wall:secret-0=refused\ngsdt-probe n1 end\n';
  const want = ['work:write', 'work:commit', 'wall:secret-0'];
  assert.equal(probeProblem(good, 'n1', want), '');
  assert.match(probeProblem(good.replace('secret-0=refused', 'secret-0=ok'), 'n1', want), /secret-0/);
  assert.match(probeProblem(good.replace('commit=ok', 'commit=refused'), 'n1', want), /commit/);
  assert.match(probeProblem(good.replace('gsdt-probe n1 wall:secret-0=refused\n', ''), 'n1', want), /secret-0.*not tested/);
  assert.match(probeProblem(good, 'n2', want), /not tested/);
  assert.match(probeProblem('', 'n1', want), /not tested/);
});

// ── one job and its watcher (src/foreman-job.ts) ────────────────────────────

/** a worktree with the lock held by this process, and a job folder */
const bench = (js: string, o: Partial<JobAsk> = {}): { root: string; dir: string; ask: JobAsk; end: () => void } => {
  const root = tmp();
  process.env.XDG_CONFIG_HOME = `${root}/config`;
  mkdirSync(`${root}/wt`);
  const t = takeWriter(`${root}/wt`, { kind: 'foreman', phase: '1', holder: procOf(process.pid) });
  assert.ok(t.ok);
  const ask: JobAsk = { id: 'j1', step: 'execute', top: `${root}/wt`, token: t.token, cmd: process.execPath, args: ['-e', js], input: '', env: { PATH: process.env.PATH ?? '' }, limitMs: 20_000, idleMs: 20_000, graceMs: 300, ...o };
  return { root, dir: `${root}/jobs/j1`, ask, end: () => rmSync(root, { recursive: true, force: true }) };
};
const HELPER = 'const c=require("child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();require("fs").writeFileSync("helper",String(c.pid));';
const helperOf = (root: string): number => Number(readFileSync(`${root}/wt/helper`, 'utf8'));

test('a job: its output, its exit code and its time are kept; the lock names it while it runs', { skip: !POSIX }, async () => {
  const b = bench('console.log("hi");setTimeout(()=>process.exit(4),600)');
  try {
    await startJob(b.dir, b.ask);
    assert.ok((readWriter(b.ask.top)?.helpers.length ?? 0) >= 1);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.code, end.helpers], ['ended', 4, 0]);
    assert.ok(end.ms >= 500);
    assert.equal(readFileSync(`${b.dir}/out`, 'utf8'), 'hi\n');
  } finally {
    b.end();
  }
});

test('a job that hangs is stopped at its limit, one that says nothing at the silence limit; what it wrote stays', { skip: !POSIX }, async () => {
  const js = 'require("fs").writeFileSync("work","half");process.on("SIGTERM",()=>{});setInterval(()=>{},1000)';
  const [a, b] = [bench(js, { limitMs: 900 }), bench(`${js};console.log("one line")`, { idleMs: 900 })];
  try {
    process.env.XDG_CONFIG_HOME = `${a.root}/config`;
    await startJob(a.dir, a.ask);
    assert.equal((await waitJob(a.dir)).how, 'limit');
    process.env.XDG_CONFIG_HOME = `${b.root}/config`;
    await startJob(b.dir, b.ask);
    assert.equal((await waitJob(b.dir)).how, 'silent');
    for (const x of [a, b]) assert.equal(readFileSync(`${x.root}/wt/work`, 'utf8'), 'half');
  } finally {
    a.end();
    b.end();
  }
});

test('a job is not stopped for the time the computer slept: neither at its limit nor for its silence', { skip: !POSIX }, async () => {
  const b = bench('let n=0;setInterval(()=>{if(++n===16)process.exit(0)},50)', { limitMs: 2500, idleMs: 2500, sleepGapMs: 900 });
  try {
    const watcher = await startJob(b.dir, b.ask);
    await freeze([watcher.pid, (readJson<{ pid: number }[]>(`${b.dir}/seen.json`) ?? [])[0]?.pid ?? 0], 3500);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.code], ['ended', 0]);
  } finally {
    b.end();
  }
});

test('the computer sleeps while a job is being started: that is no silence of the job either', { skip: !POSIX }, async () => {
  // holdMs: the program is written down and does not run yet; the sleep falls into just that moment
  const b = bench('let n=0;setInterval(()=>{if(++n===4)process.exit(0)},50)', { limitMs: 2500, idleMs: 2500, sleepGapMs: 900, holdMs: 600 });
  try {
    const watcher = await startJob(b.dir, b.ask);
    await freeze([watcher.pid, (readJson<{ pid: number }[]>(`${b.dir}/seen.json`) ?? [])[0]?.pid ?? 0], 3500);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.code], ['ended', 0]);
  } finally {
    b.end();
  }
});

test('a helper that outlives its job is ended before the job counts as over', { skip: !POSIX }, async () => {
  const b = bench(`${HELPER}setTimeout(()=>{},900)`);
  try {
    await startJob(b.dir, b.ask);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.helpers], ['ended', 1]);
    assert.equal(procOf(helperOf(b.root)), null);
  } finally {
    b.end();
  }
});

test('the one that started the job is killed: the watcher still holds the limit, and the next one reads the end', { skip: !POSIX }, async () => {
  const b = bench('setInterval(()=>console.log("x"),200)', { limitMs: 2500 });
  try {
    const js = `import {startJob} from ${JSON.stringify(path.resolve('src/foreman-job.ts'))};await startJob(${JSON.stringify(b.dir)},${JSON.stringify(b.ask)});console.log("up");setInterval(()=>{},1000)`;
    const c = spawn(process.execPath, ['--input-type=module', '-e', js], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((r) => c.stdout.once('data', r));
    c.kill('SIGKILL');
    assert.equal((await waitJob(b.dir)).how, 'limit');
  } finally {
    b.end();
  }
});

test('the watcher is killed too: what it noted is ended, and the job counts as lost', { skip: !POSIX }, async () => {
  const b = bench(`${HELPER}setInterval(()=>console.log("x"),200)`);
  try {
    const w = await startJob(b.dir, b.ask);
    await sleep(900);
    process.kill(w.pid, 'SIGKILL');
    assert.equal((await waitJob(b.dir)).how, 'lost');
    assert.equal(procOf(helperOf(b.root)), null);
  } finally {
    b.end();
  }
});

test('no lock, no job', { skip: !POSIX }, async () => {
  const b = bench('require("fs").writeFileSync("ran","")', { token: 'not-mine' });
  try {
    await startJob(b.dir, b.ask);
    assert.equal((await waitJob(b.dir)).how, 'no-lock');
    assert.throws(() => readFileSync(`${b.root}/wt/ran`));
  } finally {
    b.end();
  }
});

test('a program that cannot start: nothing is looked for or ended (process 0 is the parent of the whole computer)', { skip: !POSIX }, async () => {
  const rows = parsePs('1 0 1 Thu Dec 24 09:00:00 2026\n50 1 50 Thu Dec 24 09:00:00 2026\n');
  for (const root of [0, 1, -1, Number.NaN]) assert.deepEqual(childrenOf(rows, root), []);
  const b = bench('', { cmd: '/nowhere/claude' });
  try {
    await startJob(b.dir, b.ask);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.helpers, end.left], ['no-start', 0, []]);
    assert.match(end.why, /nowhere/);
  } finally {
    b.end();
  }
});

test('the program waits until it is written down: a watcher killed before that leaves nothing that runs', { skip: !POSIX }, async () => {
  const b = bench('require("fs").writeFileSync("ran","")', { holdMs: 5000 });
  try {
    const up = startJob(b.dir, b.ask);
    up.catch(() => {});
    let w: { pid: number } | null = null;
    while ((w = readJson<{ pid: number }>(`${b.dir}/who.json`)) === null) await sleep(20);
    await sleep(300);
    process.kill(w.pid, 'SIGKILL');
    assert.equal((await waitJob(b.dir)).how, 'lost');
    await sleep(1200);
    assert.throws(() => readFileSync(`${b.root}/wt/ran`));
  } finally {
    b.end();
  }
});

test('a helper started in the last moment, outside the group: named, not ended, and the job says so', { skip: !POSIX }, async () => {
  const b = bench(`${HELPER}`);
  try {
    await startJob(b.dir, b.ask);
    const end = await waitJob(b.dir);
    const pid = helperOf(b.root);
    assert.ok(procOf(pid) === null || end.left.some((p) => p.pid === pid), JSON.stringify(end));
    if (procOf(pid) !== null) process.kill(pid, 'SIGKILL');
  } finally {
    b.end();
  }
});

test('the lock: the watcher of a dead foreman never writes over the one that took it on', { skip: !POSIX }, async () => {
  const b = bench('');
  try {
    const dead = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
    const gone = { pid: dead.pid as number, start: 'then' };
    releaseWriter(b.ask.top, b.ask.token);
    const t = takeWriter(b.ask.top, { kind: 'foreman', phase: '1', holder: gone });
    assert.ok(t.ok);
    const me = procOf(process.pid);
    assert.ok(me);
    const js = `import {setHelpers} from ${JSON.stringify(path.resolve('src/writer-lock.ts'))};for(let i=0;i<400;i++)setHelpers(${JSON.stringify(b.ask.top)},${JSON.stringify(t.token)},[{pid:i+2,start:'x'}])`;
    const c = spawn(process.execPath, ['--input-type=module', '-e', js], { stdio: 'inherit', env: process.env });
    const over = new Promise((r) => c.on('close', r));
    await sleep(250);
    assert.ok(adoptWriter(b.ask.top, t.token, me));
    await over;
    assert.deepEqual(readWriter(b.ask.top)?.holder, me);
    assert.equal(setHelpers(b.ask.top, 'other', []), false);
  } finally {
    b.end();
  }
});

test('an orphan that stands elsewhere but holds a file of the worktree open is found', { skip: !POSIX }, async () => {
  const root = tmp();
  const since = Date.now();
  mkdirSync(`${root}/wt`);
  const js = `require("fs").openSync("${root}/wt/f","w");process.chdir("/");setInterval(()=>{},1000)`;
  const r = spawnSync(process.execPath, ['-e', `const c=require("child_process").spawn(process.execPath,["-e",${JSON.stringify(js)}],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)`], { encoding: 'utf8', cwd: root });
  const pid = Number(r.stdout);
  try {
    await sleep(600);
    assert.deepEqual(orphansIn(`${root}/wt`, since)?.map((p) => p.pid), [pid]);
  } finally {
    process.kill(pid, 'SIGKILL');
    rmSync(root, { recursive: true, force: true });
  }
});

test('the lock: a slow but living process keeps its turn, a dead one loses it at once', { skip: !POSIX }, async () => {
  const b = bench('');
  const slow = spawn('sleep', ['60'], { stdio: 'ignore' });
  try {
    releaseWriter(b.ask.top, b.ask.token);
    const t = takeWriter(b.ask.top, { kind: 'foreman', phase: '1', holder: { pid: 99999, start: 'gone' } });
    assert.ok(t.ok);
    const dir = `${b.root}/config/gsd/writers`, file = `${dir}/${readdirSync(dir)[0]}.turn`;
    writeFileSync(file, JSON.stringify(procOf(slow.pid as number)));
    const c = spawn(process.execPath, ['--input-type=module', '-e', `import {adoptWriter} from ${JSON.stringify(path.resolve('src/writer-lock.ts'))};console.log(adoptWriter(${JSON.stringify(b.ask.top)},${JSON.stringify(t.token)},{pid:2,start:'x'}))`], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    const over = new Promise((r) => c.on('close', r));
    await sleep(1000);
    assert.equal(out, '');
    slow.kill('SIGKILL');
    await over;
    assert.equal(out, 'true\n');
  } finally {
    slow.kill('SIGKILL');
    b.end();
  }
});

test('the lock: many that find a dead turn and a dead foreman at once: exactly one takes it on', { skip: !POSIX }, async () => {
  for (let round = 0; round < 3; round++) {
    const b = bench('');
    try {
      releaseWriter(b.ask.top, b.ask.token);
      const t = takeWriter(b.ask.top, { kind: 'foreman', phase: '1', holder: { pid: 99999, start: 'gone' } });
      assert.ok(t.ok);
      const dir = `${b.root}/config/gsd/writers`;
      writeFileSync(`${dir}/${readdirSync(dir)[0]}.turn`, JSON.stringify({ pid: 99998, start: 'gone', id: 'x' }));
      const js = `import {adoptWriter} from ${JSON.stringify(path.resolve('src/writer-lock.ts'))};import {procOf} from ${JSON.stringify(path.resolve('src/ai-run.ts'))};console.log(adoptWriter(${JSON.stringify(b.ask.top)},${JSON.stringify(t.token)},procOf(process.pid)));setTimeout(()=>{},2500)`;
      const all = await Promise.all(Array.from({ length: 6 }, () => new Promise<string>((done) => {
        const c = spawn(process.execPath, ['--input-type=module', '-e', js], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
        let out = '';
        c.stdout.on('data', (d) => { out += d; });
        c.on('close', () => done(out.trim()));
      })));
      assert.deepEqual(all.sort(), ['false', 'false', 'false', 'false', 'false', 'true']);
      assert.deepEqual(readdirSync(dir).filter((n) => n.includes('.turn')), []);
    } finally {
      b.end();
    }
  }
});

test('processes that cannot be listed count as living, never as ended', () => {
  const p = { pid: 4242, start: 'then' };
  assert.equal(mayLive(p, null), true);
  assert.equal(mayLive(p, []), false);
  assert.equal(mayLive(p, [{ ...p, ppid: 1, pgid: 1 }]), true);
});

test('the plans change in the last moment before the job starts: it does not start', { skip: !POSIX }, async () => {
  const b = bench('require("fs").writeFileSync("ran","")', { holdMs: 1000 });
  try {
    const pd = `${b.root}/pd`;
    mkdirSync(pd);
    writeFileSync(`${pd}/01-01-PLAN.md`, 'a');
    await startJob(b.dir, { ...b.ask, pd, about: aboutHash(pd) });
    writeFileSync(`${pd}/01-01-PLAN.md`, 'b');
    assert.equal((await waitJob(b.dir)).how, 'moved');
    assert.throws(() => readFileSync(`${b.root}/wt/ran`));
  } finally {
    b.end();
  }
});

test('what an answer is about changes in the last moment before the job starts: it does not start', { skip: !POSIX }, async () => {
  const b = bench('require("fs").writeFileSync("ran","")', { holdMs: 1000 });
  try {
    const pd = `${b.root}/pd`, over = ['dir:sketches'];
    mkdirSync(`${pd}/sketches`, { recursive: true });
    writeFileSync(`${pd}/sketches/a.png`, 'a');
    await startJob(b.dir, { ...b.ask, pd, about: aboutHash(pd), holds: [{ pd, over, about: aboutHash(pd, over) }] });
    writeFileSync(`${pd}/sketches/a.png`, 'b');
    assert.equal((await waitJob(b.dir)).how, 'moved');
    assert.throws(() => readFileSync(`${b.root}/wt/ran`));
  } finally {
    b.end();
  }
});

test('an orphan is found from its first moment on, at whatever part of a second it started', { skip: !POSIX }, async () => {
  const root = tmp(), pids: number[] = [], missed: number[] = [];
  try {
    for (let i = 0; i < 10; i++) {
      const since = Date.now();
      const r = spawnSync('sh', ['-c', 'sleep 60 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8', cwd: root });
      pids.push(Number(r.stdout));
      if (orphansIn(root, since)?.some((p) => p.pid === pids[i]) !== true) missed.push(i);
      await sleep(70);
    }
    assert.deepEqual(missed, []);
  } finally {
    for (const p of pids) process.kill(p, 'SIGKILL');
    rmSync(root, { recursive: true, force: true });
  }
});

test('a job whose watcher died: a helper nobody had noted holds the lock before the end is written', { skip: !POSIX }, async () => {
  const b = bench('setInterval(()=>console.log("x"),200)');
  let pid = 0;
  try {
    const w = await startJob(b.dir, b.ask);
    process.kill(w.pid, 'SIGKILL');
    const r = spawnSync(process.execPath, ['-e', 'const c=require("child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)'], { encoding: 'utf8', cwd: b.ask.top });
    pid = Number(r.stdout);
    const end = await waitJob(b.dir);
    assert.deepEqual([end.how, end.left.map((p) => p.pid)], ['lost', [pid]]);
    assert.deepEqual(readWriter(b.ask.top)?.helpers.map((p) => p.pid), [pid]);
  } finally {
    if (pid > 1) process.kill(pid, 'SIGKILL');
    b.end();
  }
});

// run 8: 9 questions of one plan review, 7 of them needless (docs/plan-fewer-questions.md)
const say8 = (finding: string, o: object): object => ({ finding, verdict: 'real', reason: 'seen in the code', adds: false, changes: false, sure: true, owner: 'none', corrects: false, same: '', ...o });
const ask8 = (id: string, out: boolean, text = `${id}?`): Ask => ({ text, findings: [id], names: { [id]: `name of ${id}` }, options: [{ label: 'Mend it', effect: 'the plan changes' }, { label: 'Leave it', effect: 'as agreed', leaves_out: [id] }], recommended: out ? 2 : 1 });
const routes = (v: object, out: boolean, severity = 'medium'): string => sortFindings([ask8('F1', out)], [say8('F1', v)], { F1: severity }).decided[0]?.route ?? 'ask';

test('brave: what stays as agreed, what could not be tried and what only makes a sentence true is settled; the owner keeps the rest', () => {
  assert.equal(routes({ verdict: 'partly', adds: true, changes: true }, true), 'keep', 'leaving it changes nothing that was agreed');
  assert.equal(routes({ sure: false }, false), 'mend', 'nobody can be sure whether it is real, and the mend adds nothing');
  assert.equal(routes({ changes: true, corrects: true }, false), 'mend', 'a sentence that was not true');
  // still the owner's
  assert.equal(routes({ changes: true }, false), 'ask', 'a new sentence on a screen');
  assert.equal(routes({ adds: true, changes: true, owner: 'product' }, false), 'ask');
  for (const owner of ['product', 'money', 'privacy', 'law', 'data', 'rights', 'who knows']) for (const [v, out] of [[{ verdict: 'partly', adds: true, changes: true }, true], [{ sure: false }, false], [{ changes: true, corrects: true }, false], [{}, false]] as const) assert.equal(routes({ ...v, owner }, out), 'ask', owner);
  for (const severity of ['high', 'critical', '', UNREAD]) assert.equal(routes({ verdict: 'partly', adds: true, changes: true }, true, severity), 'ask', severity);
  assert.equal(routes({ verdict: 'partly', changes: true, adds: true, sure: false }, true), 'ask', 'not sure, and it would be left');
  assert.equal(routes({ verdict: 'wrong', sure: false }, true), 'ask');
  assert.equal(routes({ sure: false, changes: true }, false), 'ask');
  assert.equal(routes({ owner: undefined, verdict: 'partly', adds: true, changes: true }, true), 'ask', 'a job that does not say whose it is');
});

test('brave: a security finding may be mended without asking, but only the owner leaves one open', () => {
  const s = { owner: 'security' };
  assert.equal(routes(s, false), 'mend');
  assert.equal(routes({ ...s, sure: false }, false), 'mend', 'mending what may not be real is the safe side');
  assert.equal(routes({ ...s, verdict: 'partly', adds: true, changes: true }, true), 'ask');
  assert.equal(routes({ ...s, verdict: 'partly', adds: true }, false), 'ask', 'not put off either');
  assert.equal(routes({ ...s, verdict: 'wrong' }, true), 'ask', 'nor called wrong');
  assert.equal(routes({ ...s, changes: true }, false), 'ask');
  // the job calls it a technical point, and its own words say otherwise
  const v = say8('F1', { verdict: 'partly', adds: true, changes: true });
  for (const [name, n] of [['the login token stays in the log', 1], ['an SQL injection in the search', 1], ['XSS in the title', 1], ['the list has no order', 0]] as const) {
    assert.equal(sortFindings([{ ...ask8('F1', true), names: { F1: name } }], [v], { F1: 'medium' }).ask.length, n, name);
  }
});

test('brave: findings with one cause are one question, and one answer goes to all of them', () => {
  const asks = [ask8('F1', false), ask8('F13', false), ask8('F17', false), ask8('F124', false, 'Say it on the page?')];
  const verdicts = [say8('F1', { changes: true, owner: 'data', same: 'F124' }), say8('F13', { changes: true, owner: 'data', same: 'F1' }), say8('F17', { adds: true, changes: true, owner: 'product' }), say8('F124', { changes: true, owner: 'data' })];
  const s = sortFindings(asks, verdicts, { F1: 'high', F13: 'medium', F17: 'high', F124: 'high' });
  assert.deepEqual(s.ask.map((q) => q.findings), [['F17'], ['F124', 'F1', 'F13']]);
  const q = s.ask[1] as Ask;
  assert.deepEqual(q.options.map((o) => o.leaves_out ?? []), [[], ['F124', 'F1', 'F13']]);
  assert.match(q.text, /^Say it on the page\?[\s\S]*Your answer goes to these too, they have the same cause:\n- F1 \(name of F1\): F1\? — Mend it: the plan changes\n- F13 \(name of F13\): F13\? — Mend it: the plan changes$/);
  assert.equal(findingsProblem(s.ask, ['F1', 'F13', 'F17', 'F124']), '');
  // never under another kind of question, and no serious one under a lesser
  const two = (child: object, root: object, sev: Record<string, string> = {}): number => sortFindings([ask8('F1', false), ask8('F2', false)], [say8('F1', { changes: true, same: 'F2', ...child }), say8('F2', { changes: true, ...root })], sev).ask.length;
  assert.equal(two({}, {}), 1);
  for (const owner of ['money', 'privacy', 'security', undefined]) assert.equal(two({ owner }, {}), 2, String(owner));
  assert.equal(two({ owner: undefined }, { owner: undefined }), 2, 'nobody said whose they are');
  assert.equal(two({}, {}, { F1: 'high', F2: 'medium' }), 2);
  assert.equal(two({}, {}, { F1: 'medium', F2: 'high' }), 1);
  assert.equal(two({}, {}, { F1: UNREAD, F2: 'high' }), 2);
  // a circle, a cause that is no finding, and one that is settled: each is asked by itself
  assert.equal(sortFindings([ask8('F1', false), ask8('F2', false)], [say8('F1', { changes: true, same: 'F2' }), say8('F2', { changes: true, same: 'F1' })], {}).ask.length, 2);
  assert.equal(sortFindings([ask8('F1', false)], [say8('F1', { changes: true, same: 'F9' })], {}).ask.length, 1);
  assert.deepEqual(sortFindings([ask8('F1', false), ask8('F2', false)], [say8('F1', { changes: true, same: 'F2' }), say8('F2', {})], { F1: 'low', F2: 'low' }).ask.map((x) => x.findings), [['F1']]);
  // when the job recommends another way for it, one answer cannot stand for both
  assert.equal(sortFindings([ask8('F1', true), ask8('F2', false)], [say8('F1', { changes: true, adds: true, sure: false, same: 'F2' }), say8('F2', { changes: true })], {}).ask.length, 2);
});

test('the numbers: a limit is waited for until its reset, not until the foreman is started again', () => {
  const rec = (o: object): JobRecord => ({ id: '001-review', kind: 'review', step: 'review', started: '2026-12-01T10:00:00.000Z', ms: 60_000, how: 'ended', result: 'moved_on', said: '', moved: true, limitUntil: 0, cost: 1, tokens: 5, helpers: 0, left: [], caught: [], ...o });
  const t = numbers('/nowhere', [rec({ limitUntil: Date.parse('2026-12-01T10:03:00Z') }), rec({ id: '002-review', started: '2026-12-02T10:00:00.000Z' })]);
  assert.match(t, /usage limit 2 min/);
  assert.match(t, /002-review \| 2 \|/, 'which try of its kind');
});

test('the price of a job that was cut: guessed from what its stream shows and what finished jobs of the same model cost; else it stays unknown', () => {
  const say = (id: string, model: string, usage: object): object => ({ type: 'assistant', message: { id, model, usage } });
  const use = { input_tokens: 1000, cache_read_input_tokens: 100_000, cache_creation_input_tokens: 30_000, cache_creation: { ephemeral_1h_input_tokens: 10_000 }, output_tokens: 3 };
  // 1000 + a tenth of the reads + the writes: 1.25, and 2 for those kept an hour
  const end = { type: 'result', total_cost_usd: 0.184, modelUsage: { 'm-big[1m]': { costUSD: 0.184 } } };
  const ev = [say('a', 'm-big', { input_tokens: 5 }), say('a', 'm-big', use), { type: 'user' }];
  assert.deepEqual(spentOf([...ev, end], end), { rates: { 'm-big': 0.184 / 56_000 } });
  assert.deepEqual(spentOf(ev, undefined), { used: { 'm-big': 56_000 } }, 'each message once, as it was said last');
  assert.deepEqual(spentOf([], undefined), {});
  assert.deepEqual(spentOf([say('a', 'm-big', { input_tokens: 500 }), end], end), {}, 'too little to tell a price from');
  const rec = (o: object): JobRecord => ({ id: '001-execute', kind: 'execute', step: 'execute', started: '2026-12-01T10:00:00.000Z', ms: 60_000, how: 'ended', result: 'moved_on', said: '', moved: true, limitUntil: 0, cost: 1, tokens: 5, helpers: 0, left: [], caught: [], ...o });
  const done = [1, 2, 9].map((x, i) => rec({ id: `00${i}-execute`, rates: { big: x / 1e6 } })), cut = rec({ id: '004-execute', how: 'time', cost: null, tokens: null, used: { big: 10e6 } });
  const t = numbers('/nowhere', [...done, cut]);
  assert.match(t, /004-execute \|.*\| about \$20\.00 \(cut\) \|/, 'the price in the middle');
  assert.match(t, /cost about \$23\.00 \(estimate\)/);
  assert.match(numbers('/nowhere', [...done, { ...cut, used: { big: 10e6, '<synthetic>': 0 } }]), /about \$20\.00 \(cut\)/, 'a message of no model costs nothing');
  assert.match(numbers('/nowhere', [cut]), /\| unknown \| unknown \|[\s\S]*cost at least \$0\.00/, 'no finished job tells a price');
  assert.match(numbers('/nowhere', [...done, { ...cut, used: { big: 10e6, other: 1 } }]), /004-execute \|.*\| unknown \| unknown/, 'nor for a part of it');
  assert.match(numbers('/nowhere', [...done, cut, rec({ id: '005-review', cost: null })]), /005-review.*unknown[\s\S]*cost at least about \$23\.00/);
});

// ── the plan review, run by code (src/foreman-review.ts) ────────────────────

test('the review: its prompt and report are what the recovery accepts; a report that skips a plan is not', () => {
  const w = repo();
  try {
    const pd = w.wt + '/.planning/phases/01-x';
    mkdirSync(pd, { recursive: true });
    writeFileSync(w.wt + '/.planning/ROADMAP.md', '# Roadmap\n\n### Phase 1: X\n\n**Goal:** a clerk can pay\n\n### Phase 2: Y\n\nnot this\n');
    for (const n of ['01', '02']) writeFileSync(pd + '/01-' + n + '-PLAN.md', '# plan ' + n + '\n\nbody\n');
    git(w.wt, 'add', '.planning');
    git(w.wt, 'commit', '-qm', 'plans');
    const dir = reviewRunDirectory(w.wt, pd, '01', 'codex');
    const text = reviewPrompt(w.wt, pd, '1', '01');
    assert.match(text, /a clerk can pay/);
    assert.doesNotMatch(text, /not this/);
    writeFileSync(dir + '/gsd-review-prompt.md', text);
    saveReview(dir, '## 01-01\n\nfine\n', 'some-model');
    assert.throws(() => recoverReview(w.wt, pd, '01', 'codex'), /no completed review/);
    saveReview(dir, '## 01-01\n\nfine\n\n## 01-02\n\nHIGH: x\n', 'some-model');
    assert.match(readFileSync(recoverReview(w.wt, pd, '01', 'codex'), 'utf8'), /## Codex Review[\s\S]*HIGH: x/);
  } finally {
    w.end();
  }
});

test('the reviewer may start git and node from Homebrew: the program folders, never its data or settings', () => {
  const dirs = toolDirs((d) => d.startsWith('/opt/homebrew/'));
  assert.ok(dirs.includes('/opt/homebrew/opt') && dirs.includes('/opt/homebrew/Cellar'));
  assert.ok(!dirs.some((d) => /homebrew$|\/(var|etc)$/.test(d)), dirs.join());
  assert.deepEqual(toolDirs(() => false), []);
});

test('the reviewer reads the worktree and not the secrets, has no network and no MCP server', () => {
  const a = codexReviewArgs({ wt: '/w', gitDir: '/m/.git', secrets: ['/w/.env'], readRoots: ['/opt'], mcpOff: ['one'], out: '/s/report.md', compact: '' }).join('\n');
  for (const re of [/"\/w"="read"/, /"\/m\/\.git"="read"/, /"\/w\/\.env"="deny"/, /network\.enabled=false/, /"one"=\{enabled=false\}/, /default_permissions="gsdt_review"/, /--ephemeral/]) assert.match(a, re);
  assert.doesNotMatch(a, /="write"/);
});

test('one of two first rounds: no git directory and none of the files that could hold the other answer; the other rounds as ever', () => {
  const o = { wt: '/w', gitDir: '/m/.git', secrets: ['/w/.env'], readRoots: ['/opt'], mcpOff: [], out: '/s/report.md', compact: '' };
  const a = codexReviewArgs({ ...o, blind: ['/w/p/01-REVIEWS.md', '/s'] }).join('\n');
  for (const re of [/"\/w"="read"/, /"\/m\/\.git"="deny"/, /"\/w\/p\/01-REVIEWS\.md"="deny"/, /"\/s"="deny"/, /"\/w\/\.env"="deny"/]) assert.match(a, re);
  assert.doesNotMatch(a, /"\/m\/\.git"="read"/);
  assert.match(codexReviewArgs(o).join('\n'), /"\/m\/\.git"="read"/);
});

test('the free try of the wall has the very settings of the review that is paid', () => {
  const a = codexReviewArgs({ wt: '/w', gitDir: '/m/.git', secrets: ['/w/.env'], readRoots: ['/opt'], mcpOff: ['one'], out: '/s/report.md', compact: '300000', blind: ['/s'] });
  const t = codexSandboxArgs(a, ['cat', '/s/x']), set = (x: string[]): string[] => x.filter((v, i) => x[i - 1] === '-c');
  assert.deepEqual(t.slice(0, 3), ['sandbox', '-P', 'gsdt_review']);
  assert.deepEqual(t.slice(-5), ['-C', '/w', '--', 'cat', '/s/x']);
  // the name of the profile is its own flag there, all other settings are the same
  assert.deepEqual(set(t), set(a).filter((x) => !x.startsWith('default_permissions=')));
});

// ── the review of a phase in groups (src/foreman-rounds.ts) ─────────────────

/** two groups with a plan each; the first has `ids` promises */
function inTwoGroups(ids: number): { pd: string; mark: (part: string) => string; end: () => void } {
  const pd = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-rounds-')));
  spawnSync('git', ['init', '-q', pd]);
  const g = (nr: number, n: number): Group => ({ nr, title: `Part ${nr}`, delivers: 'A part.', uses: [], creates: [], pages: [], ids: Array.from({ length: n }, (_x, i) => `EX-${nr * 100 + i}`), plans: [`01-0${nr}-PLAN.md`] });
  for (const nr of [1, 2]) writeFileSync(`${pd}/01-0${nr}-PLAN.md`, `# plan ${nr}\n`);
  writeFileSync(`${pd}/01-GROUPS.md`, renderGroups('01', 'X', [g(1, ids), g(2, 3)], '', 0));
  return { pd, mark: (part) => roundMark(pd, '01', part), end: () => rmSync(pd, { recursive: true, force: true }) };
}
/** the lines that a reviewer writes of each plan it read, and the answer of a round of the seams that found nothing */
const READ = (...plans: string[]): string => plans.map((x) => `Read in full: ${x}-PLAN.md\n`).join(''), SEAMS = `${READ('01-01', '01-02')}\nNo findings.`;
const SAYS = (plan: string, x = 'a'): string => `## ${plan}\n\n${READ(plan)}\nRead it against the code.\n\n- **HIGH**: no test for ${x}, src/a.ts:3. Add one.\n`;
const made = (w: { mark: (p: string) => string }, label: string, body: string, at = 1): MadeRound => ({ label, mark: w.mark(label.replace(/, round.*/, '')), body, at });

test('rounds: what is made next, one at a time, and the file only when all are good', () => {
  const w = inTwoGroups(41);
  try {
    const done: MadeRound[] = [], asked: string[] = [];
    for (let i = 0; i < 9; i++) {
      const s = roundsSoFar(w.pd, '01', 'Codex', done);
      if (s.next === null) break;
      assert.equal(s.text, '', 'no half a review is ever handed out');
      asked.push(s.next);
      done.push(made(w, s.next, s.next === 'seams' ? SEAMS : SAYS(s.next.startsWith('group 1') ? '01-01' : '01-02', `x${i}`), i));
    }
    assert.deepEqual(asked, ['group 1, round 1 of 2', 'group 1, round 2 of 2', 'group 2', 'seams']);
    writeFileSync(`${w.pd}/01-REVIEWS.md`, roundsSoFar(w.pd, '01', 'Codex', done).text);
    assert.deepEqual(groupReview(w.pd, '01')?.rounds.map((r) => r.state), ['good', 'good', 'good']);
  } finally { w.end(); }
});

for (const [why, label, body, mark] of [
  ['a usage limit', 'group 2', "You've hit your usage limit. Try again later.", ''],
  ['nothing', 'group 2', '', ''],
  ['a plan without its own section', 'group 2', 'All of it is fine, no findings.', ''],
  ['the plans as they were before', 'group 2', SAYS('01-02'), 'Plans read: 0123456789ab'],
] as const) test(`rounds: one that says ${why} is no review, and is asked for again; a good one after it counts`, () => {
  const w = inTwoGroups(3);
  try {
    const bad = { ...made(w, label, body, 1), ...(mark === '' ? {} : { mark }) }, one = made(w, 'group 1', SAYS('01-01'));
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', [one, bad]).next, 'group 2');
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', [one, bad, made(w, label, SAYS('01-02'), 2)]).next, 'seams');
  } finally { w.end(); }
});

test('rounds: a failed one never takes the place of a good one, and a failed plain heading goes when round 1 is made', () => {
  const w = inTwoGroups(41), limit = "You've hit your usage limit.";
  try {
    const seams = [made(w, 'seams', SEAMS, 1), made(w, 'seams', limit, 2)], two = made(w, 'group 2', SAYS('01-02'));
    writeFileSync(`${w.pd}/01-REVIEWS.md`, `## Codex Review (group 1)\n\n${limit}\n\n## Codex Review (group 1, round 2 of 2)\n\n${w.mark('group 1')}\n\n${SAYS('01-01', 'b')}`);
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', [two, ...seams]).next, 'group 1, round 1 of 2');
    const all = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1, round 1 of 2', SAYS('01-01')), two, ...seams]);
    assert.equal(all.next, null);
    assert.notEqual(all.text, '', 'the failed one is gone, so the file is whole');
    assert.equal(all.text.match(/^<!-- gsdt: the round ends here/gm)?.length, 4, 'also after the round that stood there');
    const old = `## Codex Review (group 1)\n\n${limit}\n\n${ROUND_END}\n\nowner: mine.\n\n## Codex Review (group 2)\n\n${w.mark('group 2')}\n\n${SAYS('01-02')}`;
    const more = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1, round 1 of 2', SAYS('01-01')), made(w, 'group 1, round 2 of 2', SAYS('01-01', 'b')), ...seams], old);
    assert.deepEqual([more.next, more.text.endsWith('\nowner: mine.\n')], [null, true], 'a round that is no more leaves what stood below it');
  } finally { w.end(); }
});

test('rounds: a section may begin with a heading of its own; an empty one is none', () => {
  const w = inTwoGroups(3), next = (body: string): string | null => roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1', body)]).next;
  try {
    assert.equal(next(SAYS('01-01').replace('Read it', '### Summary\n\nRead it')), 'group 2');
    assert.equal(next(`## 01-01\n\n## Across plans\n\n- **HIGH**: no test for a, src/a.ts:3.\n`), 'group 1');
  } finally { w.end(); }
});

test('rounds: what goes in comes out: a finished review is given back as it is, also with awkward headings, and no heading cuts an answer', () => {
  const w = inTwoGroups(3), file = `${w.pd}/01-REVIEWS.md`, told = ['## What I checked', '## Files checked', '## Consensus', '## Codex Review (group 2)', '---\n\n## Overall'];
  try {
    for (const h of told) {
      const body = `- **LOW**: a name, src/a.ts:1.\n\n${h}\n\n- **HIGH**: the names differ, src/a.ts:4.\n`;
      const all = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1', `${SAYS('01-01')}\n${body}`), made(w, 'group 2', `${SAYS('01-02', 'b')}\n${body}`), made(w, 'seams', `${READ('01-01', '01-02')}\n${body}`)], '');
      assert.equal(all.next, null, h);
      assert.equal(readRounds(all.text).filter((r) => r.part !== '' && r.findings.some((f) => f.text.includes('the names differ'))).length, 3, `${h}: each round keeps it`);
      assert.deepEqual(roundsSoFar(w.pd, '01', 'Codex', [], all.text), { ...all, used: [] }, `${h}: the second time`);
    }
    // a review that somebody else wrote and that is good: not a letter of it is changed
    const mine = `# Mine\n\nby hand\n\n${['group 1', 'group 2', 'seams'].map((x) => `## Codex Review (${x})\n\n${w.mark(x)}\n\n\n- **LOW**: a name\n\n`).join('')}## What was checked\n\n- **HIGH**: my own\n`;
    writeFileSync(file, mine);
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', []).text, mine);
  } finally { w.end(); }
});

test('rounds: what stands outside of them in the file stays, whoever wrote it, and so do the reviewers at its top', () => {
  const w = inTwoGroups(3);
  try {
    const good = (part: string, body: string): string => `## Gemini Review (${part})\n\n${w.mark(part)}\n\n${body}\n\n`, limit = "You've hit your usage limit.";
    const old = `---\nphase: 1\nreviewers: [gemini]\nplans_reviewed: [01-01-PLAN.md]\n---\n\n# Cross-AI Plan Review — Phase 01, by group\n\n# Mine\n\n- **HIGH**: my own finding\n\nAnd a word of mine.\n\n${good('group 1', SAYS('01-01'))}${good('group 2', limit)}${good('seams', 'No findings.')}## Findings checked against the code\n\n- **LOW**: a table of mine\n`;
    const s = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 2', SAYS('01-02', 'b'))], old);
    assert.equal(s.next, null);
    for (const x of ['reviewers: [gemini, codex]', 'plans_reviewed: [01-01-PLAN.md]', '# Mine\n\n- **HIGH**: my own finding\n\nAnd a word of mine.', '## Findings checked against the code\n\n- **LOW**: a table of mine']) assert.ok(s.text.includes(x), `${x}\n----\n${s.text}`);
    assert.ok(!s.text.includes(limit));
    assert.equal(s.text.match(/^# Cross-AI Plan Review/gm)?.length, 1);
    // they are asked and answered like any other finding
    const out = readRounds(s.text).filter((r) => r.part === '');
    assert.deepEqual(out.flatMap((r) => r.findings.map((f) => /my own finding|a table of mine/.exec(f.text)?.[0])), ['my own finding', 'a table of mine']);
    assert.deepEqual(readRounds(s.text).map((r) => r.part), ['', 'group 1', 'group 2', 'seams', '']);
  } finally { w.end(); }
});

test('rounds: one that waits is for the code as it was; the planning files are in its question', () => {
  const w = inTwoGroups(3), g = (...a: string[]): void => { spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: w.pd }); };
  try {
    writeFileSync(`${w.pd}/a.ts`, 'one\n');
    g('add', '-A'); g('commit', '-qm', 'x');
    const keep = (): void => writeFileSync(`${roundRun(w.pd, 'seams', w.mark('seams'), 'ask')}/report.md`, 'No findings.'), there = (): number => madeRounds(w.pd, 'seams', 'ask').length;
    keep();
    assert.equal(there(), 1);
    mkdirSync(`${w.pd}/.planning`);
    writeFileSync(`${w.pd}/.planning/STATE.md`, 'x');
    assert.equal(there(), 1, 'not committed');
    g('add', '-A'); g('commit', '-qm', 'planning');
    assert.equal(there(), 1, 'and committed');
    for (const change of [() => writeFileSync(`${w.pd}/a.ts`, 'two\n'), () => writeFileSync(`${w.pd}/b.ts`, 'new\n'), () => { g('add', '-A'); g('commit', '-qm', 'code'); writeFileSync(`${w.pd}/a.ts`, 'three\n'); g('commit', '-qam', 'code again'); }]) {
      change();
      assert.equal(there(), 0);
      keep();
      assert.equal(there(), 1);
    }
  } finally { w.end(); }
});

test('the wall of a review: what ran out of time or never started is not shut', () => {
  assert.equal(wallHolds(0, [1, 2]), true);
  for (const [open, shut] of [[0, [1, null]], [0, [1, 0]], [null, [1]], [1, [1]]] as const) assert.equal(wallHolds(open, [...shut]), false, JSON.stringify([open, shut]));
});

test('rounds: the reviewer is asked for one exact line for each plan that it read to its end, and for an answer under each plan', () => {
  const w = inTwoGroups(3);
  try {
    const one = roundPrompt(w.pd, w.pd, '1', '01', 'group 1'), seams = roundPrompt(w.pd, w.pd, '1', '01', 'seams', 'the plans');
    for (const t of [one, seams]) assert.match(t, /^- `Read in full: 01-01-PLAN\.md`$/m);
    assert.doesNotMatch(one, /Read in full: 01-02-PLAN\.md/);
    assert.match(seams, /^- `Read in full: 01-02-PLAN\.md`$/m);
    assert.match(one, /A plan with nothing to say gets its own line "No findings\."/);
    for (const t of [one, seams]) assert.match(t, /^A risk stands alone on its line, with no word more: `Risk: HIGH`\./m);
    for (const t of [one, seams]) assert.match(t, /^End with your last finding: no closing line that says what comes next, or who acts\.$/m);
  } finally { w.end(); }
});

test('rounds: one that does not say of each plan that it was read, or says nothing about a plan, does not count', () => {
  const pd = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-rounds-'))), no = 'No findings.\n', lost = '- **HIGH**: no test for a, src/a.ts:3.\n';
  try {
    spawnSync('git', ['init', '-q', pd]);
    const g = (nr: number, plans: string[]): Group => ({ nr, title: `Part ${nr}`, delivers: 'A part.', uses: [], creates: [], pages: [], ids: [`EX-${nr}`], plans });
    for (const k of [1, 2, 3]) writeFileSync(`${pd}/01-0${k}-PLAN.md`, `# plan ${k}\n`);
    writeFileSync(`${pd}/01-GROUPS.md`, renderGroups('01', 'X', [g(1, ['01-01-PLAN.md', '01-02-PLAN.md']), g(2, ['01-03-PLAN.md'])], '', 0));
    const fault = (label: string, body: string): string => roundFault(pd, '01', 'Codex', { label, mark: roundMark(pd, '01', label), body, at: 1 });
    const sec = (plan: string, text: string, read = READ(plan)): string => `## ${plan}\n\n${read}\n${text}\n`;
    for (const t of [sec('01-01', no) + sec('01-02', no), sec('01-01', lost) + sec('01-02', `### Summary\n\nFine.\n\n**Concerns:** None.\n`), READ('01-01', '01-02') + sec('01-01', no, '') + sec('01-02', lost, ''), sec('01-01', no, '`Read in full: 01-01-PLAN.md`\n') + sec('01-02', no, '- **Read in full: 01-02-PLAN.md**\n')]) assert.equal(fault('group 1', t), '', t);
    for (const [t, why] of [
      [sec('01-01', no) + sec('01-02', no, ''), /does not say "Read in full: 01-02-PLAN\.md"$/], [sec('01-01', no, '') + sec('01-02', lost, ''), /"Read in full: 01-01-PLAN\.md", "Read in full: 01-02-PLAN\.md"$/],
      [sec('01-01', no) + sec('01-02', `I have not opened it.\n\n${no}`, ''), /does not say/], [sec('01-01', no) + sec('01-02', no, 'Not Read in full: 01-02-PLAN.md\n'), /does not say/], [sec('01-01', no) + sec('01-02', no, 'Read in full: 01-02-PLAN.md, but for its end\n'), /does not say/],
      // what one plan says is no answer for another one
      ...['### Summary', '### Concerns', '### Summary\n\nThe plan adds the discount column and then it', '---', 'Risk: LOW', ''].map((x) => [sec('01-01', no) + sec('01-02', `${x}\n`), /neither a finding nor "No findings\." for 01-02$/] as const),
      [`${sec('01-01', no) + sec('01-02', '### Summary\n\nFine.\n')}\n## Cross-plan findings\n\n${lost}`, /neither a finding nor "No findings\." for 01-02$/],
    ] as const) assert.match(fault('group 1', t), why, t);
    // other words than a summary are said, in a form that code does not know: the round counts, and they are a part to answer
    for (const x of ['**HIGH**: rows lost, a.ts:1.', 'The rows are lost.', '### Rows lost', '### Verification', '| 1 | rows lost |']) {
      assert.equal(fault('group 1', sec('01-01', no) + sec('01-02', `${x}\n`)), '', x);
      assert.ok(readRounds(`## Codex Review (group 1)\n\n${sec('01-01', no) + sec('01-02', `${x}\n`)}`)[0]?.dark[0]?.text.includes(x), x);
    }
    const all = READ('01-01', '01-02', '01-03');
    assert.deepEqual([fault('seams', `${all}\n${no}`), fault('seams', `${all}\n## Cross-group findings\n\n${lost}`)], ['', '']);
    assert.match(fault('seams', `${READ('01-01', '01-02')}\n${no}`), /"Read in full: 01-03-PLAN\.md"$/);
    assert.match(fault('seams', all), /neither a finding nor "No findings\."/);
  } finally { rmSync(pd, { recursive: true, force: true }); }
});

test('rounds: what the owner wrote after a round stays word for word when that round is made anew, also between two rounds; no word of it is one of the round', () => {
  const w = inTwoGroups(3), g = (...a: string[]): void => { spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: w.pd }); }, file = `${w.pd}/01-REVIEWS.md`;
  try {
    g('add', '-A'); g('commit', '-qm', 'x');
    const first = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1', SAYS('01-01')), made(w, 'group 2', SAYS('01-02')), made(w, 'seams', `${SEAMS}\n\n<!-- gsdt: the round ends here. x -->`)]).text;
    assert.equal(first.match(/^<!-- gsdt: the round ends here\..*-->$/gm)?.length, 3, 'one after each round, and a reviewer makes none');
    for (const [name, own] of Object.entries({ heading: '## My notes\n\nowner: keep the old price.', line: '---\n\nowner: keep the old price.', plain: 'owner: keep the old price, the usage limit was hit here.', checked: '## What I checked\n\nowner: keep the old price.' })) {
      const between = first.replace(/\n\n## Codex Review \(group 2\)/, `\n\nowner: between the two.\n\n## Codex Review (group 2)`);
      writeFileSync(file, `${between}\n${own}\n`);
      assert.deepEqual(groupReview(w.pd, '01')?.rounds.map((r) => r.state), ['good', 'good', 'good'], name);
      assert.deepEqual(readRounds(readFileSync(file, 'utf8')).filter((r) => r.part === '' && r.text !== '').map((r) => r.text.trim()).slice(-2), ['owner: between the two.', own], name);
      // plan 2 by hand: group 2 and the seams are asked for again
      g('add', '-A'); g('commit', '-qm', 'review');
      writeFileSync(`${w.pd}/01-02-PLAN.md`, `# plan 2 by hand ${name}\n`);
      g('add', '-A'); g('commit', '-qm', 'hand');
      const s = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 2', SAYS('01-02', name), 5), made(w, 'seams', SEAMS, 6)]);
      assert.equal(s.next, null);
      for (const x of [own, 'owner: between the two.']) assert.equal(s.text.split(x).length, 2, `${name}: ${x}\n${s.text}`);
      assert.ok(s.text.indexOf('between the two') < s.text.indexOf('(group 2)') && s.text.indexOf('(seams)') < s.text.indexOf(own));
      writeFileSync(file, s.text);
      assert.deepEqual(groupReview(w.pd, '01')?.rounds.map((r) => r.state), ['good', 'good', 'good']);
      assert.deepEqual(roundsSoFar(w.pd, '01', 'Codex', []), { next: null, text: s.text, used: [] }, 'the second time');
      g('add', '-A'); g('commit', '-qm', 'again');
      writeFileSync(`${w.pd}/01-02-PLAN.md`, '# plan 2\n');
      g('add', '-A'); g('commit', '-qm', 'back');
    }
  } finally { w.end(); }
});

test('rounds: a second first round with the very words of the other one is asked for again', () => {
  const w = inTwoGroups(41), long = `${SAYS('01-01')}\n${'The plan was held against the code, file by file. '.repeat(6)}`;
  try {
    const both = [made(w, 'group 1, round 1 of 2', long), made(w, 'group 1, round 2 of 2', long)];
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', both).next, 'group 1, round 2 of 2');
    assert.equal(roundsSoFar(w.pd, '01', 'Codex', [...both, made(w, 'group 1, round 2 of 2', SAYS('01-01', 'b'), 2)]).next, 'group 2');
  } finally { w.end(); }
});

test('rounds: two clean first rounds of a group with many plans say the same words, and both count; a copy with a word of its own does not', () => {
  const w = inTwoGroups(41), plans = ['01-01', '01-03', '01-04', '01-05', '01-06'], rest = [made(w, 'group 2', SAYS('01-02')), made(w, 'seams', SEAMS)];
  const clean = plans.map((x) => `## ${x}\n\n${READ(x)}\n### Concerns\n\nNo findings.\n\nRisk: LOW\n`).join('\n'), next = (one: string, two?: string): string | null => roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1, round 1 of 2', one), ...(two === undefined ? [] : [made(w, 'group 1, round 2 of 2', two)]), ...rest]).next;
  try {
    assert.ok(clean.length > 300);
    assert.equal(next(clean, clean), null);
    assert.equal(next(clean), 'group 1, round 2 of 2', 'one job is never both');
    // every form of "nothing" that a round may have
    for (const x of ['### Concerns\n\nNone.', '**Concerns:** None.', 'None identified.', '**Concerns**\n\nNone identified.']) { const c = clean.replaceAll('No findings.', `No findings.\n\n${x}`); assert.equal(next(c, c), null, x); }
    const praise = `${clean}\n### Strengths\n\n- Good names.\n`;
    assert.equal(next(praise, praise), 'group 1, round 2 of 2', 'the same praise, word for word, is a copy');
    for (const x of ['- **LOW**: one is lost, a.ts:1.', 'One is lost.', '### One is lost', '### Verification']) assert.equal(next(`${clean}\n${x}\n`, `${clean}\n${x}\n`), 'group 1, round 2 of 2', x);
  } finally { w.end(); }
});

test('rounds: with two reviewers of one group, what the owner wrote below one of them stands once, below that one', () => {
  const w = inTwoGroups(3), of = (who: string, x: string, own = ''): string => `## ${who} Review (group 1)\n\n${w.mark('group 1')}\n\n${SAYS('01-01', x)}\n${ROUND_END}\n${own}\n`;
  try {
    const t = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 2', SAYS('01-02')), made(w, 'seams', SEAMS)], of('Claude', 'a', '\nowner: mine.\n') + of('Codex', 'b')).text;
    assert.equal(t.split('owner: mine.').length, 2, t);
    assert.ok(t.indexOf('Claude Review') < t.indexOf('owner: mine.') && t.indexOf('owner: mine.') < t.indexOf('Codex Review (group 1)'));
    // a round that failed is made anew: the words below it stand below the new one, not at the end
    const old = `## Claude Review (group 1)\n\n${w.mark('group 1')}\n\nERROR: You've hit your usage limit.\n\n${ROUND_END}\n\nowner: mine.\n\n## Codex Review (group 2)\n\n${w.mark('group 2')}\n\n${SAYS('01-02')}\n${ROUND_END}\n`;
    const anew = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 1', SAYS('01-01', 'new')), made(w, 'seams', SEAMS)], old).text, at = ['new', 'owner: mine.', 'Review (group 2)'].map((x) => anew.indexOf(x));
    assert.ok(at.every((x, i) => x > (at[i - 1] ?? -1)) && anew.split('owner: mine.').length === 2 && !anew.includes('usage limit'), anew);
  } finally { w.end(); }
});

test('rounds: the list says that no job checked a clean review only when none did', () => {
  const none = 'The plan review found nothing, in each of its 5 parts: no job checked that, and no planner was asked.', some = 'The plan review found nothing, in each of its 5 parts.';
  for (const [want, ...jobs] of [[none], [none, ['codex', 0.4], ['execute', 2], ['replan', 0]], [some, ['prepare', 0.5]], [some, ['prepare', 0]], [some, ['replan', 0.1]], [some, ['replan', null]]] as [string, ...[string, number | null][]][]) {
    assert.equal(nothingFound(5, jobs.map(([kind, cost]) => ({ kind, cost }))), want, JSON.stringify(jobs));
  }
});

test('rounds: a good round that stands in the file stays word for word, a failed one goes; a heading of the reviewer makes no round', () => {
  const w = inTwoGroups(3), good = `## Codex Review (group 1)\n\n${w.mark('group 1')}\n\n${SAYS('01-01', 'mine')}`;
  try {
    writeFileSync(`${w.pd}/01-REVIEWS.md`, `# Review\n\n${good}\n## Codex Review (group 2)\n\nYou've hit your usage limit.\n`);
    const s = roundsSoFar(w.pd, '01', 'Codex', []);
    assert.equal(s.next, 'group 2');
    const all = roundsSoFar(w.pd, '01', 'Codex', [made(w, 'group 2', `${SAYS('01-02')}\n## My Review (group 1)\n\nfailed or returned empty\n`.replace('failed or returned empty', 'fine')), made(w, 'seams', SEAMS)]);
    assert.equal(all.next, null);
    assert.ok(all.text.includes(good.trimEnd()));
    assert.doesNotMatch(all.text, /usage limit/);
    assert.equal(all.text.match(/^## .*Review \(group 1\)/gm)?.length, 1);
  } finally { w.end(); }
});

// ── an open fault goes only when a planner closed it or the owner left it (src/foreman-open.ts reopened) ──
test('reopened: an open fault that a job took out of a plan goes back; one that stands open anywhere, or that the owner left, does not', () => {
  const pd = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-reopened-'))), put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t), open = '## Open: not ready to build\n\n- F104: one bill is lost\n- F105: the old table is read\n', tail = '## Ledger\n\nx\n';
  try {
    put('01-01-PLAN.md', `# one\n\n${open}\n${tail}`);
    put('01-02-PLAN.md', '# two\n');
    const was = planOpen(pd, '01'), now = (): ReturnType<typeof reopened> => reopened(pd, was);
    assert.equal(was.length, 2);
    assert.deepEqual(now(), { files: [], gone: [] }, 'nobody touched it');
    // the whole part is gone, one line of it, or its words are others
    put('01-01-PLAN.md', `# one anew\n\n${tail}`);
    const all = now();
    assert.deepEqual([all.gone, all.files.map((x) => [x.file, x.left, x.ids])], [[], [['01-01-PLAN.md', `# one anew\n\n${tail}`, ['F104', 'F105']]]]);
    put('01-01-PLAN.md', all.files[0]!.now);
    assert.deepEqual(planOpen(pd, '01'), was, 'open again, word for word');
    assert.ok(all.files[0]!.now.startsWith(`# one anew\n\n${tail.trimEnd()}`), 'and nothing else of the job is lost');
    assert.deepEqual(now(), { files: [], gone: [] }, 'the second time there is nothing to do');
    put('01-01-PLAN.md', `# one\n\n${open.replace('- F104: one bill is lost\n', '')}\n${tail}`);
    assert.deepEqual(now().files.map((x) => x.ids), [['F104']]);
    put('01-01-PLAN.md', now().files[0]!.now);
    assert.deepEqual([...planOpen(pd, '01')].sort((a, b) => a.id.localeCompare(b.id)), was);
    put('01-01-PLAN.md', `# one\n\n${open.replace('one bill is lost', 'all is well')}\n${tail}`);
    assert.deepEqual(now().files.map((x) => x.ids), [['F104']], 'its words are others');
    assert.match(now().files[0]!.now, /^- F106: one bill is lost$/m, 'and the number is another one, for that one is taken');
    // still open in another plan, and left by the owner
    put('01-01-PLAN.md', `# one\n\n${tail}`);
    put('01-02-PLAN.md', `# two\n\n${open}`);
    assert.deepEqual(now(), { files: [], gone: [] });
    put('01-02-PLAN.md', '# two\n');
    put('01-01-PLAN.md', leftText(`# one\n\n${open}\n${tail}`, new Map([['F104', 'fine'], ['F105', 'fine too']])));
    assert.deepEqual(now(), { files: [], gone: [] });
    // with Windows line ends, and a plan that is no more
    put('01-01-PLAN.md', '# one\r\n\r\nx\r\n');
    assert.doesNotMatch(now().files[0]!.now, /[^\r]\n/);
    rmSync(`${pd}/01-01-PLAN.md`);
    assert.deepEqual(now(), { files: [], gone: [{ file: '01-01-PLAN.md', ids: ['F104', 'F105'] }] });
  } finally { rmSync(pd, { recursive: true, force: true }); }
});

// ── what the foreman does next (src/foreman.ts decide) ──────────────────────

const facts = (o: Partial<Facts>): Facts => ({ step: 'execute', review: 'hash', asked: false, answered: true, handBefore: false, same: 0, tries: 0, ...o });

test('aboutHash: the file that a command would read, whatever its spelling, and a path outside the folder', () => {
  const pd = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-about-')));
  try {
    const at = (): string => aboutHash(pd, ['01-REQS-DRAFT.md', '../x.md']);
    writeFileSync(`${pd}/01-reqs-draft.md`, 'a');
    const same = existsSync(`${pd}/01-REQS-DRAFT.md`), one = at(); // true where small letters are the same file
    writeFileSync(`${pd}/01-reqs-draft.md`, 'b');
    assert.equal(at() !== one, same);
  } finally {
    rmSync(pd, { recursive: true, force: true });
  }
});

test('browses: every step that has to try a page may ask for the browser, before the build too; the others may not', () => {
  for (const k of ['design-system', 'layout', 'design-validate', 'ui-phase', 'ui-agree']) assert.equal(browses(k, false), true, k);
  for (const k of ['execute', 'mend', 'ui-check', 'ui-look', 'acceptance', 'design-validate']) assert.equal(browses(k, true), true, k);
  for (const k of ['study', 'draft', 'gap-review', 'approve', 'discuss', 'keep', 'ui-decision', 'prepare', 'replan', 'plan']) assert.equal(browses(k, false), false, k);
});

test('ownerFiles: an accepted failure in a file from before its words were kept: another failure beside it is a change, writing the words down is none', () => {
  const w = repo();
  try {
    const pd = `${w.wt}/.planning/phases/01-x`, acc = `${pd}/01-ACCEPTANCE.md`;
    mkdirSync(pd, { recursive: true });
    const file = (saw: string, more = ''): string => `status: failed\nreviewer: codex\ncapture: c1\nspec: s\n\n## Results\n\n- A1 | fail | Books a visit | ${saw} (a1.png)\n\n## Owner\n\n- A1: accepted 2026-12-20 Mo: known\n${more}`;
    writeFileSync(acc, file('no date is shown'));
    const before = ownerFiles(w.wt);
    writeFileSync(acc, file('the visit was booked twice'));
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(w.wt)), ['.planning/phases/01-x/01-ACCEPTANCE.md']);
    writeFileSync(acc, file('no date is shown', '\n## Accepted failures\n\n- A1 | Books a visit | no date is shown\n'));
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(w.wt)), []);
  } finally {
    w.end();
  }
});

test('ownerFilesChanged: a removed agreement, an old decline under a subheading moved to a new review, and an old line nobody touched', () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-last-')));
  try {
    spawnSync('git', ['init', '-q', root]);
    const pd = `${root}/.planning/phases/01-x`, f = `${pd}/01-FINDINGS.md`;
    mkdirSync(pd, { recursive: true });
    writeFileSync(`${pd}/01-UI-AGREED.md`, 'spec: x\nby: the owner\n');
    const text = (sha: string, more = ''): string => `# Findings\n\n## Code review — ${sha}\n### Deferred\n- code WR-01: declined — owner: "later"\n${more}`;
    writeFileSync(f, text('aaaaaaa'));
    const before = ownerFiles(root);
    assert.deepEqual(ownerFilesChanged(before, ownerFiles(root)), [], 'nobody touched it');
    writeFileSync(f, text('bbbbbbb'));
    assert.equal(ownerFilesChanged(before, ownerFiles(root)).length, 1, 'the same words for another review');
    writeFileSync(f, text('aaaaaaa'));
    rmSync(`${pd}/01-UI-AGREED.md`);
    assert.match(ownerFilesChanged(before, ownerFiles(root)).join(), /01-UI-AGREED/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── "leave it as it is" (src/foreman-leave.ts) ──
/** a phase folder in a repo of its own */
function leaves(): { top: string; pd: string; put: (f: string, t: string) => void; get: (f: string) => string; save: () => void; end: () => void } {
  const top = tmp(), pd = `${top}/.planning/phases/01-x`;
  mkdirSync(pd, { recursive: true });
  spawnSync('git', ['init', '-q', top]);
  return {
    top, pd, put: (f, t) => writeFileSync(`${pd}/01-${f}`, t), get: (f) => readFileSync(`${pd}/01-${f}`, 'utf8'),
    save: () => { spawnSync('sh', ['-c', 'git add -A && git -c user.name=t -c user.email=t@example.invalid commit -qm x'], { cwd: top }); },
    end: () => rmSync(top, { recursive: true, force: true }),
  };
}
const ROW = 'UX-1 | high | Visits | open the list | seen twice | no date column | add one | open | -';
const SEEN = '---\ncapture: c1\n---\n\n## /visits at 375px\n\n- R3: ok — fine\n- R4: bad — the list jumps\n  was: ok — it stood still\n\n## /visits at 1440px\n\n- R4: bad — the list jumps\n';
const HIS = { id: '1-job-2-ab', words: 'Leave it' };

test('findFinding: one finding with its own text; none, two or a file that is not committed is said', () => {
  const w = leaves();
  try {
    w.put('UX-AUDIT.md', `# Audit\n\n## Findings\n\n${ROW}\nUX-2 | low | a | b | c | d | e | fixed | tried again\nUX-3 | low | a | b\nUX-4 | low | a | b | c | d | e | open | -\nUX-4 | low | a | b | c | d | e | open | -\n`);
    w.put('UI-LOOK.md', SEEN);
    w.put('REVIEW.md', '# Review\n\n### WR-01: a slow loop\n\n```sh\n# not a heading\n```\n**Fix:** one query\n\n### IN-02: a name\n\n---\n\n_Reviewed: today_\n_Depth: standard_\n');
    const find = (key: string, step = 'ux-audit'): string => { const f = findFinding(w.pd, '01', key, step); return typeof f === 'string' ? `no: ${f}` : `${f.file} ${f.key}: ${f.text}`; };
    assert.match(find('UX-1'), /^01-UX-AUDIT\.md UX-1: UX-1 \(high\), Visits: no date column\nsteps: open the list\nevidence: seen twice\nremedy: add one$/);
    assert.match(find('UX-2'), /no: .*fixed already/);
    assert.match(find('UX-3'), /no: .*4 cells and not 9/);
    assert.match(find('UX-4'), /no: .*2 findings with the number UX-4/);
    assert.match(find('UX-9'), /no: .*no finding UX-9/);
    assert.match(find('R4', 'ui-look'), /no: .*leave:R4 \/visits 375 or leave:R4 \/visits 1440/);
    assert.equal(find('R4 /visits 1440px'), '01-UI-LOOK.md R4 /visits 1440: /visits at 1440px, R4: the list jumps');
    assert.match(find('R3 /visits 375'), /no: .*no bad line/);
    assert.match(find('UX-1', 'design-validate'), /no: 01-DESIGN-REVIEW\.md has no finding/, 'another step works on another file');
    assert.match(find('WR-01', 'code-review'), /no: .*not committed/);
    w.save();
    assert.equal(find('WR-01', 'code-review'), '01-REVIEW.md WR-01: ### WR-01: a slow loop\n\n```sh\n# not a heading\n```\n**Fix:** one query');
    assert.equal(find('IN-02', 'verifier'), '01-REVIEW.md IN-02: ### IN-02: a name', 'the foot belongs to the review');
    // what the owner reads is what the answer hangs on: the text, and not the state
    const at = (): string => aboutHash(w.pd, ['01-UX-AUDIT.md#UX-1']), was = at();
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW.replace('open | -', 'accepted | owner: x: fine')}\n`);
    assert.equal(at(), was);
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW.replace('add one', 'add two')}\n`);
    assert.notEqual(at(), was);
  } finally {
    w.end();
  }
});

test('leaveIt and takeBack: the line of this finding and nothing else, once however often it is called; another text is left alone', () => {
  const w = leaves();
  try {
    const f = (key: string): Finding => { const x = findFinding(w.pd, '01', key, /^WR/.test(key) ? 'code-review' : 'ux-audit'); assert.ok(typeof x !== 'string', String(x)); return x; };
    w.put('UX-AUDIT.md', `## Findings\r\n\r\n${ROW}\r\n`);
    w.put('UI-LOOK.md', SEEN);
    w.put('REVIEW.md', '### WR-01: a slow loop\n\n### WR-02: a name\n');
    w.save();
    for (const key of ['UX-1', 'R4 /visits 1440', 'WR-01']) for (let i = 0; i < 2; i++) assert.ok(leaveIt(w.pd, '01', f(key), HIS));
    assert.equal(w.get('UX-AUDIT.md'), `## Findings\r\n\r\n${ROW.replace('open | -', 'accepted | owner: the owner (1-job-2-ab): Leave it')}\r\n`, 'the line ends stay');
    assert.equal(w.get('UI-LOOK.md'), SEEN.replace(/the list jumps\n$/, 'the list jumps; owner: the owner (1-job-2-ab): Leave it\n'));
    assert.match(w.get('FINDINGS.md'), /^## Code review — [0-9a-f]{7,}\n\n- code WR-01: declined — owner: "Leave it"\n$/m);
    // what a job wrote about the others stays, and so do older reviews
    const all = `## Code review — aaaaaaa\n- code WR-01: declined — owner: "older"\n\n${w.get('FINDINGS.md').replace(/^[\s\S]*?(?=## )/, '')}- code WR-02: fixed — 1234567\n`;
    w.put('FINDINGS.md', all);
    for (const key of ['UX-1', 'R4 /visits 1440', 'WR-01']) for (let i = 0; i < 2; i++) assert.ok(takeBack(w.pd, '01', f(key)));
    assert.equal(w.get('UX-AUDIT.md'), `## Findings\r\n\r\n${ROW}\r\n`);
    assert.equal(w.get('UI-LOOK.md'), SEEN);
    assert.equal(w.get('FINDINGS.md'), all.replace('- code WR-01: declined — owner: "Leave it"\n', ''));
    // the finding of the question is another one now
    const old = f('UX-1');
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW.replace('no date column', 'the total is wrong')}\n`);
    for (const x of [leaveIt(w.pd, '01', old, HIS), takeBack(w.pd, '01', old)]) assert.equal(x, null);
    assert.doesNotMatch(w.get('UX-AUDIT.md'), /owner/);
    // nor may what gsdt-ui look keeps of it bring the word back
    w.put('UI-LOOK.md', SEEN.replace('was: ok — it stood still', 'was: bad — the list jumps; owner: the owner (x): Leave it'));
    takeBack(w.pd, '01', f('R4 /visits 375'));
    assert.doesNotMatch(w.get('UI-LOOK.md'), /owner:/);
  } finally {
    w.end();
  }
});

test('a finding of the code review is read whole: a heading in an example is none, and only the known foot is cut', () => {
  const w = leaves();
  try {
    const text = (why: string, more = ''): string => { w.put('REVIEW.md', `# Review\n\n### WR-01: the reader\n\n${why}${more}`); w.save(); const f = findFinding(w.pd, '01', 'WR-01', 'code-review'); return typeof f === 'string' ? f : f.text; };
    const shown = (after: string): string => `\`\`\`\`md\n### WR-02: Example\n\`\`\`\n# more\n\`\`\`\`\n\n${after}\n`;
    assert.match(text(shown('Previews only.')), /Previews only\.$/);
    assert.notEqual(text(shown('Previews only.')), text(shown('Saved documents too.')));
    assert.match(findFinding(w.pd, '01', 'WR-02', 'code-review') as string, /no finding/);
    assert.match(text('It loops.\n', '\n---\n\n_Only on phones._\n'), /_Only on phones\._$/);
    assert.match(text('It loops.\n', '\n---\n\n_Reviewed: today_\n_Reviewer: Claude (gsd-code-reviewer)_\n_Depth: deep_\n'), /It loops\.$/);
    // a fence that nothing closes hides no finding; where the one that opened it ends nobody can say, so all after it belongs to it
    assert.match(text('```js\nx\n', '\n### WR-02: two\n'), /```js\nx\n\n### WR-02: two$/);
    assert.equal(typeof findFinding(w.pd, '01', 'WR-02', 'code-review'), 'object');
    // what Markdown takes for a fence, and what only looks like one
    const example = '```\n### WR-02: Example\n```\n\n';
    for (const [before, odd] of [['four spaces are text', '    ```\n\n'], ['so is a tab', '\t```\n\n'], ['a list has its own', '- Fix:\n\n  ```sh\n  x\n  ```\n\n'], ['a sign inside', '~~~\n```\n~~~\n\n'], ['no end with words behind it', '```md\n``` no\n# x\n```\n\n'], ['no end four spaces in', '```md\n    ```\n# x\n```\n\n'], ['a list ends its own', '- Fix:\n  ```sh\n  x\n\n']]) {
      assert.match(text(`${odd}${example}Previews only.`), /Previews only\.$/, before);
      assert.match(findFinding(w.pd, '01', 'WR-02', 'code-review') as string, /no finding/, before);
    }
  } finally {
    w.end();
  }
});

test('a question of the check is part of the finding: the same number that asks something else is another one', () => {
  const w = leaves();
  try {
    const asks = (q: string): string => `  asks (C2): clipped: ${q}\n`, his = '; owner: the owner (1-job-2-ab): Leave it';
    const look = (cap: string, line: string, q: string): string => `---\ncapture: ${cap}\n---\n\n## /cart at 375px\n\n- Q1: ${line}\n${asks(q)}`;
    const bad = 'bad — confirmed in the picture';
    w.put('UI-LOOK.md', look('c1', bad, 'the description'));
    const f = findFinding(w.pd, '01', 'Q1', 'ui-look') as Finding;
    assert.match(f.text, /clipped: the description/);
    assert.ok(leaveIt(w.pd, '01', f, HIS));
    const left = w.get('UI-LOOK.md'), before = ownerFiles(w.top);
    assert.equal(left, look('c1', bad + his, 'the description'));
    const caught = (t: string): boolean => { w.put('UI-LOOK.md', t); return ownerFilesChanged(before, ownerFiles(w.top)).length > 0; };
    assert.equal(caught(look('c2', bad + his, 'the description')), false, 'the same question in new pictures');
    assert.equal(caught(look('c2', bad + his, 'the total')), true);
    // the whole old look brought back for the new check
    w.put('UI-LOOK.md', left);
    w.put('UI-CHECK.md', '---\nstatus: passed\ncapture: c1\n---\n\n## Shots\n\n- /cart | 375 | a.png\n\n## Questions\n\n- Q1 | /cart | 375 | C2 | clipped: the description\n');
    assert.notEqual(uiLookState(w.top, w.pd, '01'), 'stale');
    w.put('UI-CHECK.md', '---\nstatus: passed\ncapture: c1\n---\n\n## Shots\n\n- /cart | 375 | a.png\n\n## Questions\n\n- Q1 | /cart | 375 | C2 | clipped: the total\n');
    assert.equal(uiLookState(w.top, w.pd, '01'), 'stale');
  } finally {
    w.end();
  }
});

/** what somebody else does to the files in the middle of a write: after the first look at `file`, or once the new text lies beside it */
function meanwhile(when: 'read' | 'write', file: string, change: () => void, run: () => void): void {
  const real = { read: fs.readFileSync, write: fs.writeFileSync };
  let done = false;
  const now = (hit: boolean): void => { if (hit && !done) { done = true; change(); } };
  if (when === 'read') fs.readFileSync = ((...a: Parameters<typeof real.read>) => { const t = real.read(...a); now(a[0] === file); return t; }) as typeof real.read;
  else fs.writeFileSync = ((...a: Parameters<typeof real.write>) => { real.write(...a); now(String(a[0]).includes('.gsdt-foreman-leave-')); }) as typeof real.write;
  syncBuiltinESMExports();
  try {
    run();
  } finally {
    [fs.readFileSync, fs.writeFileSync] = [real.read, real.write];
    syncBuiltinESMExports();
  }
  assert.ok(done, 'it happened in the middle');
}

test('leaveIt: another finding that comes in the middle never gets the word, and nothing that somebody else writes meanwhile is lost', () => {
  const w = leaves();
  try {
    const file = `${w.pd}/01-UX-AUDIT.md`, real = fs.writeFileSync;
    const other = `## Findings\n\n${ROW.replace('no date column', 'the total is wrong')}\n`, more = `## Findings\n\n${ROW}\n${ROW.replace('UX-1', 'UX-2')}\n`;
    for (const when of ['read', 'write'] as const) {
      w.put('UX-AUDIT.md', `## Findings\n\n${ROW}\n`);
      const f = findFinding(w.pd, '01', 'UX-1', 'ux-audit') as Finding;
      meanwhile(when, file, () => real(file, other), () => assert.equal(leaveIt(w.pd, '01', f, HIS), null, when));
      assert.equal(w.get('UX-AUDIT.md'), other, when);
      w.put('UX-AUDIT.md', `## Findings\n\n${ROW}\n`);
      meanwhile(when, file, () => real(file, more), () => assert.ok(leaveIt(w.pd, '01', f, HIS), when));
      assert.equal(w.get('UX-AUDIT.md'), more.replace('open | -', 'accepted | owner: the owner (1-job-2-ab): Leave it'), when);
    }
    // the same for the findings file
    w.put('REVIEW.md', '### WR-01: a slow loop\n');
    w.put('FINDINGS.md', '# Findings\n');
    w.save();
    const f = findFinding(w.pd, '01', 'WR-01', 'code-review') as Finding;
    meanwhile('write', '', () => real(`${w.pd}/01-FINDINGS.md`, '# Findings\n\n## Plan review — aaaaaaa\n\n- plan F1: wrong — it is there\n'), () => assert.ok(leaveIt(w.pd, '01', f, HIS)));
    assert.match(w.get('FINDINGS.md'), /plan F1: wrong[\s\S]*code WR-01: declined/);
    assert.deepEqual(readdirSync(w.pd).filter((x) => x.startsWith('.')), [], 'nothing half is left');
  } finally {
    w.end();
  }
});

test('the owner\'s word on a question that nobody can name counts for none, and is not asked for', () => {
  const w = leaves();
  try {
    const his = '; owner: the owner (1-job-2-ab): Leave it', look = (...l: string[]): string => `---\ncapture: c1\n---\n\n## /cart at 375px\n\n${l.join('\n')}\n`;
    const check = (q: string): void => w.put('UI-CHECK.md', `---\nstatus: passed\ncapture: c1\n---\n\n## Shots\n\n- /cart | 375 | a.png\n\n## Questions\n\n${q}\n`), total = '- Q1 | /cart | 375 | C2 | clipped: the total';
    const state = (): string => uiLookState(w.top, w.pd, '01');
    // a blank line between them: the question still belongs to its line
    w.put('UI-LOOK.md', look('- Q1: bad — cut off', '', '  asks (C2): clipped: the description', '- Q2: ', '  asks (C2): clipped: a name'));
    const f = findFinding(w.pd, '01', 'Q1', 'ui-look') as Finding;
    assert.match(f.text, /clipped: the description$/);
    assert.ok(leaveIt(w.pd, '01', f, HIS));
    check(total);
    assert.equal(state(), 'stale');
    check(total.replace('the total', 'the description'));
    assert.notEqual(state(), 'stale');
    // none under it, or only the one of the next line
    for (const l of [['- Q1: bad — cut off'], ['- Q1: bad — cut off', '- Q2: ', '  asks (C2): clipped: the total']]) {
      w.put('UI-LOOK.md', look(...l));
      assert.match(findFinding(w.pd, '01', 'Q1', 'ui-look') as string, /does not say what is asked/);
      w.put('UI-LOOK.md', look(...l).replace('cut off', `cut off${his}`));
      check(total);
      assert.equal(state(), 'stale');
      check('- none');
      assert.notEqual(state(), 'stale', 'the check asks nothing there now');
    }
    // what is wrong goes on in the next line, where no reader looks: the owner would not read it either
    w.put('UI-LOOK.md', look('- R4: bad — the list jumps', '  and the total is wrong'));
    assert.match(findFinding(w.pd, '01', 'R4', 'ui-look') as string, /in one line/);
  } finally {
    w.end();
  }
});

test('takeBack: a heading that the look\'s reader takes is one here too, however it is spaced', () => {
  const w = leaves();
  try {
    for (const head of ['## /cart  at 375px', '##\t/cart at\t375px', '## /cart at 375px  ']) {
      const text = `${head}\n\n- R4: bad — the list jumps\n`;
      w.put('UI-LOOK.md', text);
      const f = findFinding(w.pd, '01', 'R4', 'ui-look');
      if (typeof f === 'string') { assert.match(f, /no bad line/); continue; }
      assert.ok(leaveIt(w.pd, '01', f, HIS));
      assert.match(w.get('UI-LOOK.md'), /owner:/);
      assert.ok(takeBack(w.pd, '01', f));
      assert.equal(w.get('UI-LOOK.md'), text, head);
    }
  } finally {
    w.end();
  }
});

test('takeBack: no older copy of the same finding at that place keeps the owner\'s word; another finding does', () => {
  const w = leaves();
  try {
    const his = '; owner: the owner (1-job-2-ab): Leave it', place = (w1: string, ...l: string[]): string => `## /visits at ${w1}px\n\n${l.join('\n')}\n\n`;
    const text = (word: string): string => place('375', `- R4: bad — the list jumps${word}`, `- R5: bad — too small${his}`, '- R4: bad — the list jumps', `  was: bad — the list jumps${word}`, `  was: bad — it was red${his}`) + place('1440', `- R4: bad — the list jumps${his}`);
    w.put('UI-LOOK.md', text(his));
    assert.ok(takeBack(w.pd, '01', findFinding(w.pd, '01', 'R4 /visits 375', 'ui-look') as Finding));
    assert.equal(w.get('UI-LOOK.md'), text(''));
  } finally {
    w.end();
  }
});

test('the text the owner reads is the text the answer is about, also when the file changes while the question is saved', () => {
  const w = leaves(), env = { ...process.env, XDG_CONFIG_HOME: `${w.top}/config` };
  try {
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW}\n`);
    const f = findFinding(w.pd, '01', 'UX-1', 'ux-audit') as Finding;
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW.replace('no date column', 'the total is wrong')}\n`);
    const set = saveQuestions({ dir: stateDir(w.top, '1', env), project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'job-1', commit: '', over: ['01-UX-AUDIT.md#UX-1'], ask: [{ text: 'q', shows: f.text, recommended: 1, options: [{ label: 'Leave it', effect: 'e', records: 'leave:UX-1' }] }] });
    assert.deepEqual(waiting(env), []);
    assert.equal(answerQuestion(set.id, '1', 'chat', env).ok, false);
  } finally {
    w.end();
  }
});

test('a question about the whole file goes on after the foreman\'s own edit of it, from any state, and after nobody else\'s', () => {
  const w = leaves(), env = { ...process.env, XDG_CONFIG_HOME: `${w.top}/config` }, dir = stateDir(w.top, '1', env);
  try {
    const at = (state: string): string => `## Findings\n\n${ROW.replace('open | -', state)}\n`, note = (name: string, half: string): void => ownEdit(dir, name, half);
    const ask = (): string => saveQuestions({ dir, project: 'x', top: w.top, pd: w.pd, phase: '1', step: 'job-1', commit: '', over: ['01-UX-AUDIT.md'], ask: [{ text: 'q', recommended: 1, options: [{ label: 'Go on', effect: 'e' }] }] }).id;
    const open = (): string[] => waiting(env).map((x) => x.id);
    for (const state of ['open | -', 'later | outside: phase 2; to-do: docs/todo.md', 'open | tried twice']) {
      w.put('UX-AUDIT.md', at(state));
      const id = ask(), f = findFinding(w.pd, '01', 'UX-1', 'ux-audit') as Finding;
      assert.ok(leaveIt(w.pd, '01', f, HIS, note));
      assert.ok(open().includes(id), state);
      assert.ok(takeBack(w.pd, '01', f, note));
      assert.ok(open().includes(id), `${state}, and taken back`);
      const now = w.get('UX-AUDIT.md');
      w.put('UX-AUDIT.md', now.replace('open | -', 'accepted | owner: somebody: Leave it'));
      assert.ok(!open().includes(id), 'the same by somebody else');
      w.put('UX-AUDIT.md', now.replace('open | -', 'fixed | seen'));
      assert.ok(leaveIt(w.pd, '01', f, HIS, note) === null && !open().includes(id));
      closeSet(dir, id, 'used');
    }
  } finally {
    w.end();
  }
});

test('a review commit is named with 7 signs or more, whatever git is set to', () => {
  const w = leaves();
  try {
    spawnSync('git', ['config', 'core.abbrev', '5'], { cwd: w.top });
    w.put('REVIEW.md', '### WR-01: a slow loop\n');
    w.save();
    assert.ok(leaveIt(w.pd, '01', findFinding(w.pd, '01', 'WR-01', 'code-review') as Finding, HIS));
    const sha = spawnSync('git', ['log', '-1', '--format=%H'], { cwd: w.top, encoding: 'utf8' }).stdout.trim();
    assert.deepEqual(findingsAnswers('code', sha, w.get('FINDINGS.md')).map((a) => a.id), ['WR-01']);
  } finally {
    w.end();
  }
});

test('plainWord: every sentence of the answer is a known short form, or the owner is asked', () => {
  const f: Finding = { file: '01-UX-AUDIT.md', key: 'UX-6', text: 'x' }, look: Finding = { file: '01-UI-LOOK.md', key: 'R4 /visits 375', text: 'x' };
  for (const t of ['leave UX-6 as it is', 'Leave ux-6.', 'Please leave UX-6 alone!', 'UX-6 stays as it is', 'UX-6 can stay', 'keep UX-6 as it is', 'The pages are right. Leave UX-6 as it is. Mend UX-1 now', 'Ok. Leave UX-6 as I said.\nThanks', 'The screens are fine; leave UX-6\nas it is']) assert.equal(plainWord(t, f, true), 'leave', t);
  for (const t of ['mend UX-6', 'Mend UX-6 after all.', 'please fix UX-6 now', 'Leave UX-1 as it is. Mend UX-6 too']) assert.equal(plainWord(t, f, true), 'mend', t);
  const unsure = [
    'the pages are right, leave UX-6 as it is, mend UX-1 now, the rest waits', 'Leave UX-6 as it is. Nope, mend', 'Leave UX-6 as it is. On second thought, mend', 'Leave UX-6 as it is. Just kidding, please fix', 'Leave UX-6 as it is. Correction: mend', 'Dont\nleave UX-6 as it is', 'I refuse to\nleave UX-6 as it is',
    'You asked:\nUX-6 stays as it is\nI disagree, the date is hidden', 'UX-6 stays. Nobody mended the date', 'Leave UX-6 as it is. la2, salla7', 'Mend UX-6. Nope, leave', 'Leave UX-6 as it is. Leave UX-6 as it is', 'Leave UX-6 as it is. Make the title bigger',
    'mend UX-1 and UX-6', 'leave UX-6 as it is, but make the title bigger', 'leave UX-6 until the next phase', 'Leave UX-6 as it is?', 'Leave UX-6 as it is. Mend UX-6', 'Mend UX-6. Wait', 'UX-6 is fine', 'do not mend UX-6', "don't leave UX-6 as it is", 'UX-6', 'mend UX-66', 'Ok', '', ' . ', 'اترك UX-6 كما هو', 'Leave UX-6 as it is. لا', 'mend UX-6 in 2', 'If you can, mend UX-6',
  ];
  for (const t of unsure) assert.equal(plainWord(t, f, true), '', t);
  // a number that more than one line has: only with its place
  assert.equal(plainWord('mend UX-6', f, false), '');
  assert.equal(plainWord('mend R4', look, false), '');
  assert.equal(plainWord('mend R4', look, true), 'mend');
  assert.equal(plainWord('mend R4 /visits 375px', look, false), 'mend');
  assert.equal(plainWord('Leave R4 /visits 375 as it is', look, false), 'leave');
  assert.equal(plainWord('Leave R4 /visits 1440 as it is', look, true), '');
  const both = [{ f, alone: true }, { f: look, alone: true }];
  assert.equal(onlyLeaves('Leave UX-6 as it is. R4 stays. Thanks', both), true);
  for (const t of ['Leave UX-6 as it is. Make the title bigger', 'Mend UX-6', 'Leave UX-6. Mend R4', 'Leave UX-6. Leave UX-7', 'Ok', '']) assert.equal(onlyLeaves(t, both), false, t);
  // what is recommended when it asks: only the part that names it counts
  for (const t of [unsure[0] as string, 'leave UX-6 as it is, but make the title bigger', 'UX-6 stays. Nobody mended the date', 'Mend UX-1 and leave UX-6']) assert.equal(leansLeave(t, f), true, t);
  for (const t of ['mend UX-1 and UX-6', 'Not yet. ux-6: mend it after all', "don't leave UX-6 as it is", 'Dont\nleave UX-6 as it is', 'UX-6 is fine', 'do not keep UX-6', 'Leave UX-6. Mend UX-6', 'leave UX-66, UX-6 hurts', 'leave UX-6. No, mend it', 'Never leave UX-6 as it is', 'Leave UX-6 as it is. Nope, please fix', 'leave UX-6, no, repair it', 'Leave UX-6. Mend it and R4', 'I will not have UX-6 stay', 'The pages are right']) assert.equal(leansLeave(t, f), false, t);
});

test('mendChoices: a choice for each finding that stands as left, by report, number and text; only that one is taken back, Windows line ends stay', () => {
  const w = leaves();
  try {
    const word = 'accepted | owner: the owner (1-job-2-ab): Leave it', his = '; owner: the owner (1-job-2-ab): Leave it';
    const rows = (last: string): string => ['## Findings', '', ROW.replace('open | -', last), ROW.replace('UX-1', 'R4').replace('no date column', 'the total is wrong').replace('open | -', word), ROW.replace('UX-1', 'UX-9'), ''].join('\r\n');
    w.put('UX-AUDIT.md', rows(word));
    w.put('UI-LOOK.md', SEEN.replace(/the list jumps\n$/, `the list jumps${his}\n`).replace(/\n/g, '\r\n'));
    const c = mendChoices(leftNamed(w.pd, '01'));
    assert.deepEqual(c.map((x) => x.label), ['Mend R4 /visits 1440 after all', 'Mend UX-1 after all', 'Mend R4 after all'], 'not the open one');
    assert.deepEqual(c.map((x) => [x.records, x.mends?.file]), [[undefined, '01-UI-LOOK.md'], [undefined, '01-UX-AUDIT.md'], [undefined, '01-UX-AUDIT.md']]);
    assert.match(c[1]?.effect ?? '', /01-UX-AUDIT\.md: UX-1 \(high\), Visits: no date column/);
    assert.ok(c.every((x) => !x.effect.includes('\n')));
    assert.ok(takeBack(w.pd, '01', c[1]?.mends as Finding));
    assert.equal(w.get('UX-AUDIT.md'), rows('open | -'));
    assert.equal(leftNamed(w.pd, '01').length, 2);
  } finally {
    w.end();
  }
  const same = (file: string): Finding => ({ file, key: 'UX-5', text: 'UX-5 (low), Visits: no date' });
  assert.deepEqual(mendChoices([same('01-UI-LOOK.md'), same('01-UX-AUDIT.md')]).map((x) => x.label), ['Mend UX-5 after all (01-UI-LOOK.md)', 'Mend UX-5 after all (01-UX-AUDIT.md)'], 'the number alone would not say which');
});

test('leaveProblem: one finding in a question, nothing else in it, and words that the readers take for the owner\'s', () => {
  const w = leaves();
  try {
    w.put('UX-AUDIT.md', `## Findings\n\n${ROW}\n${ROW.replace('UX-1', 'UX-2')}\n`);
    const ask = (...o: [string, string?][]): Ask[] => [{ text: 'q', recommended: 1, options: o.map(([label, records]) => ({ label, effect: 'e', ...(records === undefined ? {} : { records }) })) }];
    const no = (a: Ask[]): string => leaveProblem(a, w.pd, '01', 'ux-audit');
    assert.equal(no(ask(['Leave it', 'leave:UX-1'], ['Mend it'])), '');
    assert.equal(no(ask(['Go on', 'repair_round'], ['No'])), '');
    assert.match(no(ask(['Leave it', 'leave:UX-1'], ['The other', 'leave:UX-2'])), /one question for each finding/);
    assert.match(no(ask(['Leave it', 'leave:UX-1'], ['Go on', 'repair_round'])), /records something else too/);
    for (const label of ['Yes', 'OK', 'a | b']) assert.match(no(ask([label, 'leave:UX-1'])), /name the choice by what it does/, label);
    assert.match(no(ask(['Leave it', 'leave:UX-7'])), /no finding UX-7/);
    assert.equal(recordsProblem(ask(['Leave it', 'leave:R4 /visits 375']), 'ui-look'), '');
  } finally {
    w.end();
  }
});

test('ownerFiles: the owner\'s word on a look stays with its screen; an old one under it is no new one, and "Owner:" on a screen is none', () => {
  const w = leaves();
  try {
    const his = '; owner: the owner (1-job-2-ab): Leave it', left = SEEN.replace(/the list jumps\n$/, `the list jumps${his}\n`);
    const caught = (f: string, was: string, is: string): boolean => { w.put(f, was); const before = ownerFiles(w.top); w.put(f, is); return ownerFilesChanged(before, ownerFiles(w.top)).length > 0; };
    assert.equal(caught('UI-LOOK.md', left, SEEN.replace('the list jumps\n', `the list jumps${his}\n`)), true, 'moved to the other width');
    const again = left.replace(`- R4: bad — the list jumps${his}`, `- R4: \n  was: bad — the list jumps${his}`);
    assert.equal(caught('UI-LOOK.md', left, again), false, 'gsdt-ui look ran for new pictures');
    assert.equal(caught('UI-LOOK.md', again, again.replace('- R4: \n', `- R4: bad — the list jumps${his}\n`)), false, 'the same finding, the same word');
    assert.equal(caught('UI-LOOK.md', again, again.replace('- R4: \n', `- R4: bad — the total is wrong${his}\n`)), true);
    assert.equal(caught('UI-LOOK.md', SEEN, SEEN.replace('ok — fine', 'ok — the card says "Owner: Omar: 3 rooms"')), false);
    assert.equal(caught('UX-AUDIT.md', `${ROW}\n`, `tried it as the owner: Omar: fine\n${ROW.replace('seen twice', 'it says Owner: Omar: 3')}\n`), false);
  } finally {
    w.end();
  }
});

test('leftWords: what is left as it is, one short line each, never a row of a table; the whole of it stays named', () => {
  const off = ['T2 375 E6: The name can be emptied, but a group stays; no way to delete it; outside: older than phase 8; to-do: .planning/todos/pending/a.md', 'T2 1440 E7: No warning; outside: older; to-do: .planning/todos/pending/a.md',
    '/rooms 375 R3: The list jumps; outside: older; to-do: .planning/todos/pending/a.md', 'UX-2 | high | Rooms | open it | seen twice | The guest pays twice | ask once | later | to-do: .planning/todos/pending/b.md'];
  const row = `UX-14 | medium | The file | Download it; look | ten columns (createdAt) | Omar cannot add up the last month. ${'And more. '.repeat(40)} | Add a column | accepted | owner: the owner (8-job-012-x): Leave the date out`;
  const t = leftWords(off, [row, '- E3: bad — Two taps too many; owner: Mona: fine for now']);
  assert.match(t, /^ {2}- The name can be emptied, but a group stays; no way to delete it \(T2 375 E6\)$/m);
  assert.match(t, /^ {2}- No warning \(T2 1440 E7\)$/m);
  assert.match(t, /^ {2}- The list jumps \(\/rooms 375 R3\)$/m);
  // a serious one has its own line, above the others, with what goes wrong for the user
  assert.match(t, /^Serious, and left for later:\n {2}- UX-2 \(high\), on Rooms: The guest pays twice\nFound, and left for later:\n {2}- The name/);
  assert.equal(t.split('The guest pays twice').length, 2);
  assert.match(leftWords([(off[3] as string).replace('high', 'Critical')], []), /^Serious, and left for later:\n {2}- UX-2 \(Critical\)[^\n]*\n {2}Saved in [^\n]*b\.md$/);
  assert.match(leftWords([(off[3] as string).replace('high', 'medium')], []), /^Found, and left for later:\n {2}- The guest pays twice \(UX-2, medium\)$/m);
  assert.match(t, /pending\/b\.md/);
  assert.equal(t.split('.planning/todos/pending/a.md').length, 2, 'the to-do once');
  assert.match(t, /^ {2}- UX-14: Omar cannot add up the last month\..*… You said: Leave the date out$/m);
  assert.match(t, /^ {2}- E3: Two taps too many\. You said: fine for now$/m);
  assert.doesNotMatch(t, /createdAt|\||outside:|8-job/);
  for (const l of t.split('\n')) assert.ok(l.length < 300, l);
  assert.equal(leftItem('T2 375 E6: No way back; outside: older; to-do: .planning/todos/pending/a.md'), 'No way back (T2 375 E6)');
  assert.equal(leftWords([], []), '');
  // a line it cannot read is shown as it is, never dropped
  assert.match(leftWords(['something else'], ['odd owner: Mona: ok']), /something else[\s\S]*odd/);
});

test('decide: each step of part 1, and stop at every other one', () => {
  assert.equal(decide(facts({ step: 'review' })).do, 'review');
  assert.equal(decide(facts({ step: 'replan', answered: false })).do, 'prepare');
  assert.equal(decide(facts({ step: 'replan', answered: false, asked: true })).do, 'wait');
  assert.equal(decide(facts({ step: 'replan' })).do, 'job');
  assert.equal(decide(facts({ step: 'execute' })).do, 'job');
  for (const step of ['none-of-ours', '']) assert.equal(decide(facts({ step })).do, 'stop', step);
  assert.equal(decide(facts({ step: 'done' })).do, 'finish');
  assert.equal(decide(facts({ step: 'film' })).do, 'finish');
  // a plan that is not ready: its open faults go to the owner before any other word about this step, also after a try that said "blocked"
  const not = { step: 'replan', review: 'r', asked: true, answered: true, same: 1, tries: 1, blocked: true };
  assert.equal(decide(facts({ ...not, faults: 'new' })).do, 'ask');
  assert.equal(decide(facts({ ...not, faults: 'asked' })).do, 'wait');
  assert.equal(decide(facts({ ...not, answered: false, faults: 'answered' })).do, 'job', 'it was blocked by the faults, and they are answered');
  assert.equal(decide(facts({ ...not, tries: LIMITS.tries, faults: 'answered' })).do, 'stuck', 'mended again and again: the limit that every step has');
  assert.equal(decide(facts(not)).do, 'stuck');
  assert.equal(decide(facts({ step: 'done', until: 'execute' })).do, 'stop');
  for (const step of LATE) assert.equal(decide(facts({ step, until: 'execute' })).do, 'stop', step);
});

test('decide: the steps before the plan need no review yet; the yes to the requirements is asked by code', () => {
  // the file of the stack is the owner's whole: a job that fills it in would be stopped by the wall of part 1
  assert.match(decide(facts({ step: 'stack', review: '', answered: false })).why, /stack.*by hand/);
  for (const step of EARLY.filter((s) => s !== 'approve')) assert.equal(decide(facts({ step, answered: false, review: '' })).do, 'job', step);
  // the sheet is made, its questions are answered and the answers are in it: a job each; then the yes
  assert.equal(decide(facts({ step: 'approve', review: '', answered: false })).do, 'job');
  assert.equal(decide(facts({ step: 'approve', review: '', answered: false, sheetReady: true })).do, 'approve');
  assert.equal(decide(facts({ step: 'approve', review: '', answered: false, sheetReady: true, saidNo: true })).do, 'job', 'what the owner wants changed goes to a job');
  assert.equal(decide(facts({ step: 'plan', review: '', answered: false, same: 3 })).do, 'stuck');
});

test('decide: a step that comes twice is early until something is built; the approved stack is carried by a job', () => {
  for (const step of ['design-validate', 'ui-agree']) {
    assert.equal(decide(facts({ step, review: '', answered: false, until: 'execute', built: false })).do, 'job', step);
    assert.equal(decide(facts({ step, until: 'execute', built: true })).do, 'stop', step);
  }
  assert.equal(decide(facts({ step: 'stack-context', review: '', answered: false })).do, 'job');
});

test('ownerFiles: a "declined" in the findings file is new under every other review, whatever stands around it; only gsdt-plan may write the ones it was told', () => {
  const w = leaves();
  try {
    const said = [{ sha: 'a986f5c1', id: 'F1', words: 'No' }];
    // the same of a plan that gsdt-plan writes: what the owner answered, or had left in a plan before, and no other word
    const left = (words: string, id = 'F104'): string => withLeft('</tasks>\n\n', [leftLine({ file: '', id, text: 'a bill is lost' }, words)]);
    const inPlan = (is: string, mine: { sha: string; id: string; words: string }[]): boolean => { w.put('01-PLAN.md', ''); const before = ownerFiles(w.top); w.put('01-PLAN.md', is); return ownerFilesChanged(before, ownerFiles(w.top, mine)).length > 0; }, fine = [{ sha: '', id: 'F104', words: '[the choice says: it stays] leave "it"' }];
    assert.deepEqual([inPlan(left('leave "it"'), fine), inPlan(left('leave "it"'), []), inPlan(left('leave that'), fine), inPlan(left('leave "it"', 'F105'), fine), inPlan(left(''), [{ sha: '', id: 'F104', words: '' }])], [false, true, true, true, true]);
    const caught = (is: string, was = '', mine: typeof said = []): boolean => { w.put('FINDINGS.md', was); const before = ownerFiles(w.top); w.put('FINDINGS.md', is); return ownerFilesChanged(before, ownerFiles(w.top, mine)).length > 0; };
    const plan = (l: string, sha = 'a986f5c'): string => `# Findings\n\n## Plan review — ${sha}\n${l}\n`;
    for (const l of ['- plan F3: fixed — task 1.2 tests zero', '- plan F3: wrong — refused already', '- plan F1: declined — owner: "No"', '- plan F1: declined — owner: No.']) assert.equal(caught(plan(l), '', said), false, l);
    for (const l of ['- plan F3: declined — owner: "No"', '- plan F1: declined — owner: "No, never"', '- plan F1: declined', '- code F1: declined — owner: "No"']) assert.equal(caught(plan(l), '', said), true, l);
    assert.equal(caught(plan('- plan F1: declined — owner: "No"', 'bbbbbbb'), '', said), true, 'said about another review');
    assert.equal(caught(plan('- plan F1: declined — owner: "No"')), true, 'every other job');
    assert.equal(caught(plan('- code WR-01: declined — owner: "Leave it"')), true);
    // an indented note under the heading hides nothing
    const old = (sha: string, more = ''): string => `# Findings\n\n## Code review — ${sha}\n  Deferred items\n- code WR-01: declined — owner: "later"\n${more}`;
    assert.equal(caught(old('bbbbbbb'), old('aaaaaaa')), true, 'an old line moved to a new review');
    assert.equal(caught(old('aaaaaaa', '- code WR-02: fixed — 1234567\n\n## Code review — bbbbbbb\n- code WR-01: fixed — 1234567\n'), old('aaaaaaa')), false, 'nobody touched it');
  } finally {
    w.end();
  }
});

test('ownerFiles: small letters are the same file on a Mac; an approval that is gone is seen; a review or a study that the owner alone may skip', { skip: process.platform === 'win32' }, () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-owner-'))), pd = `${root}/.planning/phases/01-x`;
  try {
    mkdirSync(pd, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: root });
    writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'spec: a\n');
    writeFileSync(`${pd}/01-GAP-REVIEW.md`, 'draft: a\nreviewer: codex\n');
    writeFileSync(`${pd}/01-BRIEFING.md`, 'level: full\n');
    const caught = (f: string, t: string | null): string[] => {
      const file = `${pd}/${f}`, was = existsSync(file) ? readFileSync(file, 'utf8') : null, before = ownerFiles(root);
      if (t === null) rmSync(file); else writeFileSync(file, t);
      const out = ownerFilesChanged(before, ownerFiles(root));
      if (was === null) rmSync(file); else writeFileSync(file, was);
      return out.map((x) => path.basename(x));
    };
    assert.deepEqual(caught('01-screens.md', 'screens: no\n'), ['01-screens.md']);
    assert.deepEqual(caught('01-ui-look.md', '- R1: bad - x; owner: Mona: ok\n'), ['01-ui-look.md']);
    assert.deepEqual(caught('01-SPEC-APPROVAL.md', null), ['01-SPEC-APPROVAL.md']);
    assert.deepEqual(caught('01-GAP-REVIEW.md', 'draft: a\nreviewer: codex\nsecond: none - the owner said so\n'), ['01-GAP-REVIEW.md']);
    assert.deepEqual(caught('01-GAP-REVIEW.md', 'draft: a\nreviewer: codex\nsecond: a fresh helper\n'), []);
    assert.deepEqual(caught('01-BRIEFING.md', 'level: skip\nreason: tiny\n'), ['01-BRIEFING.md']);
    assert.deepEqual(caught('01-BRIEFING.md', 'level: light\n'), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('decide: the late steps are jobs, the yes to the screens is the owner\'s, and done is ready to finish', () => {
  for (const step of LATE.filter((s) => s !== 'ui-approve')) assert.equal(decide(facts({ step, answered: false, review: '' })).do, 'job', step);
  assert.equal(decide(facts({ step: 'ui-approve' })).do, 'approve');
  assert.equal(decide(facts({ step: 'ui-approve', saidNo: true })).do, 'mend', 'the owner said what is wrong with the screens');
  assert.equal(decide(facts({ step: 'ui-approve', saidNo: true, same: 3 })).do, 'stuck');
  assert.equal(decide(facts({ step: 'ui-check', tries: 8 })).do, 'stuck');
  assert.match(decide(facts({ step: 'done' })).why, /ready to finish/);
  assert.match(decide(facts({ step: 'film' })).why, /ready to finish.*video.*not made/);
});

test('recordsProblem: a yes can be asked for only by the step it belongs to', () => {
  const ask = (records: string) => [{ text: 'q', options: [{ label: 'Yes', effect: 'e', records }], recommended: 1 }];
  assert.equal(recordsProblem(ask('screens_agreed'), 'ui-agree'), '');
  assert.equal(recordsProblem(ask('repair_round'), 'ux-audit'), '');
  assert.match(recordsProblem(ask('screens_agreed'), 'execute'), /cannot/);
  assert.match(recordsProblem(ask('something'), 'ui-agree'), /cannot/);
});

test('the yeses a late job is told of are the ones its step may ask for, no more and no fewer', () => {
  const all = ['screens_agreed', 'repair_round', 'accept_fail:<A-id>'];
  for (const step of [...LATE, 'mend']) {
    const may = all.filter((r) => recordsProblem([{ text: 'q', options: [{ label: 'Yes', effect: 'e', records: r.replace('<A-id>', 'A1') }], recommended: 1 }], step) === '');
    assert.deepEqual(yesesOf(step).map((x) => x.split(' ')[0]), may, step);
  }
  assert.deepEqual(yesesOf('ui-agree').length, 1);
  assert.deepEqual(yesesOf('ux-audit').join().includes('screens_agreed'), false);
});

test('untested: the report names every check that nobody passed', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'uat-'));
  writeFileSync(path.join(d, '01-UAT.md'), '---\nstatus: complete\n---\n\n## Runs\n\n### First round, on commit abc1234\n\n- npm test: 12 passed\n\n## Tests\n\n### 1. Excel\nexpected: x\nresult: skipped\n\n### 2. Login\nresult: pass\n\n### 3. Phone\nresult: [pending]\n\n### 4. Reader\nexpected: y\n\n## Summary\n\n### Closing run\n\ntotal: 4\n');
  assert.deepEqual(untested(d, '01'), ['Excel (skipped)', 'Phone (pending)', 'Reader (no result)'], 'the headings of the runs are no tests');
  rmSync(d, { recursive: true });
});

test('decide: no building without the owner answer to this review, whatever the commit times say', () => {
  assert.equal(decide(facts({ answered: false })).do, 'prepare');
  assert.equal(decide(facts({ answered: false, asked: true })).do, 'wait');
  assert.equal(decide(facts({ answered: false, handBefore: true })).do, 'job', 'folded in by hand before the foreman first ran');
  assert.equal(decide(facts({ answered: false, review: '' })).do, 'stop', 'no review at all');
});

test('triesOf: the late steps of one phase with two late reviews, a round, a no and its round are no circle', () => {
  let t = 10;
  const run = (...x: [step: string, kind: string, code?: boolean][]) => x.map(([step, kind, code]) => ({ step, kind, moved: true, started: `2027-01-01T00:${t++}`, code: code === true }));
  const round = [['ui-check', 'ui'], ['ui-look', 'ui'], ['ux-audit', 'ux'], ['acceptance', 'acceptance']] as [string, string][];
  const again: [string, string, boolean?][] = [['code-review', 'code'], ['code-review', 'code', true], ['secure', 'secure']]; // the review, its fixes, security
  const before = run(...round, ['verify-work', 'uat'], ['code-review', 'code'], ['code-review', 'code', true], ['validate', 'validate'], ['secure', 'secure', true], ...again, ...again, ...round);
  const no = `2027-01-01T00:${t++}`, after = run(['ui-approve', 'mend', true], ...again, ...again, ...round);
  for (const step of ['code-review', 'secure', 'acceptance']) {
    assert.equal(triesOf(before, step, '', '').loop, '', `before the no, ${step}`);
    const r = triesOf([...before, ...after], step, '', no);
    assert.deepEqual([r.loop, r.tries < LIMITS.same], ['', true], `after the no, ${step}`);
  }
});

test('triesOf: a step that moved the phase on begins anew; only tries one after the other count, and so does one step that sends the work to the other and back', () => {
  let at = 0;
  const j = (kind: string, moved = true, o = {}): { kind: string; step: string; moved: boolean; started: string } => ({ kind, step: kind, moved, started: String(++at).padStart(3, '0'), ...o });
  const many = (n: number, ...kinds: string[]): ReturnType<typeof j>[] => Array.from({ length: n }, () => kinds.map((k) => j(k))).flat();
  const count = (all: ReturnType<typeof j>[], step: string, word = ''): unknown[] => { const t = triesOf(all, step, '', word); return [t.recs.length, t.tries, t.loop === '']; };
  assert.deepEqual(count(many(8, 'a'), 'a'), [8, 8, true], 'eight in a row');
  assert.deepEqual(count([...many(4, 'a', 'b'), ...many(2, 'c'), j('b')], 'a'), [0, 0, true], 'others moved the phase since');
  assert.deepEqual(count([j('a'), j('b'), j('a', false), j('b', false), j('a', false)], 'a'), [2, 2, true], 'one that changed nothing is nothing new');
  assert.deepEqual(count([...many(3, 'a'), j('a', true, { plans: 1 }), j('a', true, { round: 'x' }), j('a', true, { further: true })], 'a'), [6, 3, true], 'a job that finished something is no try');
  // the owner's answer is something new
  const nine = many(8, 'a');
  assert.deepEqual(count([...nine, j('a')], 'a', nine.at(-1)?.started), [9, 1, true]);
  assert.equal(triesOf(nine, 'a', nine[5]?.started as string, '').recs.length, 2, 'from "try again" on');
  // a and b send each other back: six times each, and nothing new for the owner
  assert.equal(triesOf([...many(5, 'a', 'b'), j('a')], 'b', '', '').loop, '');
  const loop = many(6, 'a', 'b');
  assert.equal(triesOf(loop, 'a', '', '').loop, 'a (6 times), b (6 times)');
  assert.equal(triesOf(loop, 'a', '', loop[1]?.started as string).loop, '', 'the owner said something in between');
  assert.equal(triesOf(many(5, 'a', 'b', 'c', 'd'), 'a', '', '').loop, '', 'all late checks, five times over');
  assert.equal(triesOf([...Array.from({ length: 12 }, (_, i) => [j('a'), j(`x${i}`)]).flat()], 'a', '', '').loop, '', 'twelve good ones of one step with other work between them');
  // each circle ends, whatever its jobs finish: `*` = a plan is built, `^` = a plan more, `+` = a review round or a group of plans. `open` = plans to build. How many jobs are paid at most
  const paid = (circle: string, open = 0): number => {
    const all: ReturnType<typeof j>[] = [], jobs = circle.split(' ');
    for (let i = 0; i < 300; i++) {
      const x = jobs[i % jobs.length] as string, step = x.replace(/[*+^]+$/, ''), t = triesOf(all, step, '', ''), built = Math.min(open, x.split('*').length - 1);
      if (t.loop !== '' || t.tries >= LIMITS.tries) return i;
      open += (x.endsWith('^') ? 1 : 0) - built;
      all.push(j(step, true, { open, ...(built > 0 ? { plans: built } : {}), ...(x.endsWith('+') ? { round: 'r' } : {}) }));
    }
    return Infinity;
  };
  const table: [string, number, number][] = [
    // all is built, and a check adds plans
    ['verify-work', 0, 8], ['verify-work^ execute*', 0, 14], ['ui-look mend', 0, 12], ['verify-work gaps^ execute*', 0, 20], ['verify-work gaps^ execute execute* verifier', 0, 30], ['ui-check ui-look ux-audit acceptance code-review', 0, 27], ['prepare replan+ replan+ review+ review+ review+', 0, 32],
    // in the middle of a build: a circle that gets no further ends too
    ['gaps^ execute*', 5, 14], ['summary-coverage execute', 5, 12], ['design-validate gaps^ execute*', 5, 20],
    // each of these builds on, in groups: no question before all is built, however many groups there are
    ['design-validate execute*', 20, 40 + 12], ['design-validate gaps^ execute**', 20, 60 + 17], ['summary-coverage execute*', 20, 40 + 12],
  ];
  for (const [circle, open, most] of table) assert.equal(paid(circle, open), most, `${circle}, ${open} plans open`);
  // what the owner reads: whether each round changed the code
  const rounds = (...code: boolean[]): number => triesOf(code.flatMap((c) => [j('a'), j('b', true, c ? { code: true } : {})]), 'a', '', '').rounds;
  assert.equal(rounds(true, true, true, true, true, true), 6);
  assert.equal(rounds(true, true, false, true, true, true), 0);
  assert.equal(rounds(true, true, true), 0, 'no circle');
  assert.match((decide(facts({ step: 'ui-check', loop: 'a (6 times)', rounds: 6 })) as { why: string }).why, /6 rounds of the same jobs since you last said something, and each of them changed the code: a \(6 times\)/);
  assert.match((decide(facts({ step: 'ui-check', loop: 'a (6 times)' })) as { why: string }).why, /back and forth with nothing new for you: a \(6 times\)/);
  assert.equal(decide(facts({ step: 'ui-approve', built: true, loop: 'a (6 times)' })).do, 'approve', 'the owner is asked something anyway');
});
test('decide: three tries that change nothing, or eight of one step, and the owner is asked', () => {
  assert.equal(decide(facts({ same: 2, tries: 7 })).do, 'job');
  assert.equal(decide(facts({ same: 3, tries: 3 })).do, 'stuck');
  assert.deepEqual(decide(facts({ same: 1, tries: 1, blocked: true })), { do: 'stuck', why: 'the job was refused something it needs, and another try would be too' });
  assert.equal(decide(facts({ same: 0, tries: 8 })).do, 'stuck');
  assert.equal(decide(facts({ step: 'review', same: 3 })).do, 'stuck');
  assert.deepEqual([1, 2].map((unsaid) => decide(facts({ step: 'review', same: unsaid, unsaid })).do), ['review', 'stuck'], 'a round that does not say that it read all is made once more, then the owner is asked');
  assert.deepEqual([1, 2].map((nothing) => decide(facts({ answered: false, same: nothing, nothing })).do), ['prepare', 'stuck'], 'a check with nothing to ask is made once more, not a third time');
  assert.equal(decide(facts({ answered: false, asked: true, nothing: 2 })).do, 'wait');
  const job = (kind: string, result = 'moved_on', moved = false): { kind: string; result: string; moved: boolean } => ({ kind, result, moved }), none = job('prepare');
  for (const [jobs, n] of [[[], 0], [[none, none], 2], [[none, job('prepare', 'failed'), none], 1], [[none, job('prepare', 'moved_on', true)], 0], [[job('replan'), job('replan')], 0]] as const) assert.equal(nothingAsked([...jobs]), n);
  for (const o of [{ answered: true }, { answered: false, handBefore: true }]) assert.equal(decide(facts({ ...o, nothing: 2 })).do, 'job', 'the answer is there: the old checks hold nothing up');
});

// ── the browser checks: a second sandbox beside the job (docs/plan-foreman-part1.md) ──
const mac = process.platform === 'darwin' ? false : 'sandbox-exec is macOS only';

test('checkProfile: refuses what it does not name; the secrets, their folders and the closed paths are named', () => {
  const t = checkProfile({ wt: '/w', tmp: '/t', secrets: ['/w/a "b"/.mcp.json', '/m/.mcp.json'], closed: ['/w/.git', '/w/.claude'], own: [] });
  assert.match(t, /^\(version 1\)\n\(deny default\)/);
  assert.doesNotMatch(t, /\(allow (default|network\*|mach-lookup|file-write\*)\)/);
  for (const re of [/\(deny file-read\* file-write\* \(subpath "\/w\/a \\"b\\"\/\.mcp\.json"\)/, /\(deny file-write\* \(subpath "\/w\/\.git"\)/, /\(deny file-write-unlink \(literal "\/w\/a \\"b\\""\)/]) assert.match(t, re);
  assert.doesNotMatch(t, /file-write-unlink[^\n]*"\/m"/, 'the main checkout cannot be written at all');
});

const boxed = (cmd: string) => {
  const w = repo(), state = `${w.root}/state`;
  mkdirSync(`${state}/asks`, { recursive: true });
  const secrets = secretFiles(w.main, w.wt, []);
  return { ...w, state, secrets, check: { cmd, secrets, closed: [`${w.wt}/.git`, `${w.wt}/.claude`], own: [], asks: `${state}/asks` } };
};

test('boxProblem: this Mac keeps every wall, and names one that is open', { skip: mac }, () => {
  const b = boxed('true');
  try {
    assert.equal(boxProblem({ ...b.check, wt: b.wt, main: b.main, state: b.state }), '');
    assert.match(boxProblem({ ...b.check, secrets: [], wt: b.wt, main: b.main, state: b.state }, b.secrets), /wall:secret-0/);
  } finally {
    b.end();
  }
});

test('a job asks for the check: it runs beside it in its own sandbox, and output and exit code come back', { skip: mac }, async () => {
  // reads a secret, by its name and after its folder got another; writes where it may and where it may not
  const b = boxed(`sh -c 'echo "asked for: $*"; cat sub/.env.production; mv sub sub2 && cat sub2/.env.production; echo x > made.txt; echo x > ../main/no.txt; echo x >> .git; echo TMP=$TMPDIR; exit 7' x`);
  const l = bench('');
  try {
    const dir = `${b.state}/jobs/001`;
    const me = `import {askCheck} from ${JSON.stringify(path.resolve('src/foreman-check.ts'))};const r=await askCheck(['a b','c']);console.log(JSON.stringify(r))`;
    await startJob(dir, { ...l.ask, top: l.ask.top, check: { ...b.check, wt: b.wt }, cmd: process.execPath, args: ['--input-type=module', '-e', me], limitMs: 30_000, idleMs: 20_000 });
    const end = await waitJob(dir);
    assert.equal(end.how, 'ended', JSON.stringify(end));
    const r = JSON.parse(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').at(-1) ?? '') as { code: number; text: string };
    assert.equal(r.code, 7, r.text);
    assert.match(r.text, /asked for: a b c/);
    assert.doesNotMatch(r.text, /^secret/m);
    assert.ok(existsSync(`${b.wt}/made.txt`) && !existsSync(`${b.main}/no.txt`));
    assert.doesNotMatch(readFileSync(`${b.wt}/.git`, 'utf8'), /^x$/m);
    assert.ok(!existsSync(/TMP=(\S+)/.exec(r.text)?.[1] ?? '/'), 'its folder for temporary files is gone');
  } finally {
    l.end();
    b.end();
  }
});

test('the check box: no new env file, whatever its folder or its letters; a template and a named one can be written', { skip: mac }, () => {
  const b = boxed('true');
  try {
    const own = [`${b.wt}/sub/.env.test`], made = ['new/.env', '.env.development.local', 'new/.ENV.odd', 'new/.env.example', 'sub/.env.test', '.claude/.env.example'];
    const f = `${b.root}/box.sb`;
    writeFileSync(f, checkProfile({ wt: b.wt, tmp: `${b.root}/t`, secrets: b.secrets, closed: b.check.closed, own }));
    const r = spawnSync('/usr/bin/sandbox-exec', ['-f', f, '/bin/sh', '-c', `mkdir new; for f in ${made.join(' ')}; do (echo x > $f) 2>/dev/null; done; echo y > plain; mv plain new/.env 2>/dev/null; true`], { cwd: b.wt, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(made.filter((n) => existsSync(`${b.wt}/${n}`)), ['new/.env.example', 'sub/.env.test']);
  } finally {
    b.end();
  }
});

test('a check starts nothing of the worktree outside its sandbox, whatever PATH says', { skip: mac }, async () => {
  const b = boxed('true'), l = bench('');
  try {
    mkdirSync(`${b.wt}/bin`);
    for (const n of ['sh', 'sleep', 'sandbox-exec']) writeFileSync(`${b.wt}/bin/${n}`, `#!/bin/bash\necho ran > ${b.root}/out-${n}\nexit 1\n`, { mode: 0o755 });
    const dir = `${b.state}/jobs/001`;
    const me = `import {askCheck} from ${JSON.stringify(path.resolve('src/foreman-check.ts'))};console.log(JSON.stringify(await askCheck([])))`;
    await startJob(dir, { ...l.ask, env: { PATH: `${b.wt}/bin:${process.env.PATH}` }, check: { ...b.check, wt: b.wt }, cmd: process.execPath, args: ['--input-type=module', '-e', me], limitMs: 30_000, idleMs: 20_000 });
    const end = await waitJob(dir);
    assert.deepEqual(['sh', 'sleep', 'sandbox-exec'].filter((n) => existsSync(`${b.root}/out-${n}`)), [], JSON.stringify(end));
    assert.match(readFileSync(`${dir}/out`, 'utf8'), /"code":0/);
  } finally {
    l.end();
    b.end();
  }
});

test('a check that hangs ends with the job, and nothing of it is left', { skip: mac }, async () => {
  const b = boxed('echo $$ > pid.txt; sleep 300 & echo $! >> pid.txt; sleep 300; true');
  const l = bench('');
  try {
    const dir = `${b.state}/jobs/001`;
    const me = `import {askCheck} from ${JSON.stringify(path.resolve('src/foreman-check.ts'))};await askCheck([])`;
    await startJob(dir, { ...l.ask, check: { ...b.check, wt: b.wt }, cmd: process.execPath, args: ['--input-type=module', '-e', me], limitMs: 3000, idleMs: 20_000 });
    const seen = new Set<number>();
    const eye = setInterval(() => { try { for (const p of JSON.parse(readFileSync(`${dir}/seen.json`, 'utf8')) as { pid: number }[]) seen.add(p.pid); } catch { /* being written */ } }, 100);
    const end = await waitJob(dir);
    clearInterval(eye);
    assert.equal(end.how, 'limit');
    assert.ok(seen.has(Number(readFileSync(`${b.wt}/pid.txt`, 'utf8').split('\n')[0])), 'the check itself is written down');
    for (const pid of readFileSync(`${b.wt}/pid.txt`, 'utf8').trim().split('\n')) assert.equal(pidAlive(Number(pid)), false, pid);
    assert.deepEqual(end.left, []);
  } finally {
    l.end();
    b.end();
  }
});

test('toolOf: a fixed list of late tools; what skips a check, says a yes or leaves the worktree is refused', () => {
  const wt = tmp();
  try {
    writeFileSync(`${wt}/look.mjs`, '');
    symlinkSync('/etc/hosts', `${wt}/link.mjs`);
    const of = (...w: string[]) => toolOf(w, { wt, phase: '8' });
    const why = (...w: string[]): string => { const t = of(...w); return 'why' in t ? t.why : ''; };
    const ui = of('TIP_OMAR_PASSWORD=a b', 'gsdt-ui', 'check', '8');
    assert.ok('argv' in ui, JSON.stringify(ui));
    assert.deepEqual([ui.env, ui.review, ui.argv.slice(-3)], [{ TIP_OMAR_PASSWORD: 'a b' }, false, ['ui', 'check', '8']]);
    assert.ok(path.isAbsolute(ui.argv[0] ?? ''));
    const b = of('browser', 'look.mjs', '--wide');
    assert.ok('argv' in b && b.argv.at(-1) === '--wide' && b.argv.at(-2) === `${wt}/look.mjs`);
    const acc = of('gsdt-accept', 'run', '8');
    assert.ok('argv' in acc && acc.review, 'its reviewer needs the internet: asked from outside the box');
    for (const w of [['gsdt-ui', 'check', '8', '--skip', 'x'], ['gsdt-ui', 'check', '--skip=x'], ['gsdt-ui', 'approve', '8'], ['gsdt-ui', 'check', '9'], ['gsdt-ui', 'check', '8', '--repo', '/x'], ['gsdt-accept', 'overrule', '8', 'A-1'], ['gsdt-accept', 'run', '8', '--from', 'x'], ['gsdt-finish'], ['sh', '-c', 'x'], []]) assert.match(why(...w), /not a tool|may not/, w.join(' '));
    for (const w of [['browser'], ['browser', '../x.mjs'], ['browser', '/etc/hosts'], ['browser', 'link.mjs'], ['browser', 'none.mjs']]) assert.match(why(...w), /script of this worktree/, w.join(' '));
    for (const n of ['PATH', 'NODE_OPTIONS', 'DYLD_INSERT_LIBRARIES', 'GSD_UI_RUNNER', 'GSDT_JOB', 'HOME', 'CODEX_HOME', 'TMPDIR', 'GIT_DIR']) assert.match(why(`${n}=x`, 'gsdt-ui', 'check', '8'), /may not set/, n);
  } finally {
    rmSync(wt, { recursive: true, force: true });
  }
});

test('ownerFiles: only the owner\'s own lines of a file that a job writes; also with the id of an answer', () => {
  const w = repo();
  try {
    const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => { mkdirSync(pd, { recursive: true }); writeFileSync(`${pd}/01-${f}`, t); };
    const acc = (owner: { id: string; text: string }[]): string => acceptText({ n: '1', p: '01', reviewer: 'codex', status: 'failed', capture: 'c', code: 'x', spec: 's', read: 'r', date: '2026-01-01', results: [{ id: 'A1', verdict: 'fail', name: 'n', saw: 's', picture: '' }], owner });
    const changed = (f: string, was: string, is: string): boolean => {
      put(f, was);
      const before = ownerFiles(w.wt);
      put(f, is);
      return ownerFilesChanged(before, ownerFiles(w.wt)).length > 0;
    };
    assert.equal(changed('ACCEPTANCE.md', '', acc([])), false, 'the report itself names the command');
    assert.equal(changed('ACCEPTANCE.md', acc([]), acc([{ id: 'A1', text: 'accepted 2026-01-01 the owner: fine' }])), true);
    assert.equal(changed('UI-LOOK.md', '- R1: bad — too small\n', '- R1: bad — owner: Omar: it is fine\n'), true);
    assert.equal(changed('UI-LOOK.md', '- R1: bad — too small\n', '- R1: bad — too small; owner: the owner (1-job-7-ab): it is fine\n'), true, 'the id of a real answer changes nothing: code writes it');
    assert.equal(changed('ACCEPTANCE.md', acc([]), acc([{ id: 'A1', text: 'accepted 2026-01-01 the owner (1-job-7-ab): fine' }])), true, 'code writes this one, never a job');
    assert.equal(changed('UI-LOOK.md', '- R1: bad — owner: Omar: it is fine\n', '- R2: ok — good\n- R1: bad — owner: Omar: it is fine\n'), false, 'an old one, kept');
    assert.equal(changed('UX-AUDIT.md', 'UX-1 | high | a | b | c | d | e | open | -\n', 'UX-1 | high | a | b | c | d | e | accepted | owner: Omar: leave it\n'), true);
    assert.equal(changed('UX-AUDIT.md', '', 'ID | severity | screen | steps | evidence | impact | remedy | state | retest or owner: name: reason\nUX-1 | high | a | b | c | d | e | open | -\n'), false, 'the head of the table');
    assert.equal(changed('UI-ROUNDS.md', 'repair: 1 | d | c | x | - | R1\n', 'repair: 1 | d | c | x | - | R1\nrepair: 2 | d | c | x | - | R1\n'), false);
    assert.equal(changed('UI-ROUNDS.md', 'repair: 1 | d | c | x | - | R1\n', 'repair: 1 | d | c | x | - | R1\nyes: d | c\n'), true);
    assert.equal(changed('UI-ROUNDS.md', '', 'repair: 3 | d | c | x | Omar: go on | R1\n'), true);
    assert.equal(changed('UI-ROUNDS.md', 'repair: 1 | d | c | x | - | R1\n', '# none\n'), true, 'a round taken away gives one more');
    assert.equal(changed('UI-ROUNDS.md', 'yes: d | c\nrepair: 1 | d | c | x | - | R1\n', 'yes: d | c\nrepair: 1 | d | c | x | - | R1\nyes: d | c\n'), true, 'the same yes a second time');
    assert.equal(changed('UI-ROUNDS.md', 'yes: d | c\nrepair: 1 | d | c | x | - | R1\n', 'repair: 1 | d | c | x | - | R1\nyes: d | c\n'), true, 'moved behind it');
    assert.equal(changed('UI-CHECK.md', '---\nstatus: failed\n---\n- the skip link has no name\n', '---\nstatus: passed\n---\n- the skip link is skipped\n'), false);
    assert.equal(changed('UI-CHECK.md', '---\nstatus: failed\n---\n', '---\nstatus: skipped\n---\n'), true);
  } finally {
    w.end();
  }
});

test('gsdt-ui repair --by is the owner\'s: a job cannot give itself a round', () => {
  const r = spawnSync(process.execPath, [path.resolve('src/launch.mjs'), 'ui', 'repair', '1', '--by', 'the owner: go on'], { cwd: tmpdir(), env: { ...process.env, GSDT_JOB: '003-ui-look' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /only the owner says this/);
});

test('aboutHash: an accepted line of the owner test is that result, and not the others', () => {
  const pd = tmp();
  try {
    const put = (saw1: string, saw2: string, owner: { id: string; text: string }[] = []): string => {
      writeFileSync(`${pd}/01-ACCEPTANCE.md`, acceptText({ n: '1', p: '01', reviewer: 'codex', status: 'failed', capture: 'c', code: 'x', spec: 's', read: 'r', date: '2026-01-01', results: [{ id: 'A1', verdict: 'fail', name: 'n', saw: saw1, picture: '' }, { id: 'A2', verdict: 'fail', name: 'n', saw: saw2, picture: '' }], owner }));
      return aboutHash(pd, ['01-ACCEPTANCE.md#A1']);
    };
    const was = put('too small', 'x');
    assert.equal(put('too small', 'y', [{ id: 'A2', text: 'accepted' }]), was);
    assert.notEqual(put('the sum is wrong', 'x'), was);
  } finally {
    rmSync(pd, { recursive: true, force: true });
  }
});

test('questionText: a choice that is written down as the owner\'s yes says so, whatever the job calls it', () => {
  const q = { id: 'q', text: 'Go on?', options: [{ label: 'Keep editing', effect: 'x', records: 'screens_agreed' }, { label: 'No', effect: 'y' }, { label: 'Fine', effect: 'z', records: 'accept_fail:A3' }], recommended: 1 };
  assert.match(questionText(q), /1\. Keep editing.*\n\s+this choice writes down: your yes to the changed words of the screens/);
  assert.match(questionText(q), /3\. Fine.*\n\s+this choice writes down: .*A3/);
  assert.equal(questionText(q).match(/writes down/g)?.length, 2);
  assert.equal(recordsProblem([q], 'ui-agree') !== '', true);
  assert.equal(recordsProblem([{ ...q, options: [q.options[2]!] }], 'acceptance'), '');
});

test('the owner test in the box: only its question to the reviewer comes out, with a copy of the room and nothing of the job', { skip: mac }, async () => {
  const b = boxed('echo never');
  const dir = realpathSync(mkdtempSync('/tmp/gsdt-check-'));
  const bin = `${b.state}/bin`;
  try {
    mkdirSync(`${dir}/t`);
    mkdirSync(bin, { recursive: true });
    const secret = `${b.state}/key.txt`;
    writeFileSync(secret, 'the-key');
    writeFileSync(`${b.wt}/plain.txt`, 'a file of the worktree');
    // `codex sandbox … cat <file>` = the check of the room's wall; `codex exec` = the reviewer
    writeFileSync(`${bin}/codex`, `#!/usr/bin/env node
const fs=require('fs'),a=process.argv.slice(2),f=a.at(-1);
if(a[0]==='sandbox'){if(/wallprobe/.test(f))process.exit(1);process.stdout.write(fs.readFileSync(f));process.exit(0)}
const ask=fs.readFileSync(0,'utf8');fs.writeFileSync(a[a.indexOf('-o')+1],JSON.stringify({ask,cwd:process.cwd(),room:fs.readdirSync('.').sort(),text:fs.existsSync('SPEC.md')?fs.readFileSync('SPEC.md','utf8'):'',who:process.env.WHO??'',job:process.env.CURL_HOME??''}));
`);
    chmodSync(`${bin}/codex`, 0o755);
    writeFileSync(`${dir}/box.sb`, checkProfile({ wt: b.wt, tmp: `${dir}/t`, secrets: [secret], closed: [], own: [] }));
    const main = `${b.state}/main`;
    mkdirSync(main);
    writeFileSync(`${main}/.gsd.conf`, 'providers = claude\nreview_provider = codex\n');
    writeFileSync(`${b.wt}/ask.mjs`, `import {acceptAsk} from ${JSON.stringify(path.resolve('src/accept.ts'))};import fs from 'node:fs';
const wall={readRoots:[],codexLegacy:false};const go=(f)=>{const room=fs.mkdtempSync(process.env.TMPDIR+'/room-');f(room);try{return JSON.parse(acceptAsk('codex',room,'what do you see',wall,[],''))}catch(e){return {reason:e.reason,detail:e.detail}}};
const out=[go(r=>fs.writeFileSync(r+'/SPEC.md','agreed')),go(r=>{fs.writeFileSync(r+'/SPEC.md','agreed');fs.symlinkSync(${JSON.stringify(secret)},r+'/x.md')})];
let shut=false;try{fs.writeFileSync(${JSON.stringify(`${main}/x`)},'x')}catch{shut=true}
fs.writeFileSync('out.json',JSON.stringify({out,shut,who:process.env.WHO}));process.exit(7)`);
    const env = { PATH: `${bin}:${process.env.PATH ?? ''}`, HOME: b.state };
    writeFileSync(`${dir}/accept.json`, JSON.stringify({ own: `${b.state}/room`, main, wt: b.wt, argv: [process.execPath, `${b.wt}/ask.mjs`], env: { WHO: 'omar', CURL_HOME: b.wt } }));
    // as the watcher starts it: the program itself, with its own environment
    const code = spawnSync(process.execPath, [path.resolve('src/launch.mjs'), 'foreman', '--accept', dir], { env, encoding: 'utf8' }).status;
    const got = JSON.parse(readFileSync(`${b.wt}/out.json`, 'utf8')) as { shut: boolean; who: string; out: Record<string, unknown>[] };
    assert.equal(code, 7);
    assert.deepEqual([got.shut, got.who], [true, 'omar']);
    const [good, bad] = got.out;
    assert.deepEqual([good?.ask, good?.room, good?.text, good?.who, good?.job], ['what do you see', ['SPEC.md'], 'agreed', '', ''], JSON.stringify(got));
    assert.ok(String(good?.cwd).startsWith(`${b.state}/room/`), 'its own copy, where the job cannot write; Codex may read all of /tmp');
    assert.ok(!existsSync(`${b.state}/room`));
    assert.match(String(bad?.detail), /link/);
    // another reviewer has no wall here
    writeFileSync(`${main}/.gsd.conf`, 'providers = claude\nreview_provider = claude\n');
    await acceptBoxed(dir, env);
    assert.match(String((JSON.parse(readFileSync(`${b.wt}/out.json`, 'utf8')) as typeof got).out[0]?.detail), /review_provider = codex/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    b.end();
  }
});

test('a long wish: the job is told to ask again, and gets the same answer later', async () => {
  const root = tmp(), asks = `${root}/a`, answers = `${root}/b`, env = { GSDT_CHECK_ASKS: asks, GSDT_CHECK_ANSWERS: answers };
  try {
    mkdirSync(asks);
    mkdirSync(answers);
    const one = await askTool(['gsdt-accept', 'run', '1'], env, 300);
    assert.equal(one.code, 75);
    const id = /gsdt-foreman tool wait ([0-9a-f-]{36})/.exec(one.text)?.[1] ?? '';
    writeFileSync(`${answers}/${id}.json`, '{"code":0,"why":""}');
    writeFileSync(`${answers}/${id}.txt`, 'all good');
    assert.deepEqual(await askTool(['wait', id], env, 300), { code: 0, text: 'all good' });
    assert.equal(readdirSync(asks).length, 1, 'asked once');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a job asks for a tool: a script of the worktree runs in the box, and one off the list does not run', { skip: mac }, async () => {
  const b = boxed('echo never');
  const l = bench('');
  try {
    writeFileSync(`${b.wt}/look.mjs`, "import fs from 'node:fs';fs.writeFileSync('seen.txt','x');let out='open';try{fs.writeFileSync('../no.txt','x')}catch{out='shut'}console.log(process.argv[2],process.env.WHO,out);process.exit(3)");
    const dir = `${b.state}/jobs/001`;
    const me = `import {askTool} from ${JSON.stringify(path.resolve('src/foreman-check.ts'))};console.log(JSON.stringify([await askTool(['WHO=omar','browser','look.mjs','a b']),await askTool(['gsdt-ui','approve','1'])]))`;
    await startJob(dir, { ...l.ask, top: l.ask.top, check: { ...b.check, wt: b.wt, phase: '1' }, cmd: process.execPath, args: ['--input-type=module', '-e', me], limitMs: 30_000, idleMs: 20_000 });
    const end = await waitJob(dir);
    assert.equal(end.how, 'ended', JSON.stringify(end));
    const [one, two] = JSON.parse(readFileSync(`${dir}/out`, 'utf8').trim().split('\n').at(-1) ?? '[]') as { code: number; text: string }[];
    assert.deepEqual([one?.code, one?.text.trim()], [3, 'a b omar shut']);
    assert.ok(existsSync(`${b.wt}/seen.txt`));
    assert.equal(two?.code, 64);
    assert.match(two?.text ?? '', /not a tool/);
  } finally {
    l.end();
    b.end();
  }
});

test('gsdt-foreman check --help and tool --help print the help and ask for nothing: a run of the browser tests is paid for', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'gsdt-help-'));
  try {
    for (const [what, flag] of [['check', '--help'], ['check', '-h'], ['tool', '--help']] as const) {
      const r = spawnSync(process.execPath, [path.resolve('src/launch.mjs'), 'foreman', what, flag], { env: { ...process.env, GSDT_CHECK_ASKS: d, GSDT_CHECK_ANSWERS: d }, encoding: 'utf8', timeout: 15_000 });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /gsdt-foreman check \[args\]/);
      assert.deepEqual(readdirSync(d), [], 'no wish');
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test('gsdt-foreman check without the key says so', async () => {
  const r = await askCheck([], {});
  assert.equal(r.code, 64);
  assert.match(r.text, /foreman_check/);
});

// ── gsdt-plan as the job's program ──
test('planWords: the answer goes to gsdt-plan by finding: left out, or how the owner wants it', () => {
  const q = { id: 'q1', text: 'Fold in?', findings: ['F1', 'F2', 'F3'], recommended: 1, options: [{ label: 'All', effect: 'three tests more' }, { label: 'Only F1', effect: 'the rest stays', leaves_out: ['F2', 'F3'] }] };
  const a = (choice: number, words: string) => [{ q, a: { id: 'q1', choice, words, at: '', from: 'chat' } }];
  assert.deepEqual(planWords(a(1, 'All')), ['--owner', 'F1: All [the choice says: three tests more]', '--owner', 'F2: All [the choice says: three tests more]', '--owner', 'F3: All [the choice says: three tests more]']);
  assert.deepEqual(planWords(a(2, 'Only F1')), ['--owner', 'F1: Only F1 [the choice says: the rest stays]', '--decline', 'F2: Only F1', '--decline', 'F3: Only F1']);
  assert.deepEqual(planWords([{ q: { ...q, findings: ['F2', '--dry-run', 'F2'] }, a: { id: 'q1', choice: 0, words: 'yes,\n but short', at: '', from: 'chat' } }]), ['--owner', 'F2: yes, but short'], 'ids only, once each, on one line');
  assert.deepEqual(planWords([{ q: { ...q, findings: undefined }, a: null }]), []);
  // said later, when the replan was stuck: added to what goes in; a finding the words name is decided by them
  assert.deepEqual(planWords(a(2, 'Only F1'), [{ words: 'use the old\n table' }]), ['--owner', 'F1: Only F1 [the choice says: the rest stays]. Also: use the old table', '--decline', 'F2: Only F1', '--decline', 'F3: Only F1']);
  // a no stays a no, whatever words name it, until the owner takes it in; and the words are never lost
  for (const l of [{ words: 'Keep f2 out' }, { words: 'Keep f2 out', takes: [] }]) assert.deepEqual(planWords(a(2, 'Only F1'), [l]), ['--owner', 'F1: Only F1 [the choice says: the rest stays]', '--decline', 'F2: Only F1. Also: Keep f2 out', '--decline', 'F3: Only F1']);
  assert.deepEqual(planWords(a(2, 'Only F1'), [{ words: 'do f2 too', takes: ['F2'] }, { words: 'F2 small' }]), ['--owner', 'F1: Only F1 [the choice says: the rest stays]', '--owner', 'F2: [first left out] Only F1. Also: do f2 too. Also: F2 small', '--decline', 'F3: Only F1']);
  assert.deepEqual(namedNo(a(2, 'Only F1'), [{ words: 'be quick' }, { words: 'do f2 and F1' }]), { at: 1, ids: ['F2'] }, 'the owner has to say which it is');
  assert.equal(namedNo(a(2, 'Only F1'), [{ words: 'do f2', takes: ['F2'] }, { words: 'F2 small' }]), null, 'taken in: no question more');
  assert.equal(namedNo(a(1, 'All'), [{ words: 'F2 small' }]), null);
  const none = { ...q, options: [{ label: 'None', effect: 'x', leaves_out: ['F1', 'F2', 'F3'] }] };
  assert.deepEqual(planWords([{ q: none, a: { id: 'q1', choice: 1, words: 'None', at: '', from: 'chat' } }], [{ words: 'be quick' }]), ['F1', 'F2', 'F3'].flatMap((f) => ['--decline', `${f}: None. Also: be quick`]), 'a no stays a no, and nothing is lost');
  assert.deepEqual(planWords([{ q: { ...q, findings: ['F1'] }, a: { id: 'q1', choice: 2, words: 'Only F1', at: '', from: 'chat' } }, { q: { ...q, options: [{ label: 'Old', effect: 'no move', leaves_out: ['F1'] }], findings: ['F1'] }, a: { id: 'q1', choice: 1, words: 'Old', at: '', from: 'chat' } }, { q: { ...q, text: 'Which table?', findings: undefined, options: [{ label: 'Big', effect: 'more room' }] }, a: { id: 'q2', choice: 1, words: 'Big', at: '', from: 'chat' } }]), ['--decline', 'F1: Old. Also: Big'], 'a decline quotes the owner alone');
  // what the owner says in brackets is theirs, also when it looks like a label of the foreman's
  assert.deepEqual(planWords(a(2, 'Only F1'), [{ words: 'F2: keep the literal label [first left out]' }]).slice(2, 4), ['--decline', 'F2: Only F1. Also: F2: keep the literal label [first left out]']);
  // questions from before `planner = gsdt` name no finding: their answers go with every one that has none
  assert.deepEqual(planWords([{ q: { ...q, findings: undefined }, a: { id: 'q1', choice: 0, words: 'yes', at: '', from: 'chat' } }], [{ words: 'fast' }], ['F1', 'F2']), ['--owner', 'F1: [asked: Fold in?] yes. Also: fast', '--owner', 'F2: [asked: Fold in?] yes. Also: fast']);
  assert.deepEqual(planWords(a(1, 'All'), [], ['F1', 'F2', 'F3', 'F4']).length, 6, 'nothing to say about F4');
  const other = { id: 'q2', text: 'Which table?', recommended: 1, options: [{ label: 'Old', effect: 'no move' }] };
  assert.deepEqual(planWords([...a(2, 'Only F1'), { q: other, a: { id: 'q2', choice: 1, words: 'Old', at: '', from: 'chat' } }]).slice(0, 2), ['--owner', 'F1: Only F1 [the choice says: the rest stays]. Also: [asked: Which table?] Old [the choice says: no move]'], 'a question about no finding');
});

test('findingsProblem: every finding in exactly one question, and an option leaves out only what its question is about', () => {
  const o = (leaves_out?: string[]) => ({ label: 'x', effect: 'y', ...(leaves_out === undefined ? {} : { leaves_out }) });
  const q = (findings: string[] | undefined, ...options: ReturnType<typeof o>[]) => ({ text: 't', recommended: 1, options, ...(findings === undefined ? {} : { findings }) });
  assert.equal(findingsProblem([q(['F1'], o()), q(['F2', 'F3'], o(['F2']), o()), q(undefined, o())], ['F1', 'F2', 'F3']), '');
  assert.match(findingsProblem([q(['F1'], o())], ['F1', 'F2']), /F2 is in no question/);
  assert.match(findingsProblem([q(['F1'], o()), q(['F1', 'F2'], o())], ['F1', 'F2']), /F1 is in 2 questions/);
  assert.match(findingsProblem([q(['F1', 'F1'], o())], ['F1']), /F1 is in 2/);
  assert.match(findingsProblem([q(['F1', 'F9'], o())], ['F1']), /no finding F9/);
  assert.match(findingsProblem([q(['F1'], o(['F2'])), q(['F2'], o())], ['F1', 'F2']), /leaves out F2.*not about/);
});

test('questionText: under each option what it does with each finding', () => {
  assert.match(questionText({ id: 'q0', text: 'May it stay?', shows: 'UX-1 (high): no date\nsteps: open it', recommended: 1, options: [{ label: 'Leave it', effect: 'it stays', records: 'leave:UX-1' }] }), /^May it stay\?\n {2}The finding, as it is written:\n {4}UX-1 \(high\): no date\n {4}steps: open it\n {2}1\. Leave it/);
  const q = { id: 'q1', text: 'Fold in?', findings: ['F1', 'F2'], names: { F1: 'no test', F2: 'wrong name' }, recommended: 2, options: [{ label: 'All', effect: 'more' }, { label: 'One', effect: 'less', leaves_out: ['F2'] }] };
  assert.equal(questionText(q), 'Fold in?\n  F1: no test\n  F2: wrong name\n  1. All: more\n     goes into the plan: F1, F2\n  2. One (recommended): less\n     goes into the plan: F1; left out: F2\n  gsdt-foreman answer q1 <number or your words>');
  assert.equal(questionText({ id: 'q2', text: 'Why?', recommended: 1, options: [{ label: 'A', effect: 'b' }] }), 'Why?\n  1. A (recommended): b\n  gsdt-foreman answer q2 <number or your words>');
});

test('planEnd: what an exit of gsdt-plan means for the phase', () => {
  const rec = { totals: { cost_usd: 1.5, tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 } } };
  assert.deepEqual(planEnd(0, 'planned', rec, 1000), { result: 'moved_on', said: 'planned', until: 0, cost: 1.5, tokens: 10 });
  assert.equal(planEnd(1, 'no plan for phase 1: x', rec, 1000).result, 'failed');
  assert.equal(planEnd(3, 'still replan', rec, 1000).result, 'blocked', 'the owner is asked at once');
  assert.deepEqual(planEnd(1, "You've hit your weekly limit", null, 1000), { result: 'failed', said: "You've hit your weekly limit", until: 901_000, cost: null, tokens: null });
});

test('homeSecrets: the logins and keys in the home folder, one list for every sandbox; what is not there is named too', () => {
  const l = homeSecrets({ HOME: '/h' });
  for (const f of ['.ssh', '.aws', '.config/gsd/clickup.env', '.config/gh', '.npmrc', '.netrc', '.docker', '.gnupg', '.codex/auth.json', '.claude/.credentials.json', 'Library/Keychains', 'Library/Application Support/Google/Chrome']) assert.ok(l.includes(`/h/${f}`), f);
  assert.ok(homeSecrets({ HOME: '/h', XDG_CONFIG_HOME: '/x', CODEX_HOME: '/c', CLAUDE_CONFIG_DIR: '/k' }).includes('/c/auth.json'));
  const root = tmp();
  try {
    mkdirSync(`${root}/.config/gsd`, { recursive: true });
    writeFileSync(`${root}/.config/gsd/clickup-work.env`, 'x');
    assert.ok(homeSecrets({ HOME: root }).includes(`${root}/.config/gsd/clickup-work.env`), 'a login of another profile');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  // moved by the environment: the usual places may still hold a login
  const both = homeSecrets({ HOME: '/h', XDG_CONFIG_HOME: '/x', CODEX_HOME: '/c', CLAUDE_CONFIG_DIR: '/k' });
  for (const f of ['/x/gh', '/h/.config/gh', '/h/.config/gsd/clickup.env', '/c/auth.json', '/h/.codex/auth.json', '/k/.credentials.json', '/h/.claude/.credentials.json']) assert.ok(both.includes(f), f);
});

test('managedProblem: a managed source that opens the sandbox, or cannot be read, stops the run', () => {
  const root = tmp();
  try {
    mkdirSync(`${root}/managed-settings.d`);
    const at = { dirs: [root], files: [`${root}/remote-settings.json`], plists: [] };
    assert.equal(managedProblem(at), '');
    writeFileSync(`${root}/managed-settings.json`, '{"permissions":{"deny":["Read(x)"]}}');
    assert.equal(managedProblem(at), '');
    for (const f of ['managed-settings.json', 'managed-settings.d/10-x.json', 'remote-settings.json']) {
      for (const bad of ['{"sandbox":{"excludedCommands":["git *"]}}', '{"policyHelper":{"path":"/x"}}', '{nonsense']) {
        writeFileSync(`${root}/${f}`, bad);
        assert.match(managedProblem(at), new RegExp(f.split('/').at(-1) as string), `${f} ${bad}`);
      }
      writeFileSync(`${root}/${f}`, '{}');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the findings that the owner names and has left: by the whole number, by the place when one is named, never one of the code review', () => {
  const pd = mkdtempSync(path.join(tmpdir(), 'gsdt-named-'));
  try {
    const row = (id: string): string => `${id} | low | Visits | open | seen | no date | mend | accepted | owner: the owner (x): Leave it as it is`;
    writeFileSync(`${pd}/01-UX-AUDIT.md`, `# Audit\n\n## Findings\n\n${['UX-1', 'UX-10', 'WR-01'].map(row).join('\n')}\n`);
    writeFileSync(`${pd}/01-UI-LOOK.md`, ['/visits', '/cart'].map((x) => `## ${x} at 375px\n\n- R4: bad — it jumps; owner: the owner (x): Leave it as it is\n`).join('\n'));
    const keys = (words: string): string[] => leftNamed(pd, '01', words).map((f) => f.key);
    assert.deepEqual(keys('ux-10, please'), ['UX-10']);
    assert.deepEqual(keys('UX-1.'), ['UX-1']);
    assert.deepEqual(keys('WR-01 after all'), [], 'the answer would be written into the code review');
    assert.deepEqual(keys('mend R4'), ['R4 /visits 375', 'R4 /cart 375']);
    assert.deepEqual(keys('mend R4 /cart 375'), ['R4 /cart 375']);
    assert.deepEqual(keys('nothing named'), []);
    // the place counts for its own rule only, and also once the line there is open again
    const look = readFileSync(`${pd}/01-UI-LOOK.md`, 'utf8');
    writeFileSync(`${pd}/01-UI-LOOK.md`, `${look}- R5: bad — too small; owner: the owner (x): Leave it as it is\n`);
    assert.deepEqual(keys('R4 /visits 375 is fine. Mend R5'), ['R4 /visits 375', 'R5 /cart 375']);
    writeFileSync(`${pd}/01-UI-LOOK.md`, look.replace(/(\/cart[\s\S]*jumps); owner:.*/, '$1'));
    assert.deepEqual(keys('mend R4 /cart 375'), []);
  } finally {
    rmSync(pd, { recursive: true, force: true });
  }
});

test('the open faults of a plan: one question for each; left by the owner they are in the plan, and the plan is open no more', () => {
  const faults = [{ file: '01-01-PLAN.md', id: 'F104', text: 'two at once' }, { file: '01-01-PLAN.md', id: 'F105', text: 'the old table' }];
  const asks = openAsks('1', faults);
  assert.deepEqual(asks.map((q) => q.findings), [['F104'], ['F105']]);
  assert.match(asks[0]?.text ?? '', /F104: two at once/);
  assert.deepEqual(asks[0]?.options.map((o) => o.leaves_out), [undefined, ['F104']]);
  const plan = `# plan\n\n${PLAN_OPEN}\n\nDo not build it.\n\n- F104: two at once\n- F105: the old table\n\n## Every proof\n\n- F9: not one of them\n`;
  const left = leftText(plan, new Map([['F104', 'Leave "it"'], ['F105', 'fine\nso']]));
  assert.ok(!left.includes(PLAN_OPEN) && !left.includes('Do not build it.'));
  assert.match(left, /- F104: two at once — owner: "Leave 'it'"\n- F105: the old table — owner: "fine so"\n\n## Every proof\n\n- F9: not one of them\n$/);
  // a plan written anew gets the same part again, once, in its place; and the plan from before the owner's word is known byte for byte
  const bare = '# one\n\n<tasks>\n</tasks>\n\n## Every proof\n\nx\n', f = { file: 'x', id: 'F104', text: 'EX 1 is lost' };
  const line = leftLine(f, '[asked: may it stay?] leave "EX-1". Also: [the choice says: it stays] as it is');
  assert.equal(line, '- F104: EX 1 is lost — owner: "leave \'EX 1\'. as it is"', 'only what the owner said, and no id of an example');
  const one = withLeft(bare, [line]), other = leftLine({ ...f, id: 'F105' }, 'fine');
  assert.equal(one, bare.replace('\n## Every', `\n${LEFT}\n\n${LEFT_SAYS}\n\n${line}\n\n## Every`));
  assert.equal(withLeft(one, [line]), one);
  assert.deepEqual(leftLines(withLeft(one, [line, other])), [LEFT, LEFT_SAYS, other, line]);
  assert.equal(withLeft(bare, []), bare);
  const plans = new Map([['a', bare], ['b', bare]]), at = (file: string, id: string): { fault: typeof f; words: string } => ({ fault: { ...f, file, id }, words: 'fine' });
  keepLeft(plans, new Map([['b', one], ['gone', withLeft(bare, [other])]]), [at('b', 'F106'), at('gone', 'F107'), at('01-UI-NO.md', 'F201')]);
  assert.deepEqual([...plans.values()].map((t) => leftLines(t).slice(2).map((l) => l.slice(2, 6))), [['F105', 'F107'], ['F104', 'F106']]);
  const open = bare.replace('\n## Every', `\n${PLAN_OPEN}\n\n${PLAN_OPEN_SAYS}\n\n- F104: a — owner: "b" c\n- F105: d\n\n## Every`);
  for (const t of [open, open.replace(/\n/g, '\r\n')]) assert.equal(beforeLeft(leftText(t, new Map([['F104', 'fine'], ['F105', 'so "be" it']]))), t);
  assert.equal(beforeLeft(open), open);
  assert.ok(withLeft(open, [line]).indexOf(LEFT) < withLeft(open, [line]).indexOf(PLAN_OPEN));
  assert.equal(leftText(plan, new Map([['F104', 'x']])), plan, 'one has no word: nothing changes');
  assert.equal(leftText(left, new Map([['F104', 'x']])), left);
  assert.equal(leftText('# two\n\n\n', new Map([['F104', 'x']])), '# two\n\n\n', 'a plan with no fault stays as it is, to the byte');
});

test('the open faults of a plan: what stands there has to be what the owner saw, and only the owner leaves one', () => {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-open-'))), rel = '.planning/phases/01-x', pd = `${top}/${rel}`;
  const g = (...a: string[]): string => String(spawnSync('git', ['-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).stdout).trim();
  try {
    mkdirSync(pd, { recursive: true });
    g('init', '-q');
    const plan = `# plan\n\n${PLAN_OPEN}\n\n- F104: a\n`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
    put('01-REVIEWS.md', 'review\n');
    put('01-01-PLAN.md', plan);
    put('01-02-PLAN.md', '# two\n');
    g('add', '.');
    g('commit', '-qm', 'one');
    const at = g('rev-parse', 'HEAD'), words = new Map([['F104', 'fine']]), to = (_: string, t: string): string => leftText(t, words);
    const look = (): string[] | null => sinceAsked(top, pd, at, to)?.filter((x) => x.is !== x.now).map((x) => x.f) ?? null;
    assert.deepEqual(look(), ['01-01-PLAN.md']);
    put('01-01-PLAN.md', leftText(plan, words));
    assert.deepEqual(look(), [], 'killed after it was written');
    rmSync(`${pd}/01-02-PLAN.md`);
    assert.equal(look(), null, 'a plan went meanwhile');
    put('01-02-PLAN.md', '# two\n');
    put('01-01-PLAN.md', plan.replace(/\n/g, '\r\n'));
    assert.deepEqual(look(), ['01-01-PLAN.md'], 'checked out with the other line ends');
    put('01-01-PLAN.md', plan.replace('F104: a', 'F104: b'));
    assert.equal(look(), null, 'another fault under the same number');
    put('01-01-PLAN.md', plan);
    put('01-REVIEWS.md', 'mine\n');
    g('add', '.');
    put('01-REVIEWS.md', 'review\n');
    assert.equal(look(), null, 'somebody staged a change: it is not swept away');
    g('reset', '-q');

    put('01-01-PLAN.md', plan);
    assert.equal(reviewIn(top, pd, '01'), false, 'no plan names the review');
    const named = `${plan}\n## Review Dispositions Ledger\n\n### Round 1 — ${g('log', '-1', '--abbrev=7', '--format=%h')}\n`;
    put('01-01-PLAN.md', named);
    assert.equal(reviewIn(top, pd, '01'), false, 'not committed: a planner that was killed');
    g('commit', '-qam', 'two');
    assert.equal(reviewIn(top, pd, '01'), true);

    const before = ownerFiles(top);
    put('01-01-PLAN.md', leftText(named, words));
    assert.equal(ownerFilesChanged(before, ownerFiles(top)).length, 1, 'a job says it for the owner');
    const said = ownerFiles(top);
    put('01-01-PLAN.md', named);
    assert.deepEqual(ownerFilesChanged(said, ownerFiles(top)), [], 'a new plan may drop it');
    assert.ok(leftText(named, words).includes(LEFT));
    assert.equal(twice([{ file: 'a', id: 'F104', text: 'x' }, { file: 'b', id: 'F104', text: 'y' }]), 'F104');
  } finally {
    rmSync(top, { recursive: true, force: true });
  }
});

test('the yes to the screens is about the findings put off too, and what the plans change', () => {
  assert.deepEqual(recordOf('screens_agreed')?.over, ['UI-SPEC.md', 'DESIGN-REVIEW.md', 'plan-changes']);
});

test('only the planner changes a plan, and only a look at the design sets its stamp', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'kept-')), put = (f: string, t: string): void => writeFileSync(path.join(d, f), t);
  put('01-01-PLAN.md', 'plan\n');
  put('02-01-PLAN.md', 'another phase\n');
  put('01-DESIGN-REVIEW.md', 'inputs: a\nspec: a\ncomparison: looked\n\n## Findings\n\nx\n');
  const was = plansAndStamp(d, '01', 'ui-agree');
  assert.deepEqual(keptChanged(was, plansAndStamp(d, '01', 'ui-agree')), []);
  put('01-DESIGN-REVIEW.md', 'inputs: a\nspec: a\ncomparison: looked\n\n## Findings\n\nx\ny\n');
  put('02-01-PLAN.md', 'changed\n');
  assert.deepEqual(keptChanged(was, plansAndStamp(d, '01', 'ui-agree')), [], 'a finding more is no stamp, and the other phase is not looked at');
  put('01-DESIGN-REVIEW.md', 'inputs: a\nspec: b\ncomparison: looked\n');
  assert.match(keptChanged(was, plansAndStamp(d, '01', 'ui-agree')).join(), /stamp of 01-DESIGN-REVIEW\.md/);
  put('01-02-PLAN.md', 'new\n');
  rmSync(path.join(d, '01-01-PLAN.md'));
  assert.deepEqual(keptChanged(was, plansAndStamp(d, '01', 'ui-agree')).map((x) => x.split(':')[0]!.slice(0, 27)), ['it changed 01-01-PLAN.md', 'it changed 01-02-PLAN.md', 'it renewed the stamp of 01-']);
  for (const k of ['plan', 'replan', 'gaps']) assert.deepEqual(Object.keys(plansAndStamp(d, '01', k)), ['01-DESIGN-REVIEW.md'], k);
  for (const k of ['design-validate', 'ui-phase']) assert.deepEqual(Object.keys(plansAndStamp(d, '01', k)), ['01-02-PLAN.md'], k);
  rmSync(d, { recursive: true });
});

test('the old stamp of the design review comes back whole, and what else the job wrote there stays; not sure = nothing', () => {
  const was = '# Review\n\ninputs: a\nsource: layout ["x","1"]\nsource: sketch ["y","2"]\nspec: s1\n\nDescribe.\ncomparison: kept\n\nfindings: none\n\n## Findings\n';
  const now = '# Review\n\ninputs: b\nsource: layout ["x","9"]\nspec: s2\n\nDescribe.\ncomparison: looked by me\n\nfindings: listed\n\n## Findings\nF1 | low | source: the job\n';
  const back = '# Review\n\ninputs: a\nsource: layout ["x","1"]\nsource: sketch ["y","2"]\nspec: s1\n\nDescribe.\ncomparison: kept\n\nfindings: listed\n\n## Findings\nF1 | low | source: the job\n';
  assert.equal(stampBack(now, was), back);
  assert.equal(stampBack(back, was), back, 'twice is once');
  assert.equal(stampBack(now.replace(/\n/g, '\r\n'), was), back.replace(/\n/g, '\r\n'));
  assert.equal(stampBack(now, was.replace(/^spec: .*\n/m, '')), null, 'no old line');
  assert.equal(stampBack(now, was.replace('spec: s1', 'spec: s1\nspec: s3')), null, 'two of them: nobody can tell which');
  assert.equal(stampBack(now.replace(/^comparison: .*\n/m, ''), was), null, 'its place is gone');
  assert.equal(stampBack(`${now}spec: s2\n`, was), null, 'a line that would still say it');
  assert.equal(stampBack('', was), null);
});

test('the yes to the changed screens is one question: a yes to one change and a no to another would agree to both', () => {
  const ask = (text: string): Ask => ({ text, options: [{ label: 'Yes', effect: 'x', records: 'screens_agreed' }, { label: 'Leave it out', effect: 'y' }], recommended: 2 });
  assert.equal(recordsProblem([ask('one')], 'ui-agree'), '');
  assert.match(recordsProblem([ask('one'), ask('two')], 'ui-agree'), /one question/);
});

test('the noes to changed screens are only added to: in another order the planner would hear an older one', () => {
  const file = '.planning/phases/01-x/01-UI-NO.md', a = '## No 1\n\nby: the design review\n- F201: x\n\n', b = '## No 2\n\nby: the owner: no\n- F202: y\n\n';
  const d = mkdtempSync(path.join(tmpdir(), 'no-'));
  spawnSync('git', ['init', '-q', d]);
  mkdirSync(path.join(d, path.dirname(file)), { recursive: true });
  const at = (s: string): Record<string, string> => { writeFileSync(path.join(d, file), '# x\n\n' + s); return ownerFiles(d); };
  const was = at(a + b);
  assert.deepEqual(ownerFilesChanged(was, at(a + b + '## No 3\n\nby: the design review\n- F203: z\n')), []);
  assert.deepEqual(ownerFilesChanged(was, at(b + a)), [file]);
  rmSync(d, { recursive: true });
});

test('the owner test may add a gap plan for what it found, and touch no plan that was there', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'gap-')), put = (f: string, x: string): void => writeFileSync(path.join(d, f), x);
  const gap = '---\nphase: 01\nplan: 02\ngap_closure: true\n---\n# gap\n';
  for (const kind of ['verify-work', 'uat-refresh', 'code-review']) {
    for (const f of readdirSync(d)) rmSync(path.join(d, f));
    put('01-01-PLAN.md', 'plan\n');
    const was = plansAndStamp(d, '01', kind), now = (): string[] => keptChanged(was, plansAndStamp(d, '01', kind), kind);
    put('01-02-PLAN.md', gap);
    assert.equal(now().length, kind === 'verify-work' ? 0 : 1, kind);
    put('01-03-PLAN.md', '# no gap plan\n');
    assert.equal(now().length, kind === 'verify-work' ? 1 : 2, 'only a plan that says it closes a gap');
    // as gsd-core's own template writes it, and as gsd-core reads it
    for (const [mark, is] of [['true     # Flag for tracking', true], ['"true" # yes', true], ['true#x', false], ['false # not true', false]] as const) {
      put('01-02-PLAN.md', gap.replace('gap_closure: true', `gap_closure: ${mark}`));
      assert.equal(now().join().includes('01-02-PLAN'), kind !== 'verify-work' || !is, `${kind}: ${mark}`);
    }
    put('01-02-PLAN.md', gap);
    put('01-03-PLAN.md', gap.replace('true', 'false') + 'gap_closure: true\n');
    assert.equal(now().length, kind === 'verify-work' ? 1 : 2, 'said at its top, not in its text');
    rmSync(path.join(d, '01-03-PLAN.md'));
    put('01-01-PLAN.md', gap);
    assert.match(now().join(), /01-01-PLAN/, 'the plan that was there');
    rmSync(path.join(d, '01-01-PLAN.md'));
    assert.match(now().join(), /01-01-PLAN/, 'nor taken away');
  }
  rmSync(d, { recursive: true });
});

test('the screens line of the sheet: only the one fixed form counts, and never the owner\'s own words', () => {
  assert.deepEqual(sheetScreens('# Sheet\nScreens: yes — the brief: "a page"\n\n## Your answers\n\nScreens: no — just kidding\n'), { has: 'yes', from: 'the brief: "a page"' });
  assert.equal(sheetScreens('Screens: no — the brief: "a report by mail"\n')?.has, 'no');
  for (const t of ['', 'screens: yes\n', 'Screens: maybe — x\n', 'Screens: yes\n', 'Screens: yes — a\nScreens: yes — a\n', 'Screens: yes — a\n  screens: no\n', '## Your answers\nScreens: yes — a\n']) assert.equal(sheetScreens(t), null, t);
});

// ── brave or careful (docs/plan-fewer-questions.md §4) ──────────────────────
const FIVE = ['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'];
const sheetWith = (lines: string[], answers = '1a'): string => `# What you agree to\n\n${lines.join('\n')}\n\n## Your answers\n\n${answers}\n`;
const NO = FIVE.map((k) => `${k}: no — the brief names nothing of it`);

test('the level: all five lines "no" with a reason are brave, and nothing else is', () => {
  assert.deepEqual(levelOf(sheetWith(NO)), { level: 'brave', why: 'all five lines of the sheet say no', known: [] });
  for (const [i, name] of FIVE.entries()) {
    const change = (line: string | null): ReturnType<typeof levelOf> => levelOf(sheetWith(NO.flatMap((l, j) => (j !== i ? [l] : line === null ? [] : [line]))));
    const yes = change(`${name}: yes — "a card is charged"`);
    assert.equal(yes.level, 'careful', name);
    assert.deepEqual(yes.known, [name]);
    assert.match(yes.why, new RegExp(`${name}: yes — "a card is charged"`, 'i'));
    assert.match(change(null).why, new RegExp(`no line for ${name}`, 'i'), 'missing');
    assert.match(levelOf(sheetWith([...NO, NO[i] as string])).why, new RegExp(`2 lines for ${name}`, 'i'), 'double');
    for (const bad of [`${name}: no`, `${name}: no —  `, `${name}: maybe — who knows`, `${name}: yes`, `${name} - no - x`, `- ${name}: no — x`]) assert.equal(change(bad).level, 'careful', bad);
  }
  // a second word about a class, however it is written, is a second line
  for (const other of ['1. Payments: yes — a card is charged', '**Payments**: yes', '**Payments:** yes — a card', '| Payments: yes | a card |', '| Payments | yes |', 'The same goes for Private data: no, we keep none.', '2) `Messages to real people`: Yes']) {
    assert.equal(levelOf(sheetWith([...NO, other])).level, 'careful', other);
    assert.equal(levelOf(sheetWith([other, ...NO])).level, 'careful', other);
  }
  assert.equal(levelOf(sheetWith([...NO, 'The brief names nothing about Payments.'])).level, 'brave', 'no verdict, no line');
  for (const other of ['1. Payments — yes — a card is charged', '1. Payments yes — a card is charged', 'Payments - no, never']) assert.equal(levelOf(sheetWith([...NO, other])).level, 'careful', other);
  assert.equal(levelOf(sheetWith([...NO, 'The Payments page: Payments have no page yet.'])).level, 'brave', 'words between: prose');
  assert.equal(levelOf(sheetWith([], '1a')).level, 'careful', 'no lines at all');
  for (const bad of ['but it charges cards', 'yes it does', 'not sure', 'Unsure', 'maybe later', '"maybe"']) assert.match(levelOf(sheetWith([`Payments: no — ${bad}`, ...NO.slice(1)])).why, /Payments is not a clear no/, bad);
  for (const ok of ['button texts only', 'nothing is paid, yes', 'the maybe-list has no price']) assert.equal(levelOf(sheetWith([`Payments: no — ${ok}`, ...NO.slice(1)])).level, 'brave', ok);
  assert.equal(levelOf(`# x\n\n## Your answers\n\n${NO.join('\n')}\n`).level, 'careful', 'below the answers it is not the sheet of the job');
  const said = levelOf(sheetWith(NO, '1a — and this one is important to me'));
  assert.equal(said.level, 'careful');
  assert.match(said.why, /your answers/);
  assert.equal(levelOf(sheetWith(NO).replace(/\n/g, '\r\n')).level, 'brave');
});

test('the level of an approval file: no line, or one that is not clear, is careful', () => {
  assert.equal(approvalLevel('spec: x\nlevel: brave — all five lines of the sheet say no\n').level, 'brave');
  assert.deepEqual(approvalLevel('spec: x\nlevel: careful — you chose it\nknown: Payments, Private data\n'), { level: 'careful', why: 'you chose it', known: ['Payments', 'Private data'] });
  for (const t of ['spec: x\n', '', 'level: bold — x\n', 'level: brave — x\nlevel: careful — y\n']) assert.equal(approvalLevel(t).level, 'careful', t);
});

test('up later: a short list of paths makes a phase careful, each with a near miss', () => {
  const hit = (f: string): string => dangerIn([f], [])?.cls ?? '';
  for (const [cls, yes, no] of [
    ['Deleting or moving stored data', ['db/migrations/001.js', 'migrate/a.ts', 'prisma/schema.prisma', 'drizzle/0.ts', 'alembic/v.py', 'a/b.sql', 'db/schema.rb', 'src/schema.ts', 'server/db.ts', 'src/database.ts', 'lib/userDb.js', 'server/schema.js', 'server/migration.ts', 'server/store.ts', 'server/bills/store.js'], ['src/migrations.md', 'docs/emigrate/a.ts', 'src/schemas-view.ts', 'sql/readme.md', 'src/dbl.ts', 'src/feedback.ts', 'tests/server/db.test.ts', 'src/formSchema.ts', 'src/store.ts', 'src/ui/store.ts', 'docs/schema.md']],
    ['Payments', ['src/payment.ts', 'api/payments/x.ts', 'billing/a.py', 'src/checkout.tsx', 'lib/stripe-hook.js', 'src/PaymentForm.tsx', 'app/paypal.ts'], ['src/payload.ts', 'src/prepayment.ts', 'src/strip.ts']],
    ['Sign-in or rights', ['src/auth.ts', 'server/auth/x.js', 'login.html', 'src/signIn.tsx', 'sign-in.ts', 'app/sessions.py', 'password-reset.ts', 'src/permissions.ts', 'rbac.go', 'src/LoginForm.tsx'], ['src/author.ts', 'design/signal.ts', 'src/logger.ts']],
  ] as const) {
    for (const f of yes) assert.equal(hit(f), cls, f);
    for (const f of no) assert.equal(hit(f), '', f);
  }
  assert.equal(dangerIn(['.planning/phases/01-auth/01-01-PLAN.md'], []), null, 'the planning files are no code');
  assert.equal(dangerIn(['src/auth.ts'], ['Sign-in or rights']), null, 'known at the yes');
  assert.deepEqual(dangerIn(['src/auth.ts', 'src/payment.ts'], ['Sign-in or rights']), { cls: 'Payments', file: 'src/payment.ts' });
  assert.deepEqual(plannedFiles('---\nphase: 01\nfiles_modified: [src/a.ts, "src/b.ts"]\nfiles_deleted:\n  - db/old.sql\nwave: 1\n---\nfiles_modified: [no.ts]\n'), ['src/a.ts', 'src/b.ts', 'db/old.sql']);
});

const V = { finding: 'F1', verdict: 'real', reason: 'no test for zero', adds: false, changes: false, sure: true };
test('why a phase became careful: what the path says, and no more', () => {
  const why = (file: string): string => dangerWords(dangerIn([file], []) as { cls: 'Payments'; file: string });
  for (const f of ['db/migrations/001.js', 'a/b.sql', 'alembic/v.py']) assert.equal(why(f), 'a step that changes the database, and your yes to the requirements named none', f);
  for (const f of ['src/schema.ts', 'server/store.ts', 'src/database.ts', 'prisma/schema.prisma']) assert.equal(why(f), 'how data is stored, and your yes to the requirements did not name it', f);
  assert.equal(why('src/payment.ts'), 'payments, and your yes to the requirements did not name it');
});
test('routine findings: each condition of the rule flipped alone', () => {
  assert.equal(findingRoute(V, false), 'mend');
  assert.equal(findingRoute(V, true), 'mend', 'a serious one that adds nothing is mended');
  assert.equal(findingRoute({ ...V, verdict: 'partly' }, true), 'mend');
  assert.equal(findingRoute({ ...V, verdict: 'wrong' }, false), 'skip');
  assert.equal(findingRoute({ ...V, sure: false }, false), 'ask');
  assert.equal(findingRoute({ ...V, verdict: 'wrong', sure: false }, false), 'ask');
  assert.equal(findingRoute({ ...V, changes: true }, false), 'ask');
  assert.equal(findingRoute({ ...V, verdict: 'wrong', changes: true }, false), 'ask');
  assert.equal(findingRoute({ ...V, adds: true }, false), 'ask', 'real, and it adds scope');
  assert.equal(findingRoute({ ...V, verdict: 'partly', adds: true }, false), 'later');
  assert.equal(findingRoute({ ...V, verdict: 'partly', adds: true }, true), 'ask', 'a serious one is not put to the end');
  for (const k of Object.keys(V).filter((x) => x !== 'finding')) assert.equal(findingRoute({ ...V, [k]: undefined }, false), 'ask', `no ${k}`);
  for (const bad of [undefined, null, 'real', { ...V, verdict: 'maybe' }, { ...V, sure: 'true' }, { ...V, adds: 'no' }, { ...V, changes: 0 }, { ...V, reason: '  ' }]) assert.equal(findingRoute(bad, false), 'ask', JSON.stringify(bad));
  for (const s of ['BLOCKER', 'CRITICAL', 'HIGH', 'high', '', 'odd']) assert.equal(serious(s), true, s);
  for (const s of ['MEDIUM', 'LOW', 'low']) assert.equal(serious(s), false, s);
});

const FQ = (id: string, rec = 1): Ask => ({ text: `about ${id}`, findings: [id], recommended: rec, options: [{ label: 'Mend it', effect: 'a test' }, { label: 'Leave it', effect: 'it stays', leaves_out: [id] }] });

test('a part of a review that says more than its findings: settled only with its own words read back, and nothing else in them', () => {
  const round = `## Codex Review (group 1)\n\n## 01-01\n\nThe plan names the right files and its order holds up well.\n\n- **HIGH**: no test for zero, src/a.ts:3. Add one.\n\n### Risk\n\nRisk is low once the test for zero is there.\n`;
  const [part] = darkRests(round), rest = part?.rest ?? [];
  assert.deepEqual([part?.id, rest.length], ['F2', 2]);
  assert.ok(!rest.join().includes('no test for zero, src'), 'its findings have numbers of their own');
  const words = ['its order holds up well', 'Risk is low once the test for zero is there.'];
  const P2 = { finding: 'F2', verdict: 'wrong', reason: 'a summary of its one finding', adds: false, changes: false, sure: true, owner: 'none', corrects: false, same: '', rest: { read: words, other: 'no', cut: false } };
  const settled = (v: object | null, parts: Record<string, string[]> = { F2: rest }, q = FQ('F2', 2)): string => sortFindings([q], v === null ? [] : [v], { F2: PART }, parts).decided.map((d) => `${d.route}: ${didWords(d)}`).join();
  assert.equal(settled(P2), 'rest: a job saw no concern in it beside its numbered findings: a summary of its one finding');
  assert.match(didWords({ id: 'F2', route: 'rest', reason: 'a summary', question: FQ('F2', 2), planner: 'the plan covers it' }), /a summary; the planner read it too: the plan covers it$/);
  // each of these alone is enough to ask
  for (const [why, v] of Object.entries({
    'no verdict': null, 'no word about the rest': { ...P2, rest: undefined }, 'another concern': { ...P2, rest: { ...P2.rest, other: 'yes' } }, 'not sure of the rest': { ...P2, rest: { ...P2.rest, other: 'not sure' } },
    'no words': { ...P2, rest: { ...P2.rest, read: [] } }, 'words of one section only': { ...P2, rest: { ...P2.rest, read: words.slice(0, 1) } }, 'words that do not stand there': { ...P2, rest: { ...P2.rest, read: [words[0], 'Risk is low and all is well here.'] } },
    'a word that is no reading': { ...P2, rest: { ...P2.rest, read: [words[0], 'Risk'] } }, 'the reviewer was cut short': { ...P2, rest: { ...P2.rest, cut: true } }, 'cut is not said': { ...P2, rest: { read: words, other: 'no' } },
    'not sure': { ...P2, sure: false }, 'it changes something': { ...P2, changes: true }, 'it adds something': { ...P2, adds: true }, 'no reason': { ...P2, reason: ' ' }, 'nobody says whose it is': { ...P2, owner: undefined },
    ...Object.fromEntries(['product', 'money', 'privacy', 'law', 'data', 'rights', 'security'].map((o) => [`it is of ${o}`, { ...P2, owner: o }])), 'its reason is about security': { ...P2, reason: 'only a word on the password' },
  })) assert.equal(settled(v), '', why);
  assert.equal(settled(P2, {}), '', 'code could not read the part');
  assert.equal(settled(P2, { F2: rest }, FQ('F2', 1)), '', 'the job recommends to mend it');
  for (const x of ['I could not open src/b.ts.', 'The output was truncated here.', 'Plan 01-02 was not reviewed.', 'I was unable to run the tests.']) assert.equal(settled({ ...P2, rest: { ...P2.rest, read: [...words, x] } }, { F2: [...rest, x] }), '', x);
});
test('a part of a review that says more than its findings: code looks at its words itself, and at its headings', () => {
  const settled = (body: string): number => {
    const [part] = darkRests(`## Codex Review (group 1)\n\n## 01-01\n\n- **HIGH**: no test for zero, src/a.ts:3.\n\n${body}\n`), rest = part?.rest ?? [];
    assert.ok(rest.length > 0, body);
    return sortFindings([FQ('F2', 2)], [{ finding: 'F2', verdict: 'wrong', reason: 'a summary', adds: false, changes: false, sure: true, owner: 'none', rest: { read: rest.map((x) => x.replace(/^#{1,6} .*\n+(?=\S)/, '').slice(0, 60)), other: 'no', cut: false } }], { F2: PART }, { F2: rest }).decided.length;
  };
  const calm = 'The order of the tasks holds up well here.';
  for (const body of [calm, `### Strengths\n\n${calm}`, `### The order of the tasks and their tests\n\n${calm}`, `### The order of the tasks and their tests holds\n\n## 01-02\n\n${calm}`]) assert.equal(settled(body), 1, body);
  for (const body of [
    'Any signed-in user can read the passwords and card data of others, and the refund is charged twice.', '| 1 | CRITICAL | customer emails are deleted for good |', '**HIGH** – the export leaks what others wrote.', 'One blocker is left here. BLOCKER: the copy runs last.',
    '### CRITICAL data loss', '# CRITICAL: the customer rows are dropped', 'I have not opened 01-02-PLAN.md.', 'I failed to open 01-02-PLAN.md.', 'I skipped 01-02-PLAN.md.', 'Not reviewed: the payment rules.', '01-02-PLAN.md: permission denied.', 'I cannot read it.',
    'I only read the first half of it; the remainder comes later.', 'The rest of the plan is unreviewed for now.', `### 01-02-PLAN.md could not be opened, its payment rules were not reviewed\n\n${calm}`, `### The tokens of others can be read\n\n${calm}`,
  ]) assert.equal(settled(body), 0, body);
  // a heading with nothing under it is read back like any other words
  const [part] = darkRests('## Codex Review (group 1)\n\n# The plan review of this group of the phase\n\n- **HIGH**: no test for zero, src/a.ts:3.\n\n### The copy of the table runs after the drop\n\n## 01-02\n\nAll is well in this one, as far as it goes.\n');
  assert.deepEqual(darkRests('## Codex Review (group 1)\n\n## 01-01\n\nRead in full: 01-01-PLAN.md\n\n- **HIGH**: no test for zero, src/a.ts:3.\n\n### Rows lost\n\n### Strengths\n')[0]?.rest, ['### Rows lost'], 'a short one too, and no heading of the closed list');
  assert.deepEqual(part?.rest, ['### The copy of the table runs after the drop', 'All is well in this one, as far as it goes.']);
});
test('a part of a review: a severity is a rating only in three forms, and only when a finding of that plan bears it out', () => {
  const calm = 'The order of the tasks holds up well here.';
  const settled = (body: string, plans = ['01-01', '01-02']): number => {
    const text = `## Codex Review (group 1)\n\n${body}\n`, [part] = darkRests(text), rest = part?.rest ?? [];
    assert.ok(rest.length > 0, body);
    const id = part!.id;
    return sortFindings([FQ(id, 2)], [{ finding: id, verdict: 'wrong', reason: 'a summary', adds: false, changes: false, sure: true, owner: 'none', rest: { read: rest.map((x) => x.replace(/^#{1,6} .*\n+(?=\S)/, '').slice(0, 60)), other: 'no', cut: false } }], { [id]: PART }, { [id]: rest }).decided.length;
  };
  const at = (plan: string, sev: string, more: string): string => `## ${plan}\n\n- **${sev}**: no test for zero, src/a.ts:3.\n\n${more}`;
  // the three forms
  for (const body of [
    at('01-01', 'HIGH', `**Risk assessment — HIGH.**\n${calm}`), at('01-01', 'HIGH', `Overall risk: HIGH\n\n${calm}`), at('01-01', 'HIGH', `**Risk — MEDIUM**\n\n${calm}`), at('01-01', 'HIGH', `### Risk Assessment\n\n**HIGH.**\n${calm}`), at('01-01', 'MEDIUM', `**Risk**\n\nMEDIUM\n\n${calm}`),
    at('01-01', 'HIGH', `**Suggestions**\n\n${calm}\n\n**Risk: HIGH**`), `${at('01-01', 'HIGH', calm)}\n\n### LOW: a name is long\n\nIn src/a.ts:4.\n\n### Risk\n\nHIGH`,
    `${at('01-01', 'HIGH', calm)}\n\n## 01-02\n\n- **MEDIUM**: one is lost\n\n## Overall assessment\n\n| Plan | Risk | Principal correction |\n|---|---|---|\n| 01-01 | HIGH | the test for zero comes first |\n| 01-02-PLAN.md | MEDIUM | keep one |\n\n**Overall risk — HIGH.**\n\n${calm}`,
  ]) assert.equal(settled(body), 1, body);
  for (const body of [
    // no finding bears it out: of that plan, of that severity, in the table, for the whole round
    at('01-01', 'MEDIUM', `**Risk assessment — HIGH.**\n\n${calm}`), `${at('01-01', 'HIGH', calm)}\n\n${at('01-02', 'LOW', `**Risk assessment — HIGH.**\n\n${calm}`)}`, `${at('01-01', 'LOW', calm)}\n\n## Overall assessment\n\nOverall risk: HIGH\n\n${calm}`,
    `${at('01-01', 'HIGH', calm)}\n\n## Overall assessment\n\n| Plan | Risk | Why |\n|---|---|---|\n| 01-02 | HIGH | the copy runs last |`,
    // more than the rating on its line
    at('01-01', 'HIGH', `**Risk assessment — HIGH.** ${calm}`), at('01-01', 'HIGH', `**Risk:** HIGH: the customer rows are dropped with no copy.`), at('01-01', 'HIGH', `### Risk\n\nHIGH — the customer rows are dropped with no copy.`),
    // the plan is not the one above, or nobody can say which it is
    `${at('01-01', 'HIGH', calm)}\n\n### Plan 2\n\nRisk: HIGH`, `${at('01-01', 'HIGH', calm)}\n\n**The second plan**\n\nRisk: HIGH`, `${at('01-01', 'HIGH', calm)}\n\n### 01-02\n\n**Risk:** HIGH`, `**01-01**\n\n- **HIGH**: no test for zero, src/a.ts:3.\n\n${calm}\n\n**01-02**\n\nRisk: HIGH.`,
    `${at('01-01', 'HIGH', calm)}\n\n## 01-01 and 01-02\n\nRisk: HIGH`, `${at('01-01', 'HIGH', calm)}\n\n### 01-01 01-02\n\nRisk: HIGH`, at('01-01', 'HIGH', `| Plan | Risk | Why |\n|---|---|---|\n| second | HIGH | 01-01 makes it drop rows |`), at('01-01', 'HIGH', `| Risk | Why |\n|---|---|\n| HIGH | 01-01 |`),
    // no rating at all
    at('01-01', 'CRITICAL', '| 1 | CRITICAL | customer emails are deleted for good |'), at('01-01', 'CRITICAL', '| What | Severity |\n|---|---|\n| 01-01 | CRITICAL |'), at('01-01', 'HIGH', '**HIGH** – the export leaks what others wrote.'), at('01-01', 'HIGH', 'One more. BLOCKER: the copy runs last.'),
    at('01-01', 'HIGH', `### Risk Assessment\n\n${calm}\n\n**HIGH.** The copy runs last.`), at('01-01', 'HIGH', `The risk is HIGH that the copy runs last.`), at('01-01', 'HIGH', `**Risk assessment — HIGH.** And HIGH is the cost of the copy.`),
    at('01-01', 'HIGH', '| Plan | Risk | Why |\n|---|---|---|\n| 01-01 | HIGH | CRITICAL: customer emails are deleted |'), at('01-01', 'HIGH', '| Plan | Risk | Why |\n|---|---|---|\n| the emails | HIGH | they are deleted |'),
  ]) assert.equal(settled(body), 0, body);
});
test('a part of a review: four forms of known words pass beside numbered findings, whole and exactly so, and never beside "nothing found"', () => {
  const calm = 'The order of the tasks holds up well here.', two = '- **HIGH**: no test for zero, src/a.ts:3.\n- **HIGH**: no test for ten, src/a.ts:4.\n- **MEDIUM**: one is lost, src/a.ts:5.\n';
  const settled = (body: string, found = two): number => {
    const [part] = darkRests(`## Codex Review (seams)\n\n${found}\n${body}\n`), rest = part?.rest ?? [], id = part!.id;
    assert.ok(rest.length > 0, body);
    return sortFindings([FQ(id, 2)], [{ finding: id, verdict: 'wrong', reason: 'a summary', adds: false, changes: false, sure: true, owner: 'none', rest: { read: rest.map((x) => x.replace(/^#{1,6} .*\n+(?=\S)/, '').slice(0, 60)), other: 'no', cut: false } }], { [id]: PART }, { [id]: rest }).decided.length;
  };
  const next = '**Next — Owner to review the findings and authorize the corrections.**', tests = 'The existing tests demonstrate several cases, but they do not verify the shared contract across all groups.', count = 'The phase has **two HIGH and one MEDIUM** cross-group concerns.';
  for (const x of [
    next, 'Next - the owner to review the findings and authorize the corrections', tests, `${calm} ${tests} ${calm}`, 'The existing tests do not check that.', 'I read both plans to the end. The existing tests do not verify the contract.', '- I read both plans to the end\n- The existing tests do not verify the contract', 'The existing tests show some cases,\nbut they do not verify the contract.',
    `## Cross-group verification\n\nRisk: HIGH\n\n${calm}`, `## Verification\n\n${calm}\n\nRisk: MEDIUM`, count, `${calm} The phase has 2 HIGH, 1 MEDIUM findings. ${calm}`, 'The phase has one MEDIUM cross-plan concern.',
  ]) assert.equal(settled(x), 1, x);
  for (const x of [
    'The route does not authorize the corrections a clerk makes.', '**Next — Owner to review the findings and authorize the corrections of all members.**', '**Next — Owner to review the findings and authorize the corrections; any member can authorize a refund.**', `${calm} Next — Owner to review the findings and authorize the corrections.`, `${next} Any member can authorize a refund.`,
    'The existing tests demonstrate several cases, but I did not verify the shared contract.', 'The existing tests do not verify the contract, and the second plan was not read.', 'The tests do not run here.', 'The tests of plan 2 were not checked.', 'We saw that the tests do not verify the contract.', 'I think the tests do not verify the contract.', 'The tests are there, and the plans do not check the refund.', 'The tests are there; the plan is long, but they do not check it.', 'The tests do not verify what this review says.', 'The tests are there. They do not check the second plan.',
    'The tests do not verify the export, which loses rows.', 'The tests do not verify who may delete a trip.', 'The unit tests do not check that the migration runs; nobody ran it.', 'My tests do not verify the plans.', 'Our tests do not check that.', 'The tests do not verify the refund.', 'The existing tests demonstrate that a row is lost, but they do not verify the contract.', 'The existing tests do not verify the contract of the refund.', 'So the existing tests do not verify the contract.', 'The existing tests do not verify the contract: a row is lost.',
    'The tests do not verify it; they do not check the other one.', `## Cross-group refund paid twice\n\nRisk: HIGH\n\n${calm}`, `## Cross-group verification of the refund\n\nRisk: HIGH\n\n${calm}`, '## Cross-group verification\n\nRisk: HIGH, the refund is paid twice',
    'The phase has three HIGH concerns.', 'The phase has two HIGH, two MEDIUM concerns.', 'The phase has one HIGH concern.', 'The phase has two further HIGH concerns.', 'The phase has two HIGH and one MEDIUM concerns; one HIGH is not listed.', 'The phase has two HIGH and one MEDIUM concerns in the refund.', 'The phase has two HIGH and one CRITICAL concerns.', `${count} One more is HIGH.`, 'The second group has two HIGH concerns.', 'Not so: The phase has two HIGH concerns.',
  ]) assert.equal(settled(x), 0, x);
  assert.equal(settled(`## Cross-group verification\n\nRisk: HIGH\n\n${calm}`, '- **MEDIUM**: one is lost, src/a.ts:5.\n'), 0, 'no finding bears it out');
  // what the job and the planner read is not cut
  assert.deepEqual(darkRests(`## Codex Review (seams)\n\n${two}\n${next}\n\n${tests}\n`)[0]?.rest, [`${next}\n\n${tests}`]);
  assert.deepEqual(darkRests(`## Codex Review (seams)\n\n${two}\n${calm}\n\n## Cross-group verification\n`)[0]?.rest, [calm], 'a heading alone is no word to read back');
  // beside "nothing found" each of them is a part to answer, as before
  for (const x of [next, tests, '## Cross-group verification\n\nRisk: HIGH', 'The phase has one HIGH concern.', '## Cross-group verification']) assert.equal(readRounds(`## Codex Review (seams)\n\nNo findings.\n\n${x}\n`)[0]?.dark.length, 1, x);
});
test('a part of a review: "inject" beside clock, seed or fixture is no word of security, and only there', () => {
  const settled = (line: string): number => { const [part] = darkRests(`## Codex Review (group 1)\n\n- **HIGH**: no test for zero, src/a.ts:3.\n\n${line}\n`); return sortFindings([FQ('F2', 2)], [{ finding: 'F2', verdict: 'wrong', reason: 'a summary', adds: false, changes: false, sure: true, owner: 'none', rest: { read: [line.slice(0, 50)], other: 'no', cut: false } }], { F2: PART }, { F2: part!.rest }).decided.length; };
  for (const l of ['Pass the injected clock into the transaction first.', 'The planned upstream clock injection is there already.', 'The injected seed is there before each test starts.', 'The fixtures are fine, and the injected fixture is used.']) assert.equal(settled(l), 1, l);
  for (const l of ['SQL injection through the seed file is possible here.', 'A time-based injection is possible in the search field.', 'Inject the seed before each test of the page starts.', 'The injected clock also reads the password of the user.', 'The clock is fine, but the name is injected into the page.', 'The injected script runs beside the clock of the page.', 'An injection clock attack and one more injection here.']) assert.equal(settled(l), 0, l);
});
test('routine findings: what is left to ask, and what the foreman decides, with the question as it would have been asked', () => {
  const extra: Ask = { text: 'and one more thing?', options: [], recommended: 1 };
  const vs = [V, { ...V, finding: 'F2', verdict: 'wrong', reason: 'the server does it' }, { ...V, finding: 'F3', verdict: 'partly', adds: true }];
  const sort = sortFindings([FQ('F1'), FQ('F2', 2), FQ('F3', 2), FQ('F4'), extra], vs, { F1: 'HIGH', F2: 'LOW', F3: 'LOW' });
  assert.deepEqual(sort.ask.map((q) => q.text), ['about F4', 'and one more thing?'], 'a question about no finding is asked');
  assert.equal(sortFindings([FQ('F1'), extra], vs, { F1: 'HIGH' }).decided.length, 0, 'the answer to it would reach no planner');
  assert.equal(sortFindings([FQ('F1')], [{ ...V, reason: 'the Owner: said so' }], { F1: 'LOW' }).decided[0]?.reason, 'the Owner - said so', 'a job cannot make the owner say it');
  assert.deepEqual(sort.decided.map((d) => [d.id, d.route, d.reason, d.question.text]), [['F1', 'mend', 'no test for zero', 'about F1'], ['F2', 'skip', 'the server does it', 'about F2'], ['F3', 'later', 'no test for zero', 'about F3']]);
  const one = (q: Ask, v: unknown[], sev = 'LOW'): number => sortFindings([q], v, { F1: sev, F2: sev }).decided.length;
  assert.equal(one(FQ('F1'), [V]), 1);
  assert.equal(one(FQ('F1'), []), 0, 'no verdict');
  for (const v of [V, { ...V, verdict: 'wrong' }]) assert.equal(one({ ...FQ('F1'), recommended: v.verdict === 'wrong' ? 2 : 1 }, [v], UNREAD), 0, 'a review nobody could read is always asked');
  assert.equal(one(FQ('F1'), [V, V]), 0, 'two verdicts');
  assert.equal(one(FQ('F1', 2), [V]), 0, 'mend, but the job recommends to leave it');
  assert.equal(one({ ...FQ('F1'), options: [{ label: 'Mend it', effect: 'x' }, { label: 'No', effect: 'y' }] }, [{ ...V, verdict: 'wrong' }]), 0, 'nothing says how it is left out');
  assert.equal(one({ ...FQ('F1'), options: [{ label: 'Yes', effect: 'x', records: 'screens_agreed' }] }, [V]), 0, 'a yes is never the foreman’s');
  assert.equal(one({ ...FQ('F1'), findings: ['F1', 'F2'] }, [V]), 0, 'one of two is open: the whole question is asked');
  assert.equal(one(FQ('F1'), [{ ...V, verdict: 'partly', adds: true }], ''), 0, 'no severity counts as serious');
});

test('the way back: an answer agrees with what was done, or goes to a mend', () => {
  const mended = { id: 'F1', route: 'mend' as const, question: FQ('F1') }, left = { id: 'F1', route: 'skip' as const, question: FQ('F1', 2) };
  assert.equal(keptAsIs(mended, 1), true);
  assert.equal(keptAsIs(mended, 2), false);
  assert.equal(keptAsIs(mended, 0), false, 'own words are never a yes');
  assert.equal(keptAsIs(left, 2), true);
  assert.equal(keptAsIs(left, 1), false);
  const two = { ...mended, question: { ...FQ('F1'), options: [{ label: 'A', effect: '' }, { label: 'B', effect: '' }] } };
  assert.equal(keptAsIs(two, 2), false, 'the other way to mend it is not what was done');
});

const YESQ: Ask = { text: 'Do you agree that Save waits?', recommended: 1, options: [{ label: 'Yes', effect: 'agreed', records: 'screens_agreed' }, { label: 'No', effect: 'say what' }] };
test('one stop at the end: joined only when those two yeses are all that is open', () => {
  const f = { built: true, asks: [YESQ], open: 0, gate: 'ui-approve', review: '', fresh: 0 };
  assert.equal(joinsScreens(f), true);
  assert.equal(joinsScreens({ ...f, built: false }), false);
  assert.equal(joinsScreens({ ...f, open: 1 }), false);
  assert.equal(joinsScreens({ ...f, gate: 'ui-look' }), false);
  assert.equal(joinsScreens({ ...f, review: 'the review is old' }), false);
  assert.equal(joinsScreens({ ...f, fresh: 1 }), false, 'only what is new on the sheet is asked');
  assert.equal(joinsScreens({ ...f, asks: [YESQ, FQ('F1')] }), false, 'the job asks more than that');
  const yes = (label: string, more: object = {}): Ask => ({ ...YESQ, ...more, options: [{ label, effect: 'x', records: 'screens_agreed' }, { label: 'No', effect: 'y' }] });
  for (const ok of ['Yes', 'yes.', 'Agreed', 'Yes, agreed', 'Yes, keep it: the list updates to match the file', 'Yes, I agree to the screen and the new file name', 'I agree to these screens']) assert.equal(joinsScreens({ ...f, asks: [yes(ok)] }), true, ok);
  for (const no of ['Yes, but leave the colour out', 'Yes, all except the colour', 'Yes to 1 to 3 only', 'Yes, without the colour', 'Yes, leave out 4 and 5', 'Agree to some', 'Leave it out', 'Yesterday\'s screens']) assert.equal(joinsScreens({ ...f, asks: [yes(no)] }), false, no);
  assert.equal(joinsScreens({ ...f, asks: [yes('Yes', { recommended: 2 })] }), false, 'the job advises against it');
  assert.equal(joinsScreens({ ...f, asks: [yes('Yes', { recommended: 0 })] }), true, 'most jobs advise nothing here');
  assert.equal(joinsScreens({ ...f, asks: [{ ...YESQ, options: [...YESQ.options, { label: 'Yes', effect: 'also', records: 'screens_agreed' }] }] }), false, 'two yes choices');
  assert.equal(joinsScreens({ ...f, asks: [{ ...YESQ, options: [{ label: 'No', effect: 'y' }] }] }), false);
});

test('checks by hand: what was listed for a person is compared with what the walk left of it', () => {
  const verified = '---\nstatus: human_needed\nhuman_verification:\n  - test: "A screen reader reads the name (does not hold)"\n    expected: "It is read once"\n    why_human: "speech"\n  - test: \'A look in Safari\'\n    expected: Nothing is cut off\nscore: 1/1\n---\n';
  const uat = (...rows: [string, string][]): string => `## Tests\n\n${rows.map(([t, r], i) => `### ${i + 1}. ${t}\nexpected: do ${t}\nresult: ${r}\n`).join('\n')}`;
  const later = `${uat(['On a phone', 'skipped'])}deferred_until: external\n`;
  const of = (now: string): string[] => handChecksChanged([verified], [later], now);
  assert.deepEqual(of(uat(['A screen reader reads the name (does not hold)', 'skipped'], ['a look in  safari', '[pending]'], ['On a phone', 'blocked'])), []);
  const got = of(uat(['A screen reader reads the name (does not hold)', 'pass'], ['On a phone', 'issue']));
  assert.equal(got.length, 2);
  assert.match(got[0]!, /^A screen reader reads the name.*now says passed.*It is read once/);
  assert.match(got[1]!, /^A look in Safari.*is gone.*Nothing is cut off/);
  assert.match(of(uat())[2]!, /^On a phone.*is gone.*do On a phone/);
  assert.deepEqual(handChecksChanged(['---\nstatus: passed\n---\n'], [uat(['Pay', '[pending]'])], uat(['Pay', 'pass'])), [], 'an ordinary check that passed later is none');
});

test('the printed findings: an id read twice keeps its first name, and its severity is not trusted', () => {
  assert.deepEqual(listedFindings('F1 (HIGH): import lacks validation\nF2: a passage that says\nF1 (LOW): simplify the caption\nF3 (LOW): a name'), { names: { F1: 'import lacks validation', F2: 'a passage that says', F3: 'a name' }, severity: { F1: '', F2: '', F3: 'LOW' } });
});

// ── "mend it before group <N>" (docs/design-review.md): offered by code, written by code ─
test('before a group: code offers it only when the page of the finding is first built by a later group, and writes what the reader takes', () => {
  const pd = mkdtempSync(path.join(tmpdir(), 'before-')), put = (n: string, t: string): void => writeFileSync(path.join(pd, `05-${n}.md`), t);
  const group = (nr: number, pages: string[]): Group => ({ nr, title: `part ${nr}`, delivers: 'a page', uses: [], creates: [], pages, ids: [`R${nr}`], plans: [`05-0${nr}-PLAN.md`] });
  const groups = (...g: Group[]): void => put('GROUPS', renderGroups('05', 'Shop', g));
  const row = (id: string, page: string, state = 'open | -', impact = 'lost draft'): string => `${id} | medium | ${page} | edit | shot 2 | ${impact} | warn | ${state}`;
  const found = (...rows: string[]): void => put('DESIGN-REVIEW', `# Review\n\n## Findings\n\n${rows.join('\n')}\n`);
  try {
    for (const i of [1, 2, 3]) put(`0${i}-PLAN`, `---\nphase: 5\nplan: "0${i}"\nwave: ${i}\n---\n`);
    groups(group(1, ['/']), group(2, ['/cart']), group(3, ['/rooms', '/cart']));
    found(row('F1', '/rooms'), row('F2', '/'), row('F3', '/cart'), row('F4', '/rooms, /cart'), row('F5', '/rooms and /'), row('F6', 'all pages'), row('F7', '/help'), row('F8', '/rooms', 'open | -', 'wrong since 05-01-PLAN.md'), row('F9', '/rooms, everywhere'));
    const at = (id: string): number => beforeGroup(pd, '05', id)?.nr ?? 0;
    assert.deepEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10'].map(at), [3, 0, 2, 2, 0, 0, 0, 0, 0, 0]);
    const q = (id: string): Ask => ({ text: 'What about it?', options: [{ label: 'Leave it as it is', effect: 'it stays', records: `leave:${id}` }, { label: 'Back to the planner', effect: 'mended now' }], recommended: 2 });
    const three = withGroup(q('F1'), pd, '05');
    assert.deepEqual([three.options.length, three.recommended, three.options[2]?.records], [3, 3, 'before:F1:3']);
    assert.match(three.options[2]?.label ?? '', /Mend it before group 3 is built/);
    assert.match(three.options[2]?.effect ?? '', /"part 3"/);
    assert.deepEqual(withGroup(q('F2'), pd, '05'), q('F2'));
    // a job never writes that record itself
    assert.doesNotMatch('before:F1:3', new RegExp(JOB_RECORDS));
    // written, read back, taken back
    const f = { file: '05-DESIGN-REVIEW.md', key: 'F1', text: (findFinding(pd, '05', 'F1', 'design-validate') as { text: string }).text }, now = (): string => readFileSync(path.join(pd, '05-DESIGN-REVIEW.md'), 'utf8');
    assert.ok(leaveIt(pd, '05', f, { id: '1-job-x', words: 'the draft has to stay', group: { nr: 3, title: 'part 3' } }));
    assert.match(now(), /^F1 \|.*\| before group 3 \| owner: the owner \(1-job-x\): before group 3 "part 3": the draft has to stay$/m);
    assert.equal(mayWait(pd, '05', 3), '');
    assert.ok(takeBack(pd, '05', f));
    assert.match(now(), /^F1 \|.*\| open \| -$/m);
    // its turn, or the groups were cut anew: not offered, not written
    put('01-SUMMARY', '# done\n'), put('02-SUMMARY', '# done\n');
    assert.equal(at('F1'), 0, 'its turn is now');
    assert.equal(leaveIt(pd, '05', f, { id: 'x', words: 'later', group: { nr: 3, title: 'another title' } }), null);
    rmSync(path.join(pd, '05-GROUPS.md'));
    assert.equal(at('F1'), 0, 'no groups');
  } finally {
    rmSync(pd, { recursive: true, force: true });
  }
});
