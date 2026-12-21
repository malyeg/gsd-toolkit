// The Codex prompt-cache timer: mods/codex-cache-timer/provider.mjs, a tiny stdio MCP server that
// Codex's /statusline can show in its footer (the model and an estimated cache countdown).
// gsdt-setup turns it on (`--cache-timer[=<minutes>]`) or off (`--no-cache-timer`) and records the
// choice as `cache_timer` in the setup manifest. Everything goes through the `codex` CLI
// (`features list|enable`, `mcp get|add|remove`): this file never reads or writes config.toml or
// auth.json, and never sets the footer choice itself (that is the user's, in /statusline).
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { commandOnPath, isFile } from './common.ts';
import { spawnSyncX } from './spawn.ts';
import { out } from './stdio.ts';

/** the MCP server's name in Codex's config */
export const CACHE_TIMER_NAME = 'gsdt-cache-timer';
/** the provider's default window; the registration names minutes only when they differ */
export const CACHE_TIMER_DEFAULT = 30;
/** the provider in the package */
export const CACHE_TIMER_MOD = path.join('mods', 'codex-cache-timer', 'provider.mjs');
/** Codex's feature flag for footer providers */
export const CACHE_TIMER_FEATURE = 'tui_extensions_statusline';

export const CACHE_TIMER_BAD = '--cache-timer: the minutes must be a whole number from 1 to 1440';
export const CACHE_TIMER_NO_CODEX = 'the cache timer is for Codex: add --agent codex';
export const CACHE_TIMER_HINT = '• Codex: a prompt-cache countdown in the footer — gsdt-setup --cache-timer';

/** `--cache-timer=<v>`: the minutes, or null when not a whole number 1..1440 */
export function cacheTimerMinutes(v: string): number | null {
  if (!/^[0-9]+$/.test(v)) return null;
  const n = parseInt(v, 10);
  return n >= 1 && n <= 1440 ? n : null;
}

/** the command and arguments Codex should run for these minutes */
export function cacheTimerWanted(pkg: string, minutes: number, node: string = process.execPath): { command: string; args: string[] } {
  let p = path.join(pkg, CACHE_TIMER_MOD);
  try {
    p = realpathSync(p);
  } catch {
    /* not there: the caller says so */
  }
  return { command: node, args: minutes === CACHE_TIMER_DEFAULT ? [p] : [p, String(minutes)] };
}

type Run = { status: number; stdout: string; stderr: string };
const run = (exe: string, args: string[]): Run => {
  const r = spawnSyncX(exe, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { status: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
const firstLine = (r: Run): string => (`${r.stdout}\n${r.stderr}`.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? `exit ${r.status}`);

/** the state `codex features list` gives the footer feature: null = no such line (an older Codex) */
export function featureState(list: string): string | null {
  for (const line of list.split('\n')) {
    const f = line.trim().split(/\s+/);
    if (f[0] === CACHE_TIMER_FEATURE) return f[f.length - 1] ?? '';
  }
  return null;
}

/** what `codex mcp get <name> --json` says is registered: null when not (or not JSON of that shape) */
export function registered(json: string): { command: string; args: string[] } | null {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  const t = (d as { transport?: { command?: unknown; args?: unknown } } | null)?.transport;
  if (typeof t?.command !== 'string') return null;
  const args = Array.isArray(t.args) && t.args.every((a) => typeof a === 'string') ? (t.args as string[]) : [];
  return { command: t.command, args };
}

/**
 * On: the footer feature turned on when it is off, and the registration made current (the
 * package's provider, this Node). Quiet when nothing changed, unless `say` (a flag given now).
 * Never fails setup: a problem is one ⚠ line, and the caller records the wish anyway.
 */
export function cacheTimerOn(pkg: string, minutes: number, say: boolean): void {
  const warn = (why: string): void => out(`⚠ codex cache timer not registered: ${why}\n`);
  const exe = commandOnPath('codex');
  if (exe === null) return warn('Codex is not on PATH — run gsdt-setup --cache-timer again once it is');
  const want = cacheTimerWanted(pkg, minutes);
  if (!isFile(want.args[0] as string)) return warn(`${want.args[0]} is missing — reinstall the toolkit`);
  const state = featureState(run(exe, ['features', 'list']).stdout);
  if (state === null) return warn('this Codex is too old for footer providers — update Codex, then run gsdt-setup --cache-timer again');
  let changed = false;
  if (state !== 'true') {
    const r = run(exe, ['features', 'enable', CACHE_TIMER_FEATURE]);
    if (r.status !== 0) return warn(`codex features enable ${CACHE_TIMER_FEATURE} failed: ${firstLine(r)}`);
    changed = true;
  }
  const g = run(exe, ['mcp', 'get', CACHE_TIMER_NAME, '--json']);
  const cur = g.status === 0 ? registered(g.stdout) : null;
  const same = cur !== null && cur.command === want.command && cur.args.length === want.args.length && cur.args.every((a, i) => a === want.args[i]);
  if (!same) {
    const r = run(exe, ['mcp', 'add', CACHE_TIMER_NAME, '--', want.command, ...want.args]);
    if (r.status !== 0) return warn(`codex mcp add failed: ${firstLine(r)}`);
    changed = true;
  }
  if (changed) out(`✔ codex cache timer: registered (${minutes} min) — in Codex: /statusline → Choose a status line provider → Prompt cache timer\n`);
  else if (say) out(`• codex cache timer: already registered (${minutes} min)\n`);
}

/** Off: ours removed through `codex mcp remove`; the feature flag and the footer choice are left alone. */
export function cacheTimerOff(): void {
  const exe = commandOnPath('codex');
  if (exe === null) {
    out('• codex cache timer: off (Codex is not on PATH; nothing to remove)\n');
    return;
  }
  const r = run(exe, ['mcp', 'remove', CACHE_TIMER_NAME]);
  if (r.status !== 0) out(`⚠ codex cache timer: codex mcp remove failed: ${firstLine(r)}\n`);
  else out('• codex cache timer removed — pick your footer again in Codex with /statusline\n');
}
