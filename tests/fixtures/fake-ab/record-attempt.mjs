// Record the lifetime of one comparison command, even if it never returns provider JSON.
import { spawn } from 'node:child_process';
import { closeSync, fsyncSync, openSync, writeSync } from 'node:fs';
import { constants } from 'node:os';
import { performance } from 'node:perf_hooks';

const [log, separator, program, ...args] = process.argv.slice(2);
if (!log || separator !== '--' || !program) {
  console.error('Usage: node record-attempt.mjs <new-attempt.jsonl> -- <program> [args...]');
  process.exit(64);
}

const fd = openSync(log, 'wx', 0o600);
const start = performance.now();
function record(event, fields = {}) {
  writeSync(fd, JSON.stringify({ event, at: new Date().toISOString(), ...fields }) + '\n');
  fsyncSync(fd);
}
record('started', { pid: process.pid });

let requestedSignal;
const child = spawn(program, args, { stdio: 'inherit', detached: process.platform !== 'win32' });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    requestedSignal ??= signal;
    if (!child.pid) return;
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  });
}

let launchError;
child.once('error', (error) => {
  launchError = error.code || 'spawn';
  console.error('Comparison command failed to start:', launchError);
});
child.once('close', (code, signal) => {
  const interrupted = requestedSignal || signal;
  const exitCode = launchError ? 127 : interrupted ? 128 + (constants.signals[interrupted] || 0) : code ?? 1;
  record(interrupted ? 'interrupted' : launchError ? 'launch-failed' : 'exited', {
    elapsedMs: Math.round(performance.now() - start), exitCode,
    ...(interrupted ? { signal: interrupted } : {}), ...(launchError ? { error: launchError } : {}),
  });
  closeSync(fd);
  process.exitCode = exitCode;
});
