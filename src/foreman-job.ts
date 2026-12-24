// src/foreman-job.ts — one job of gsdt-foreman and the watcher that stays with it. docs/plan-foreman-part1.md "A job".
// The watcher is a process of its own: when the foreman dies, the job keeps its limits and its end is written down.
// <state>/jobs/<id>/: ask.json (what to run), who.json (the watcher), seen.json (what came from it), out (what it
// said), end.json (how it ended). Tests: tests/ts/p22-foreman.test.ts.
import { mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { Tracker, endProcs, procAlive, procOf, psTable, startProgram } from './ai-run.ts';
import type { Proc } from './ai-run.ts';
import { publish, readJson } from './questions.ts';
import { selfArgv } from './spawn.ts';
import { setHelpers } from './writer-lock.ts';

export type JobAsk = {
  id: string; step: string; top: string; /** the writer lock's */ token: string;
  cmd: string; args: string[]; input: string; env: Record<string, string>;
  limitMs: number; /** nothing said for this long */ idleMs: number; /** for what still lives after it */ graceMs: number;
};
/** lost = the watcher died too: nobody saw how it ended */
export type JobEnd = { how: 'ended' | 'limit' | 'silent' | 'lost' | 'no-lock' | 'no-start'; code: number | null; ms: number; /** helpers that had to be ended */ helpers: number; why: string; at: string };
const LOOK_MS = 250;
const at = (): string => new Date().toISOString();

/** The watcher (`gsdt-foreman --watch <dir>`): it says who it is and joins the lock before anything runs. */
export async function watchJob(dir: string): Promise<number> {
  const ask = readJson<JobAsk>(`${dir}/ask.json`);
  const me = procOf(process.pid);
  if (ask === null || me === null || !publish(`${dir}/who.json`, me)) return 1; // no job, no way to look, or it is watched already
  const over = (e: Omit<JobEnd, 'at'>): number => (publish(`${dir}/end.json`, { ...e, at: at() }), 0);
  if (!setHelpers(ask.top, ask.token, [me])) return over({ how: 'no-lock', code: null, ms: 0, helpers: 0, why: 'the foreman no longer holds the worktree' });
  const run = startProgram({ cmd: ask.cmd, args: ask.args, cwd: ask.top, env: ask.env, input: ask.input, timeoutMs: ask.limitMs, outFile: `${dir}/out` });
  const track = new Tracker(run.pid);
  const t0 = Date.now();
  let noted = '', silent = false;
  const note = (): void => {
    const rows = psTable();
    track.look(rows);
    const root = procOf(run.pid, rows);
    const live: Proc[] = [me, ...(root === null ? [] : [root]), ...track.living(rows)];
    const key = live.map((p) => p.pid).join();
    if (key === noted) return;
    noted = key;
    writeFileSync(`${dir}/seen.json.tmp`, JSON.stringify(live.slice(1)));
    renameSync(`${dir}/seen.json.tmp`, `${dir}/seen.json`);
    setHelpers(ask.top, ask.token, live);
  };
  note();
  const timer = setInterval(() => {
    note();
    if (Date.now() - Math.max(t0, statSync(`${dir}/out`).mtimeMs) > ask.idleMs) {
      silent = true;
      run.stop();
    }
  }, LOOK_MS);
  const end = await run.done;
  clearInterval(timer);
  const left = track.living();
  if (left.length > 0) await endProcs(left, ask.graceMs);
  setHelpers(ask.top, ask.token, [me]);
  const how = end.startError !== '' ? 'no-start' : end.timedOut ? 'limit' : silent ? 'silent' : 'ended';
  return over({ how, code: end.code, ms: end.ms, helpers: left.length, why: end.startError });
}

export async function startJob(dir: string, ask: JobAsk): Promise<Proc> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!publish(`${dir}/ask.json`, ask)) throw new Error(`job ${ask.id} was started before`);
  const [cmd, args] = selfArgv('foreman', ['--watch', dir]);
  spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: ask.top }).unref();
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
      publish(`${dir}/end.json`, { how: 'lost', code: null, ms: 0, helpers: left.length, why: 'its watcher was killed', at: at() } satisfies JobEnd);
      continue;
    }
    await sleep(pollMs);
  }
}
