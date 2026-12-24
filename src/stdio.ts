// src/stdio.ts — unbuffered stdout/stderr writes, so our own lines and a child's
// (git, an installer) come out in the order a shell script would print them.
// process.stdout.write may be async for pipes; fd writes are not.
import { selfArgv, spawnSyncX as spawnSync, spawnX as spawn } from './spawn.ts';
import { writeSync } from 'node:fs';

function writeAll(fd: number, s: string): void {
  const b = Buffer.from(s, 'utf8');
  let off = 0;
  while (off < b.length) {
    try {
      off += writeSync(fd, b, off, b.length - off);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EAGAIN') continue; // a non-blocking pipe that is full: retry
      if (code === 'EPIPE') return; // the reader is gone, like a shell writing to a closed pipe
      throw e;
    }
  }
}

/** echo -n to stdout */
export const out = (s: string): void => writeAll(1, s);
/** echo -n to stderr */
export const err = (s: string): void => writeAll(2, s);

/** Run a program with stdout/stderr/stdin passed through (or given); returns its exit status (127 when it cannot start). */
export function inherit(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; stdio?: Array<'inherit' | 'ignore' | 'pipe'> } = {},
): number {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env ?? process.env,
    stdio: opts.stdio ?? ['inherit', 'inherit', 'inherit'],
  });
  if (r.error) return 127;
  if (r.status === null) return 128 + (r.signal ? signalNumber(r.signal) : 0);
  return r.status;
}

/** A signal name → its number (the common ones; 128+n is how a shell reports it). */
export function signalNumber(sig: string): number {
  const n: Record<string, number> = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGABRT: 6, SIGKILL: 9, SIGSEGV: 11, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15 };
  return n[sig] ?? 0;
}

/**
 * Open an agent session in `cwd` and wait for it — bash `exec`'d the session, Node cannot. So that a
 * signal still means what it did then: Ctrl-C / Ctrl-\ (sent by the terminal to the session too) do
 * not kill this launcher and leave the session running behind the shell prompt; a TERM or HUP sent
 * to the launcher is passed on to the session. Resolves to its exit status (128+n on a signal; 127
 * when it cannot start).
 */
export function runSession(cmd: string, args: string[], cwd: string, onStart: (pid: number) => void = () => {}): Promise<number> {
  return new Promise((resolve) => {
    const ignore = (): void => {};
    let done = false;
    const handlers: Array<[NodeJS.Signals, () => void]> = [];
    const finish = (rc: number): void => {
      if (done) return;
      done = true;
      for (const [s, h] of handlers) process.off(s, h);
      resolve(rc);
    };
    const child = spawn(cmd, args, { stdio: 'inherit', cwd });
    const pass = (sig: NodeJS.Signals) => (): void => {
      try {
        child.kill(sig);
      } catch {
        // already gone
      }
    };
    handlers.push(['SIGINT', ignore], ['SIGQUIT', ignore], ['SIGTERM', pass('SIGTERM')], ['SIGHUP', pass('SIGHUP')]);
    for (const [s, h] of handlers) process.on(s, h);
    child.on('error', () => finish(127));
    child.on('exit', (code, signal) => finish(code ?? 128 + (signal ? signalNumber(signal) : 0)));
    if (child.pid !== undefined) onStart(child.pid); // takes a while: the signals have to be heard before it
  });
}

/** What a supervised session's poll decides: restart it with this argv, after `before` (e.g. remove its note), printing `line`. */
export type Restart = { argv: string[]; line: string; before?: () => void };

export type Supervisor = {
  /** before each start (the first one too): e.g. write the launch record */
  start: () => void;
  /** every `intervalMs` while the child runs; `since` = when this child started (ms) */
  poll: (since: number) => Restart | null;
  /** once, when the launcher is done (the child quit by itself, or a signal) */
  end: () => void;
  intervalMs: number;
  /** a stubborn child gets SIGKILL this long after SIGTERM */
  killAfterMs?: number;
};

/** the terminal's settings (`stty -g`), '' when there is no terminal or stty fails */
function sttySave(): string {
  const r = spawnSync('stty', ['-g'], { stdio: ['inherit', 'pipe', 'ignore'], encoding: 'utf8' });
  return !r.error && r.status === 0 && typeof r.stdout === 'string' ? r.stdout.trim() : '';
}

/**
 * Put the terminal back after a session was closed by a signal (it had no chance to): the saved
 * settings (echo, line mode), then show the cursor, reset the colours, end bracketed paste, focus
 * reports and the keyboard mode a TUI may have pushed, and a newline.
 */
function terminalRestore(saved: string): void {
  if (saved !== '') spawnSync('stty', [saved], { stdio: ['inherit', 'ignore', 'ignore'] });
  out('\x1b[?25h\x1b[0m\x1b[?2004l\x1b[?1004l\x1b[<u\n');
}

/**
 * runSession, watched: the same signal rules (INT/QUIT ignored by the launcher, TERM/HUP passed on
 * to the session), and every `intervalMs` the supervisor may ask for a restart: the child gets
 * SIGTERM (SIGKILL after `killAfterMs`), the terminal is restored, and a new child starts with the
 * new argv. Only the child this function started is ever signalled. Resolves to the exit status of
 * the child that quit by itself (128+n on a signal; 127 when it cannot start).
 */
export async function runSupervised(first: string[], cwd: string, sup: Supervisor, onStart: (pid: number) => void = () => {}): Promise<number> {
  const saved = sttySave();
  let argv = first;
  let child: ReturnType<typeof spawn> | null = null;
  let stopping = false;
  const ignore = (): void => {};
  const pass = (sig: NodeJS.Signals) => (): void => {
    stopping = true;
    try {
      child?.kill(sig);
    } catch {
      // already gone
    }
  };
  const handlers: Array<[NodeJS.Signals, () => void]> = [['SIGINT', ignore], ['SIGQUIT', ignore], ['SIGTERM', pass('SIGTERM')], ['SIGHUP', pass('SIGHUP')]];
  for (const [s, h] of handlers) process.on(s, h);
  const sleep = (ms: number): Promise<null> => new Promise((r) => setTimeout(() => r(null), ms));
  try {
    for (;;) {
      sup.start();
      const since = Date.now();
      const c = spawn(argv[0] as string, argv.slice(1), { stdio: 'inherit', cwd });
      child = c;
      if (c.pid !== undefined) onStart(c.pid);
      const exited = new Promise<number>((resolve) => {
        c.on('error', () => resolve(127));
        c.on('exit', (code, signal) => resolve(code ?? 128 + (signal ? signalNumber(signal) : 0)));
      });
      let rc: number | null = null;
      let restart: Restart | null = null;
      while (rc === null && restart === null) {
        const r = await Promise.race([exited, sleep(sup.intervalMs)]);
        if (r !== null) {
          rc = r;
          break;
        }
        if (stopping) continue;
        try {
          restart = sup.poll(since);
        } catch {
          restart = null;
        }
      }
      if (rc !== null) return rc;
      const re = restart as Restart;
      try {
        c.kill('SIGTERM');
      } catch {
        // already gone
      }
      const hard = setTimeout(() => {
        try {
          c.kill('SIGKILL');
        } catch {
          // already gone
        }
      }, sup.killAfterMs ?? 5000);
      await exited;
      clearTimeout(hard);
      terminalRestore(saved);
      if (stopping) return 128 + signalNumber('SIGTERM');
      re.before?.();
      out(`${re.line}\n`);
      argv = re.argv;
    }
  } finally {
    for (const [s, h] of handlers) process.off(s, h);
    sup.end();
  }
}

/** Run one of our own commands (`node launch.mjs <name> …`) with `inherit`'s stdio rules. */
export function inheritSelf(name: string, args: string[], opts: Parameters<typeof inherit>[2] = {}): number {
  const [cmd, a] = selfArgv(name, args);
  return inherit(cmd, a, opts);
}
