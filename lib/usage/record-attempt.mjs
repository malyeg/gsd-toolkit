#!/usr/bin/env node
// Record the lifetime of one comparison command, even if it never returns provider JSON.
import { spawn } from 'node:child_process';
import { closeSync, fsyncSync, openSync, writeSync } from 'node:fs';
import { constants } from 'node:os';
import { performance } from 'node:perf_hooks';
import { StringDecoder } from 'node:string_decoder';
import { collectUsage } from './attempt-usage.mjs';

const [log, ...command] = process.argv.slice(2);
if (log === '--help' && command.length === 0) usage(0);
const separator = command.indexOf('--');
const [program, ...args] = separator < 0 ? [] : command.slice(separator + 1);
const metadata = {};
const keys = new Set(['provider', 'step', 'role', 'codex-usage']);
for (let i = 0; i < separator; i += 2) {
  const key = command[i].slice(2);
  const value = command[i + 1];
  if (!command[i].startsWith('--') || !keys.delete(key) || !value || value.startsWith('--')) usage();
  metadata[key === 'codex-usage' ? 'codexUsage' : key] = value;
}
if (!log || !program || (separator !== 0 && (
  !['claude', 'codex'].includes(metadata.provider) ||
  !['parent', 'helper', 'reviewer'].includes(metadata.role) || !metadata.step ||
  (metadata.codexUsage && (metadata.provider !== 'codex' || !['cumulative', 'per-turn'].includes(metadata.codexUsage)))
))) usage();

function usage(code = 64) {
  const print = code === 0 ? console.log : console.error;
  print('Usage: gsdt-record-attempt <new-attempt.jsonl> [--provider claude|codex --step <step> --role parent|helper|reviewer [--codex-usage cumulative|per-turn]] -- <program> [args...]');
  process.exit(code);
}

const fd = openSync(log, 'wx', 0o600);
const start = performance.now();
function record(event, fields = {}) {
  writeSync(fd, JSON.stringify({ event, at: new Date().toISOString(), ...fields }) + '\n');
  fsyncSync(fd);
}
const resumed = metadata.provider === 'claude'
  ? args.some(arg => /^(--resume|--continue|-r|-c)(=|$)/.test(arg))
  : metadata.provider === 'codex' && args.includes('resume');
record('started', { pid: process.pid, ...metadata, ...(resumed ? { resumed } : {}) });

let requestedSignal;
const stdio = metadata.provider ? ['inherit', 'pipe', 'inherit'] : 'inherit';
const child = spawn(program, args, { stdio, detached: process.platform !== 'win32' });

const decoder = new StringDecoder('utf8');
let pending = '';
if (child.stdout) {
  const consume = collectUsage(metadata.provider, record);
  child.stdout.on('data', (chunk) => {
    const lines = (pending + decoder.write(chunk)).split('\n');
    pending = lines.pop();
    for (const line of lines) consume(line);
  });
  child.stdout.on('end', () => consume(pending + decoder.end()));
  child.stdout.pipe(process.stdout, { end: false });
}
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
