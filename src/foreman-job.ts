// src/foreman-job.ts — one job of gsdt-foreman and the watcher that stays with it. docs/plan-foreman-part1.md "A job".
// The watcher is a process of its own: when the foreman dies, the job keeps its limits and its end is written down.
// <state>/jobs/<id>/: ask.json (what to run), who.json (the watcher), seen.json (what came from it), out (what it
// said), end.json (how it ended). Tests: tests/ts/p22-foreman.test.ts.
import { mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { Awake, Tracker, endProcs, mayLive, orphansIn, procAlive, procOf, psTable, startProgram } from './ai-run.ts';
import type { Proc } from './ai-run.ts';
import { ANSWERS_ENV, ASKS_ENV, Checks, HOLD } from './foreman-check.ts';
import type { CheckAsk } from './foreman-check.ts';
import { GapWatch, type GapAsk } from './gap-rounds.ts';
import { aboutHash, publish, readJson } from './questions.ts';
import { selfArgv } from './spawn.ts';
import { readWriter, setHelpers } from './writer-lock.ts';

export type JobAsk = {
  id: string; step: string; top: string; /** the phase's folder */ pd?: string; /** it starts only while the plans and the review are still these */ about?: string; /** and what the answers in its prompt are about is still this (aboutHash) */ holds?: { pd: string; over?: string[]; about: string }[]; /** the writer lock's */ token: string;
  cmd: string; args: string[]; input: string; env: Record<string, string>;
  limitMs: number; /** nothing said for this long */ idleMs: number; /** for what still lives after it */ graceMs: number;
  /** it runs here, not in `top` */ cwd?: string; /** the finish: with the owner's own environment, but for what opens a gate or marks a job; never written down */ own?: true;
  /** the browser checks it may ask for */ check?: CheckAsk;
  /** it mends a gap: its rounds are counted */ gaps?: GapAsk;
  /** tests only: how long the program is held back after it is written down */ holdMs?: number; /** and a gap this long is a sleep */ sleepGapMs?: number;
};
/** lost = the watcher died too: nobody saw how it ended; rounds = it went on after its last round of mending a gap (src/gap-rounds.ts); moved = the plans changed before it started */
export type JobEnd = { how: 'ended' | 'limit' | 'silent' | 'rounds' | 'lost' | 'no-lock' | 'no-start' | 'moved'; code: number | null; /** null = nobody saw it */ ms: number | null; /** helpers that had to be ended */ helpers: number;
  /** perhaps from this job and still there: named, never ended on a guess */ left: Proc[]; /** the plans and the review as the job left them; empty = nobody saw it */ about: string; /** the whole phase folder and the sketches as the job left them (leftAs) */ state?: string; why: string; at: string };
export const stillHolds = (ask: Pick<JobAsk, 'holds'>): boolean => (ask.holds ?? []).every((x) => aboutHash(x.pd, x.over) === x.about);
/** `texts`: a file of the folder that the foreman changed since, by name, as the job left it */
export const leftAs = (pd: string, texts: Record<string, string> = {}): string => aboutHash(pd, ['dir:.', 'dir:../../sketches', '../../STACK-CHOICE.md'], {}, Object.fromEntries(Object.entries(texts).map(([f, t]) => [`dir:./${f}`, t])));
const ownerEnv = (env: NodeJS.ProcessEnv): Record<string, string> => Object.fromEntries(Object.entries(env).filter((x): x is [string, string] => x[1] !== undefined && !/^(GSD_SKIP\w*|GSD_LOCK_HELD|GSDT_JOB)$/.test(x[0])));
const LOOK_MS = 250;
const at = (): string => new Date().toISOString();

/** The watcher (`gsdt-foreman --watch <dir>`): it says who it is and joins the lock before anything runs. */
export async function watchJob(dir: string): Promise<number> {
  const ask = readJson<JobAsk>(`${dir}/ask.json`);
  const me = procOf(process.pid);
  if (ask === null || me === null || !publish(`${dir}/who.json`, me)) return 1; // no job, no way to look, or it is watched already
  const over = (e: Omit<JobEnd, 'at' | 'left' | 'about'> & { left?: Proc[] }): number => (publish(`${dir}/end.json`, { left: [], ...e, about: ask.pd === undefined ? '' : aboutHash(ask.pd), ...(ask.pd === undefined ? {} : { state: leftAs(ask.pd) }), at: at() }), 0);
  if (!setHelpers(ask.top, ask.token, [me])) return over({ how: 'no-lock', code: null, ms: 0, helpers: 0, why: 'the foreman no longer holds the worktree' });
  // the program itself waits for `go`, and that comes only when its process id is written down: a watcher killed
  // in between leaves nothing that runs
  const checks = ask.check === undefined ? null : new Checks(ask.check, `${dir}/checks`, ask.env);
  const env = ask.own === true ? { ...ownerEnv(process.env), ...ask.env } : ask.check === undefined ? ask.env : { ...ask.env, [ASKS_ENV]: ask.check.asks, [ANSWERS_ENV]: `${dir}/checks` };
  const run = startProgram({ cmd: '/bin/sh', args: ['-c', HOLD, `${dir}/go`, ask.cmd, ...ask.args], cwd: ask.cwd ?? ask.top, env, input: ask.input, timeoutMs: ask.limitMs, outFile: `${dir}/out`, ...(ask.sleepGapMs === undefined ? {} : { sleepGapMs: ask.sleepGapMs }) });
  if (run.pid === 0) return over({ how: 'no-start', code: null, ms: 0, helpers: 0, why: (await run.done).startError });
  const track = new Tracker(run.pid);
  const t0 = Date.now();
  const awake = new Awake(ask.sleepGapMs, t0); // from the same moment as `quiet`: a sleep before the first look is no silence
  let quiet = t0; // a job that waits for its check says nothing
  let noted = '', silent = false, held = true;
  const note = (): void => {
    const rows = psTable();
    track.look(rows);
    const root = procOf(run.pid, rows);
    const live: Proc[] = [me, ...(root === null ? [] : [root]), ...track.living(rows), ...(checks?.living(rows) ?? [])];
    const key = live.map((p) => p.pid).join();
    if (key === noted) return;
    noted = key;
    held = held && root !== null;
    writeFileSync(`${dir}/seen.json.tmp`, JSON.stringify(live.slice(1)));
    renameSync(`${dir}/seen.json.tmp`, `${dir}/seen.json`);
    held = setHelpers(ask.top, ask.token, live) && held;
  };
  note();
  if (!held) {
    run.stop();
    await run.done;
    return over({ how: 'no-lock', code: null, ms: 0, helpers: 0, why: 'the job could not be written into the lock' });
  }
  if (ask.holdMs !== undefined) await sleep(ask.holdMs);
  if ((ask.about !== undefined && ask.pd !== undefined && aboutHash(ask.pd) !== ask.about) || !stillHolds(ask)) {
    run.stop();
    await run.done;
    return over({ how: 'moved', code: null, ms: 0, helpers: 0, why: 'the plans, or what an answer is about, changed before it started' });
  }
  const gaps = ask.gaps === undefined || ask.pd === undefined ? null : new GapWatch({ dir, top: ask.top, pd: ask.pd, ask: ask.gaps });
  let round = false;
  gaps?.look(true); // before it does anything
  writeFileSync(`${dir}/go`, '');
  const timer = setInterval(() => {
    awake.look();
    checks?.look();
    if (checks?.busy === true) quiet = Date.now();
    note();
    checks?.noted(); // its process is in seen.json and in the lock now: it may start
    if (awake.since(Math.max(quiet, statSync(`${dir}/out`).mtimeMs), awake.last) > ask.idleMs) {
      silent = true;
      run.stop();
    }
    if (!round && gaps?.look() === true) {
      round = true;
      run.stop();
    }
  }, LOOK_MS);
  const end = await run.done;
  clearInterval(timer);
  gaps?.look(true);
  await checks?.end();
  track.look(); // what came since the last look and still has its group
  const helpers = track.living();
  if (helpers.length > 0) await endProcs(helpers, ask.graceMs);
  // a helper that left group and parent between two looks: seen twice, so a command that just ends is not one
  const once = orphansIn(ask.top, t0) ?? orphansIn(ask.top, t0);
  if (once !== null && once.length > 0) await sleep(1000);
  const rows = psTable() ?? psTable();
  const unknown = once === null ? ' nobody could look for helpers that left it' : '';
  const left = [...track.seen.values(), ...(once ?? [])].filter((p) => mayLive(p, rows)).filter((p, i, a) => a.findIndex((x) => x.pid === p.pid) === i);
  setHelpers(ask.top, ask.token, [me, ...left]);
  const missing = end.code === 126 || end.code === 127;
  const how = end.startError !== '' || missing ? 'no-start' : end.timedOut ? 'limit' : silent ? 'silent' : round ? 'rounds' : 'ended';
  return over({ how, code: end.code, ms: end.ms, helpers: helpers.length, left, why: missing ? `${ask.cmd} could not be started (exit ${end.code})` : how === 'rounds' ? `it was ended: it went on after its last round of mending a gap${unknown}` : end.startError + unknown });
}

export async function startJob(dir: string, ask: JobAsk): Promise<Proc> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!publish(`${dir}/ask.json`, ask)) throw new Error(`job ${ask.id} was started before`);
  const [cmd, args] = selfArgv('foreman', ['--watch', dir]);
  spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: ask.cwd ?? ask.top }).unref();
  for (const until = Date.now() + 15_000; Date.now() < until; await sleep(50)) {
    const w = readJson<Proc>(`${dir}/who.json`);
    if (w !== null && (readJson<Proc[]>(`${dir}/seen.json`) !== null || readJson(`${dir}/end.json`) !== null)) return w;
  }
  throw new Error(`the watcher of job ${ask.id} did not start`);
}

/** Waits for the end, also of a job that an earlier foreman started. */
export async function waitJob(dir: string, pollMs = 200): Promise<JobEnd> {
  for (;;) {
    const end = readJson<JobEnd>(`${dir}/end.json`);
    if (end !== null) return end;
    const w = readJson<Proc>(`${dir}/who.json`);
    const rows = psTable();
    if (rows !== null && (w === null || !procAlive(w, rows))) {
      const last = readJson<JobEnd>(`${dir}/end.json`); // it may have ended between the two looks
      if (last !== null) return last;
      const seen = readJson<Proc[]>(`${dir}/seen.json`) ?? [];
      const left = seen.filter((p) => procAlive(p, rows));
      await endProcs(left, 3000);
      const now = psTable();
      const began = readJson<JobAsk>(`${dir}/ask.json`) === null ? Date.now() : statSync(`${dir}/ask.json`).mtimeMs;
      const top = readJson<JobAsk>(`${dir}/ask.json`)?.top ?? '';
      const still = [...left, ...(top === '' ? [] : orphansIn(top, began, now) ?? [])].filter((p, i, a) => mayLive(p, now) && a.findIndex((x) => x.pid === p.pid) === i);
      // held for them before the end is written: the foreman that reads it may die too
      const token = top === '' ? '' : readWriter(top)?.token ?? '';
      if (still.length > 0 && token !== '') setHelpers(top, token, still);
      publish(`${dir}/end.json`, { how: 'lost', code: null, ms: null, helpers: left.length, left: still, about: '', why: 'its watcher was killed', at: at() } satisfies JobEnd);
      continue;
    }
    await sleep(pollMs);
  }
}
