// src/foreman-accept.ts — `gsdt-accept run` for a job of gsdt-foreman: docs/plan-foreman-part2.md "Tools a job cannot
// start itself". The whole test runs in the sandbox of the browser checks (it reads and writes files that a job can
// change); only its question to the reviewer comes out, because the reviewer needs the internet. This program stands
// outside, with none of the job's variables, and gives the reviewer a copy of the room that no job can write.
// Tests: tests/ts/p22-foreman.test.ts.
import { spawn, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { AcceptCannot, REVIEWS_ENV, acceptAsk, acceptRoomWall, acceptWallCheck } from './accept.ts';
import type { ReviewSaid } from './accept.ts';
import { reviewerFor } from './provider.ts';
import { publish, readJson } from './questions.ts';

/** what the watcher writes to <dir>/accept.json; `env` = the variables of the job, only for what runs in the box */
export type AcceptBoxed = { /** ours alone, for the copy of the room; not under /tmp, which Codex may always read */ own: string; main: string; wt: string; argv: string[]; env: Record<string, string> };
const BOX = '/usr/bin/sandbox-exec';

/** the first thing in a folder that is no plain file or folder; '' = none */
function odd(dir: string): string {
  for (const n of readdirSync(dir)) {
    const f = `${dir}/${n}`, s = lstatSync(f);
    const bad = s.isDirectory() ? odd(f) : s.isFile() ? '' : f;
    if (bad !== '') return bad;
  }
  return '';
}

/** `<dir>`: box.sb (the sandbox), t/ (its temporary folder, the only part it may write), r/ (the answers) */
export async function acceptBoxed(dir0: string, given: Record<string, string>): Promise<number> {
  const env = { ...given }; // it may be process.env itself, which is emptied below
  const dir = realpathSync(dir0), ask = readJson<AcceptBoxed>(`${dir}/accept.json`);
  if (ask === null) return 64;
  const asks = `${dir}/t/reviews`, answers = `${dir}/r`, sb = ['-f', `${dir}/box.sb`];
  for (const d of [asks, answers, ask.own]) mkdirSync(d, { recursive: true, mode: 0o700 });
  const mine = realpathSync(ask.own);
  // read by a program in the box: what the job may not read, it cannot send to the reviewer either
  const boxedRead = (cmd: string, args: string[]): Buffer | null => {
    const r = spawnSync(BOX, [...sb, cmd, ...args], { cwd: '/', env: { PATH: '/usr/bin:/bin', COPYFILE_DISABLE: '1' }, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024, timeout: 60_000 });
    return r.error === undefined && r.status === 0 ? r.stdout : null;
  };
  const review = (id: string): ReviewSaid => {
    const no = (reason: string, detail: string): ReviewSaid => ({ reason, detail });
    const rp = reviewerFor(ask.main, 'claude').reviewer, wall = acceptRoomWall(env);
    if (rp !== 'codex' || wall.codexLegacy) return no('no-wall', 'the foreman runs the owner test only with review_provider = codex, in a room with a wall (no sandbox_mode in the Codex setup)');
    const q = ((): { room?: unknown; brief?: unknown } | null => {
      try {
        return JSON.parse(boxedRead('/bin/cat', [`${asks}/${id}.json`])?.toString('utf8') ?? 'null') as { room?: unknown; brief?: unknown } | null;
      } catch {
        return null; // said below
      }
    })();
    if (typeof q?.room !== 'string' || typeof q.brief !== 'string' || !path.resolve(q.room).startsWith(`${dir}/t/`)) return no('reviewer-failed', 'the question to the reviewer was not understood');
    const tar = boxedRead('/usr/bin/tar', ['-cf', '-', '-C', path.resolve(q.room), '.']);
    const room = mkdtempSync(`${mine}/room-`);
    try {
      if (tar === null || spawnSync('/usr/bin/tar', ['-xf', '-', '-C', room], { cwd: room, env: { PATH: '/usr/bin:/bin' }, input: tar, stdio: ['pipe', 'ignore', 'ignore'], timeout: 60_000 }).status !== 0) return no('reviewer-failed', 'the room could not be copied');
      const bad = odd(room);
      if (bad !== '') return no('no-wall', `${path.relative(room, bad)} in the room is a link or no plain file`);
      const holds = acceptWallCheck(room, wall);
      if (holds !== null) return no('no-wall', holds);
      return { answer: acceptAsk(rp, room, q.brief, wall, [], '') };
    } catch (e) {
      return e instanceof AcceptCannot ? no(e.reason, e.detail) : no('reviewer-failed', (e as Error).message);
    } finally {
      rmSync(room, { recursive: true, force: true });
    }
  };

  const was = { ...process.env };
  // acceptAsk and the wall check take the environment of this process: the job's variables are not in it
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, env, { TMPDIR: mine });
  try {
    const child = spawn(BOX, [...sb, ...ask.argv], { cwd: ask.wt, env: { ...ask.env, ...env, TMPDIR: `${dir}/t`, GSD_SESSION_PROVIDER: 'claude', [REVIEWS_ENV]: dir }, stdio: ['ignore', 'inherit', 'inherit'] });
    let code: number | null = null;
    child.on('error', () => { code = 127; });
    child.on('close', (c, sig) => { code = c ?? (sig === null ? 1 : 128); });
    const done = new Set<string>();
    while (code === null) {
      for (const f of readdirSync(asks)) {
        const id = /^([0-9a-f-]{36})\.json$/.exec(f)?.[1];
        if (id === undefined || done.has(id)) continue;
        done.add(id);
        publish(`${answers}/${id}.json`, review(id));
      }
      await sleep(200);
    }
    return code;
  } finally {
    rmSync(mine, { recursive: true, force: true });
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, was);
  }
}
