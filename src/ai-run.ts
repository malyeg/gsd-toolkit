// src/ai-run.ts — start a program (an AI) in a group of its own, hold it to a time limit, and end it with
// everything it started. Used by gsdt-plan (src/planner.ts askClaude) and gsdt-foreman. It knows nothing of
// phases or prompts. Tests: tests/ts/p22-foreman.test.ts, tests/ts/p21-planner.test.ts.
import { closeSync, openSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { WIN, spawnSyncX, spawnX } from './spawn.ts';

/** Longer than this between two looks of a clock that ticks far more often: the computer slept. */
const SLEEP_GAP_MS = 30_000;
/** Time spent awake. A Mac's timers go on while it sleeps, so a plain one ends a job that never had its time. */
export class Awake {
  ms = 0;
  gapMs: number;
  last: number;
  slept: { from: number; to: number }[] = [];
  constructor(gapMs = SLEEP_GAP_MS, now = Date.now()) {
    this.gapMs = gapMs;
    this.last = now;
  }
  look(now = Date.now()): number {
    if (now - this.last > this.gapMs) this.slept.push({ from: this.last, to: now });
    else this.ms += Math.max(0, now - this.last); // less than 0: the clock was set back
    this.last = now;
    return this.ms;
  }
  /** awake time since that moment; look() first */
  since(at: number, now = Date.now()): number {
    return now - at - this.slept.reduce((sum, s) => sum + Math.max(0, s.to - Math.max(s.from, at)), 0);
  }
}

export type ProgramAsk = {
  cmd: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; input: string; /** awake time: what the computer slept is not counted */ timeoutMs: number;
  /** after the polite signal, this long until the hard one (default 3 s) */
  hardMs?: number;
  onOut?: (s: string) => void; onErr?: (s: string) => void;
  /** both outputs go to this file (appended): the program can then outlive the one that started it */
  outFile?: string;
  /** tests only: a gap this long is a sleep */
  sleepGapMs?: number;
};
/** how it ended; startError = it never ran (`ENOENT: …`), '' otherwise */
export type ProgramEnd = { code: number | null; timedOut: boolean; stopped: boolean; startError: string; ms: number };
export type Program = { pid: number; done: Promise<ProgramEnd>; stop: () => void };

export function startProgram(o: ProgramAsk): Program {
  const t0 = Date.now();
  const fd = o.outFile === undefined ? null : openSync(o.outFile, 'a', 0o600);
  const child = spawnX(o.cmd, o.args, { cwd: o.cwd, detached: !WIN, stdio: ['pipe', fd ?? 'pipe', fd ?? 'pipe'], env: o.env });
  if (fd !== null) closeSync(fd);
  let timedOut = false, stopped = false, finished = false;
  const signal = (s: NodeJS.Signals): void => {
    try {
      if (!WIN && child.pid !== undefined) process.kill(-child.pid, s);
      else child.kill(s);
    } catch {
      // already gone
    }
  };
  let hard: NodeJS.Timeout | undefined;
  const awake = new Awake(o.sleepGapMs, t0);
  let timer: NodeJS.Timeout;
  const wait = (): void => {
    const left = o.timeoutMs - awake.look();
    if (left > 0) {
      timer = setTimeout(wait, Math.min(left, awake.gapMs / 3));
      return;
    }
    timedOut = true;
    signal('SIGTERM');
    hard = setTimeout(() => signal('SIGKILL'), o.hardMs ?? 3000);
  };
  wait();
  const done = new Promise<ProgramEnd>((resolve) => {
    const end = (code: number | null, startError = ''): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (hard !== undefined) clearTimeout(hard);
      resolve({ code, timedOut, stopped, startError, ms: Date.now() - t0 });
    };
    child.on('error', (e: NodeJS.ErrnoException) => end(null, `${e.code ?? 'error'}: ${e.message}`));
    child.on('close', (code) => end(code));
  });
  child.stdout?.setEncoding('utf8').on('data', (s: string) => o.onOut?.(s));
  child.stderr?.setEncoding('utf8').on('data', (s: string) => o.onErr?.(s));
  child.stdin?.on('error', () => { /* it ended before it read the input: its exit says why */ });
  child.stdin?.end(o.input);
  return { pid: child.pid ?? 0, done, stop: () => { stopped = true; signal('SIGKILL'); } };
}

// ── who came from it ────────────────────────────────────────────────────────

/** A process id is used again after a while: only with its start time does it name one process. */
export type Proc = { pid: number; start: string };
export type PsRow = Proc & { ppid: number; pgid: number };

/** Zombies are left out, here and in parseStat: dead, only not fetched by their parent. They write nothing and hold nothing. */
export function parsePs(text: string): PsRow[] {
  return text.split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([A-Za-z]\S*)\s+(\S.*?)\s*$/.exec(l);
    return m && !m[4]?.startsWith('Z') ? [{ pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), start: m[5] as string }] : [];
  });
}

/** Linux: from /proc. The start time `ps` prints there is up to a second too early and moves when the clock is set
    right, so it names no process for sure. Here it is the kernel's own count since the boot, with the boot's id. */
const HZ = 100; // USER_HZ, the unit of /proc on every Linux that Node runs on
export function parseStat(text: string, boot: string): PsRow | null {
  const at = text.lastIndexOf(')'), f = text.slice(at + 2).split(' '); // the name before it may hold anything
  const [pid, ppid, pgid, ticks] = [Number.parseInt(text, 10), Number(f[1]), Number(f[2]), Number(f[19])];
  return at < 0 || f[0] === 'Z' || ![pid, ppid, pgid, ticks].every((x) => Number.isInteger(x)) ? null : { pid, ppid, pgid, start: `${ticks}@${boot}` };
}
function procTable(): PsRow[] | null {
  try {
    const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').slice(0, 8);
    return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).flatMap((d) => {
      try {
        return parseStat(readFileSync(`/proc/${d}/stat`, 'utf8'), boot) ?? [];
      } catch {
        return []; // it ended meanwhile
      }
    });
  } catch {
    return null;
  }
}
/** when it started, in ms */
function startedAt(p: Proc): number {
  if (process.platform !== 'linux') return Date.parse(`${p.start} UTC`);
  return Date.now() - (Number(readFileSync('/proc/uptime', 'utf8').split(' ')[0]) - Number.parseInt(p.start, 10) / HZ) * 1000;
}

/** Every process here, or null when it cannot be told (Windows, no `ps`). */
export function psTable(): PsRow[] | null {
  if (WIN) return null;
  if (process.platform === 'linux') return procTable();
  const r = spawnSyncX('ps', ['-axo', 'pid=,ppid=,pgid=,stat=,lstart='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' }, maxBuffer: 1 << 26 });
  return r.error || r.status !== 0 ? null : parsePs(r.stdout);
}

export function childrenOf(rows: PsRow[], root: number): PsRow[] {
  if (!(root > 1)) return []; // 0 and 1 are the parents of the whole computer: a program that never started has none
  const known = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of rows) if (!known.has(r.pid) && (known.has(r.ppid) || r.pgid === root)) grew = known.add(r.pid) !== undefined;
  }
  return rows.filter((r) => r.pid !== root && known.has(r.pid));
}

/** This process with its start time; null = not there, or it cannot be told. */
export function procOf(pid: number, rows: PsRow[] | null = psTable()): Proc | null {
  const r = rows?.find((x) => x.pid === pid);
  return r === undefined ? null : { pid: r.pid, start: r.start };
}

/** Is it the same process, and does it live? */
export const procAlive = (p: Proc, rows: PsRow[] | null = psTable()): boolean => rows?.some((r) => r.pid === p.pid && r.start === p.start) ?? false;

/** The same, for a decision that must not go wrong: when the processes cannot be listed, it may still live. */
export const mayLive = (p: Proc, rows: PsRow[] | null = psTable()): boolean => rows === null || procAlive(p, rows);

/** Remembers everything seen coming from a program, so a helper that left its group and lost its parent is still known. */
export class Tracker {
  root: number;
  seen = new Map<number, Proc>();
  constructor(root: number) {
    this.root = root;
  }
  look(rows: PsRow[] | null = psTable()): void {
    if (rows === null) return;
    const roots = [this.root, ...[...this.seen.values()].filter((p) => procAlive(p, rows)).map((p) => p.pid)];
    for (const root of roots) for (const r of childrenOf(rows, root)) this.seen.set(r.pid, { pid: r.pid, start: r.start });
  }
  /** those seen that still live (the program itself is not among them) */
  living(rows: PsRow[] | null = psTable()): Proc[] {
    return [...this.seen.values()].filter((p) => procAlive(p, rows));
  }
}

/** End these: politely, then after `hardMs` for good. Only a process with the same start time is touched. */
export async function endProcs(procs: Proc[], hardMs = 10_000): Promise<void> {
  const send = (s: NodeJS.Signals): Proc[] => {
    const rows = psTable();
    const left = procs.filter((p) => p.pid > 1 && p.pid !== process.pid && procAlive(p, rows));
    for (const p of left) {
      try {
        process.kill(p.pid, s);
      } catch {
        // gone meanwhile
      }
    }
    return left;
  };
  if (send('SIGTERM').length === 0) return;
  for (const until = Date.now() + hardMs; Date.now() < until; ) {
    await sleep(100);
    const rows = psTable();
    if (!procs.some((p) => procAlive(p, rows))) return;
  }
  send('SIGKILL');
  await sleep(100);
}

/** Linux: with a desktop, orphans go to the user's own `systemd`, not to process 1 */
function adopts(pid: number): boolean {
  if (process.platform !== 'linux') return false;
  try {
    return readFileSync(`/proc/${pid}/comm`, 'utf8').trim() === 'systemd';
  } catch {
    return false;
  }
}

/** Orphans (their parent is gone) that stand in this folder, or have a file in it open, and started since `since` (ms): perhaps a helper nobody saw
    come, perhaps the owner's. So they are named, never ended. null = it could not be asked. */
export function orphansIn(dir: string, since: number, rows: PsRow[] | null = psTable()): Proc[] | null {
  if (rows === null) return null;
  const from = Math.floor(since / 1000) * 1000;
  const some = rows.filter((r) => (r.ppid === 1 || adopts(r.ppid)) && r.pid !== process.pid && startedAt(r) >= from - 50); // /proc counts in hundredths of a second, both times
  if (some.length === 0) return [];
  const inside = (f: string): boolean => f === dir || f.startsWith(`${dir}/`);
  const hit = new Set<number>();
  if (process.platform === 'linux') {
    for (const r of some) {
      try {
        for (const f of ['cwd', ...readdirSync(`/proc/${r.pid}/fd`).map((n) => `fd/${n}`)]) if (inside(readlinkSync(`/proc/${r.pid}/${f}`))) hit.add(r.pid);
      } catch {
        // gone, or somebody else's
      }
    }
  } else {
    // its folder and every file it has open; exit 1 only says that one of them is gone
    const r = spawnSyncX('lsof', ['-n', '-P', '-p', some.map((x) => x.pid).join(), '-Fpn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000, maxBuffer: 1 << 26 });
    if (r.error || r.status === null) return null;
    let pid = 0;
    for (const l of r.stdout.split('\n')) {
      if (l.startsWith('p')) pid = Number(l.slice(1));
      else if (l.startsWith('n') && inside(l.slice(1))) hit.add(pid);
    }
  }
  return some.filter((r) => hit.has(r.pid)).map((r) => ({ pid: r.pid, start: r.start }));
}
