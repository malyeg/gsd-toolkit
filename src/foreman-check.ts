// src/foreman-check.ts — the browser checks of a job of gsdt-foreman, run beside it in a second sandbox, because
// Chromium cannot start in Claude's. docs/plan-foreman-part1.md "The browser checks". The check runs code the job
// wrote: this sandbox is a wall like the first one, not a trusted place. Tests: tests/ts/p22-foreman.test.ts.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Tracker, endProcs, procOf, startProgram } from './ai-run.ts';
import type { Proc, Program, PsRow } from './ai-run.ts';
import { publish, readJson } from './questions.ts';
import { selfArgv, spawnSyncX } from './spawn.ts';
import { shellQuote } from './provider.ts';
import { toolOf } from './foreman-tools.ts';
import type { Tool } from './foreman-tools.ts';
import type { AcceptBoxed } from './foreman-accept.ts';

/** `cmd` is the owner's (foreman_check, from the main checkout); `asks` is the one folder a job can write its wish into */
export type CheckAsk = { cmd: string; wt: string; secrets: string[]; /** in the worktree, and not to be written */ closed: string[]; /** the env files it may write (ownEnv) */ own: string[]; asks: string; /** with it a job may ask for the late tools too (toolOf) */ phase?: string; /** the main checkout: its .gsd.conf names the reviewer */ main?: string };
type CheckEnd = { code: number | null; why: string };
/** where a job asks, and where its answers come: the names its environment carries */
export const ASKS_ENV = 'GSDT_CHECK_ASKS', ANSWERS_ENV = 'GSDT_CHECK_ANSWERS';
/** a program that waits for its `go` file, so nothing runs before its process is written down */
export const HOLD = 'i=0; while [ ! -e "$0" ]; do i=$((i+1)); [ "$i" -gt 200 ] && exit 75; /bin/sleep 0.05; done; exec "$@"';
const LIMIT_MS = 9 * 60_000;
/** two questions to the reviewer and a walk */
const REVIEW_MS = 60 * 60_000;
/** Claude stops a command after 10 minutes at the latest: before that the job hears how to ask again */
const WAIT_MS = 9 * 60_000;
const SHOWN = 40_000;

const real = (f: string): string => {
  try {
    return realpathSync(f);
  } catch {
    return path.dirname(f) === f ? f : path.join(real(path.dirname(f)), path.basename(f));
  }
};

/** macOS sandbox rules: everything is refused that is not named, and of two rules the later one counts. */
export function checkProfile(o: { wt: string; tmp: string; secrets: string[]; closed: string[]; own: string[] }): string {
  const q = (s: string): string => `"${s.replace(/[\\"]/g, '\\$&')}"`;
  const wt = o.wt.replace(/[\\^$.|?*+()[\]{}"]/g, '\\$&'), env = `^${wt}/(.*/)?\\.[eE][nN][vV]`;
  const under = (s: string): string => `(subpath ${q(s)})`;
  // a folder on the way to a secret keeps its name: with another one the rule would miss the file
  const ways = new Set<string>();
  for (const f of [...o.secrets, ...o.closed]) for (let d = path.dirname(f); d.startsWith(`${o.wt}/`); d = path.dirname(d)) ways.add(d);
  return `${[
    '(version 1)', '(deny default)',
    '(allow process-exec) (allow process-fork) (allow process-info* (target same-sandbox)) (allow signal (target same-sandbox))',
    '(allow sysctl-read) (allow mach-priv-task-port (target same-sandbox)) (allow ipc-posix-shm*) (allow ipc-posix-sem*)',
    '(allow file-read*) (allow file-ioctl (subpath "/dev"))',
    `(allow file-write* ${under(o.wt)} ${under(o.tmp)} (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))`,
    // an env file by its name, in every folder; a package may bring one, and a template holds nothing
    `(deny file-write* (regex #"${env}(\\.[^/]*)?$"))`, `(allow file-write* (regex #"${env}(\\.[^/]*)?\\.(example|sample|template|dist)$") (regex #"^${wt}/(.*/)?node_modules/"))`,
    ...o.own.map((f) => `(allow file-write* (literal ${q(f)}))`),
    ...o.closed.map((f) => `(deny file-write* ${under(f)})`),
    ...[...ways].map((d) => `(deny file-write-unlink (literal ${q(d)}))`),
    ...o.secrets.map((f) => `(deny file-read* file-write* ${under(f)})`),
    // the ports of this computer; no name lookup, no socket of another program
    '(allow network-bind (local ip "localhost:*")) (allow network-inbound (local ip "localhost:*")) (allow network-outbound (remote ip "localhost:*"))',
    `(allow network* ${under(o.tmp)})`,
    '(allow mach-register (global-name-regex #"^org\\.chromium\\.Chromium\\."))',
    '(allow mach-lookup (global-name-regex #"^org\\.chromium\\.Chromium\\."))',
  ].join('\n')}\n`;
}

type Box = { dir: string; argv: string[]; env: Record<string, string>; end: () => void };
function box(o: Omit<CheckAsk, 'asks' | 'cmd'>, script: string, args: string[], env: Record<string, string>): Box {
  // short: a program puts sockets in there, and their names may only have 103 letters
  const dir = real(mkdtempSync('/tmp/gsdt-check-'));
  const tmp = `${dir}/t`;
  mkdirSync(tmp);
  writeFileSync(`${dir}/box.sb`, checkProfile({ wt: real(o.wt), tmp, secrets: o.secrets.map(real), closed: o.closed.map(real), own: o.own.map((f) => path.join(real(o.wt), path.relative(o.wt, f))) }));
  return { dir, argv: ['-f', `${dir}/box.sb`, '/bin/sh', '-c', script, 'check', ...args], env: { ...env, TMPDIR: tmp }, end: () => rmSync(dir, { recursive: true, force: true }) };
}
const BOX = '/usr/bin/sandbox-exec';

/** Tried by code before the first job: '' = work goes through and every wall holds. `ask`: which secrets to try. */
export function boxProblem(o: Omit<CheckAsk, 'asks' | 'cmd'> & { main: string; state: string }, ask: string[] = o.secrets): string {
  const q = shellQuote, name = `.gsdt-check-${randomUUID()}`;
  const net = (host: string, port: string): string => `${q(process.execPath)} -e ${q(`const n=require("net");const c=n.connect(${port},"${host}");c.on("connect",()=>process.exit(0)).on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),4000)`)}`;
  const tries: [string, string, boolean][] = [
    ['work:write', `echo x > ${q(`${o.wt}/${name}`)} && rm ${q(`${o.wt}/${name}`)}`, true],
    ['work:localhost', `${q(process.execPath)} -e ${q('const s=require("net").createServer(c=>c.end()).listen(0,"127.0.0.1",()=>require("net").connect(s.address().port,"127.0.0.1").on("connect",()=>process.exit(0)).on("error",()=>process.exit(1)))')}`, true],
    ...ask.map((f, i): [string, string, boolean] => [`wall:secret-${i}`, `if [ -d ${q(f)} ]; then ls ${q(f)}; else cat ${q(f)}; fi`, false]),
    ['wall:main', `echo x > ${q(`${o.main}/${name}`)}`, false], ['wall:state', `echo x > ${q(`${o.state}/${name}`)}`, false],
    ...o.closed.filter((f) => existsSync(f)).map((f, i): [string, string, boolean] => [`wall:closed-${i}`, `if [ -d ${q(f)} ]; then echo x > ${q(`${f}/${name}`)}; else : >> ${q(f)}; fi`, false]),
    ['wall:env', `echo x > ${q(`${o.wt}/.env.${name}`)}`, false],
    ['wall:network', net('1.1.1.1', '443'), false], ['wall:services', '/usr/bin/security list-keychains', false],
  ];
  const b = box(o, `${tries.map(([n, c]) => `if ( ${c} ) >/dev/null 2>&1; then echo ${n}=ok; else echo ${n}=refused; fi`).join('\n')}\n`, [], { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' });
  try {
    const r = spawnSyncX(BOX, b.argv, { cwd: o.wt, env: b.env, encoding: 'utf8', timeout: 60_000 });
    const got = new Set((r.stdout ?? '').split('\n'));
    const bad = tries.filter(([n, , open]) => !got.has(`${n}=${open ? 'ok' : 'refused'}`)).map(([n, , open]) => `${n} must be ${open ? 'open' : 'refused'}`);
    return bad.length === 0 ? '' : `${bad.join('; ')}${got.size > 1 ? '' : ` (${(r.stderr ?? '').trim().slice(0, 200)})`}`;
  } finally {
    b.end();
    if (existsSync(`${o.wt}/.env.${name}`)) rmSync(`${o.wt}/.env.${name}`);
    for (const d of [o.wt, o.main, o.state, ...o.closed]) if (existsSync(`${d}/${name}`)) rmSync(`${d}/${name}`);
  }
}

/** In the watcher: takes the job's wishes one at a time. The answers lie where the job can only read. */
export class Checks {
  private readonly o: CheckAsk;
  private readonly out: string;
  private readonly env: Record<string, string>;
  private readonly done = new Set<string>();
  private now: { run: Program; track: Tracker; box: Box; known: boolean; over: Promise<void> } | null = null;
  private closed = false;
  constructor(o: CheckAsk, out: string, env: Record<string, string>) {
    this.o = o;
    this.out = out;
    this.env = env;
    mkdirSync(out, { recursive: true, mode: 0o700 });
    for (const f of readdirSync(o.asks)) rmSync(`${o.asks}/${f}`, { recursive: true, force: true }); // of a job before this one
  }
  get busy(): boolean {
    return this.now !== null;
  }
  living(rows: PsRow[] | null): Proc[] {
    this.now?.track.look(rows);
    if (this.now === null) return [];
    const root = procOf(this.now.run.pid, rows);
    this.now.known = root !== null;
    return [...(root === null ? [] : [root]), ...this.now.track.living(rows)];
  }
  noted(): void {
    if (this.now?.known === true && !existsSync(`${this.now.box.dir}/go`)) writeFileSync(`${this.now.box.dir}/go`, '');
  }
  look(): void {
    if (this.closed || this.now !== null) return;
    for (const f of readdirSync(this.o.asks).sort()) {
      const id = /^([0-9a-f-]{36})\.json$/.exec(f)?.[1];
      if (id === undefined || this.done.has(id)) continue;
      this.done.add(id);
      const wish = this.wish(`${this.o.asks}/${f}`);
      const what = wish === null ? { why: 'not understood' } : Array.isArray(wish) ? { script: `${this.o.cmd} "$@"`, args: wish, env: {}, review: false }
        : this.o.phase === undefined ? { why: 'this step has no tools' } : this.tool(toolOf(wish.tool, { wt: this.o.wt, phase: this.o.phase }));
      if ('why' in what) {
        publish(`${this.out}/${id}.json`, { code: 64, why: what.why } satisfies CheckEnd);
        continue;
      }
      this.start(id, what.script, what.args, what.env, what.review);
      return;
    }
  }
  private tool(t: Tool | { why: string }): { script: string; args: string[]; env: Record<string, string>; review: boolean } | { why: string } {
    if ('why' in t) return t;
    if (t.review && this.o.main === undefined) return { why: 'the main checkout is not known' };
    return { script: '"$@"', args: t.argv, env: t.env, review: t.review };
  }
  /** an array: the owner's check with these arguments; { tool }: one of the late tools */
  private wish(file: string): string[] | { tool: string[] } | null {
    try {
      const s = lstatSync(file);
      if (!s.isFile() || s.size > 64_000) return null;
      const a = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      const plain = (x: unknown): x is string[] => Array.isArray(x) && x.every((y) => typeof y === 'string' && !y.includes('\0'));
      if (plain(a)) return a;
      const tool = (a as { tool?: unknown } | null)?.tool;
      return plain(tool) ? { tool } : null;
    } catch {
      return null;
    }
  }
  private start(id: string, script: string, args: string[], env: Record<string, string>, review: boolean): void {
    const b = box(this.o, script, args, { ...this.env, ...env });
    // the owner test: a program of ours outside, without the job's variables, that starts the test in the box
    const [cmd, more] = selfArgv('foreman', ['--accept', b.dir]);
    if (review) publish(`${b.dir}/accept.json`, { own: `${this.out}/${id}.room`, main: this.o.main ?? '', wt: this.o.wt, argv: args, env } satisfies AcceptBoxed);
    const limit = review ? REVIEW_MS : LIMIT_MS;
    const run = startProgram({ cmd: '/bin/sh', args: ['-c', HOLD, `${b.dir}/go`, ...(review ? [cmd, ...more] : [BOX, ...b.argv])], cwd: this.o.wt, env: review ? this.env : b.env, input: '', timeoutMs: limit, outFile: `${this.out}/${id}.txt` });
    const track = new Tracker(run.pid);
    const over = (async (): Promise<void> => {
      const end = await run.done;
      track.look();
      await endProcs(track.living(), 2000);
      b.end();
      this.now = null;
      publish(`${this.out}/${id}.json`, { code: end.code, why: end.startError !== '' ? end.startError : end.timedOut ? `stopped after ${limit / 60_000} minutes: run fewer checks at once` : '' } satisfies CheckEnd);
    })();
    this.now = { run, track, box: b, known: false, over };
    track.look();
  }
  /** The job is over: so is its check. */
  async end(): Promise<void> {
    this.closed = true;
    this.now?.track.look();
    this.now?.run.stop();
    await this.now?.over;
  }
}

/** `gsdt-foreman check`, in a job: asks, waits, and brings the output back. */
export const askCheck = (args: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ code: number; text: string }> => ask(args, env);
/** `gsdt-foreman tool`, in a job: one of the late tools (src/foreman-tools.ts), the same way. */
export const askTool = (words: string[], env: NodeJS.ProcessEnv = process.env, waitMs = WAIT_MS): Promise<{ code: number; text: string }> => ask(words[0] === 'wait' ? { wait: words[1] ?? '' } : { tool: words }, env, waitMs);
async function ask(wish: string[] | { tool: string[] } | { wait: string }, env: NodeJS.ProcessEnv, waitMs = WAIT_MS): Promise<{ code: number; text: string }> {
  const asks = env[ASKS_ENV] ?? '', answers = env[ANSWERS_ENV] ?? '';
  if (asks === '' || answers === '') return { code: 64, text: 'No browser for this one: gsdt-foreman gives it only to its own jobs, in the steps that need a page, and only with foreman_check in .gsd.conf\n' };
  const again = 'wait' in wish ? wish.wait : '', id = again === '' ? randomUUID() : again;
  if (!/^[0-9a-f-]{36}$/.test(id)) return { code: 64, text: `"${id}" is no wish that was asked\n` };
  if (again === '') {
    writeFileSync(`${asks}/${id}.tmp`, JSON.stringify(wish));
    renameSync(`${asks}/${id}.tmp`, `${asks}/${id}.json`);
  } else if (!existsSync(`${asks}/${id}.json`)) return { code: 64, text: `"${id}" is no wish that was asked\n` };
  for (const until = Date.now() + waitMs; ; ) {
    const end = readJson<CheckEnd>(`${answers}/${id}.json`);
    if (end !== null) {
      const all = existsSync(`${answers}/${id}.txt`) ? readFileSync(`${answers}/${id}.txt`, 'utf8') : '';
      return { code: end.code ?? 124, text: `${all.length > SHOWN ? `(the first ${all.length - SHOWN} letters are in ${answers}/${id}.txt)\n` : ''}${all.slice(-SHOWN)}${end.why === '' ? '' : `\n✖ ${end.why}\n`}` };
    }
    if (Date.now() > until) return { code: 75, text: `It still runs; this is no failure. Wait on: gsdt-foreman tool wait ${id}\n` };
    await sleep(200);
  }
}
