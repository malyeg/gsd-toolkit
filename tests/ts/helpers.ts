// Shared by the suites: a clean env (no host GSD_/CLAUDE_/CODEX_ settings), throwaway
// repos under os.tmpdir().
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const PKG = path.resolve(import.meta.dirname, '..', '..');

// Keep the host's settings out of both sides.
for (const k of Object.keys(process.env)) {
  if (/^(GSD_|CLAUDE_|CODEX_)/.test(k)) delete process.env[k];
}
process.env.GSD_NO_UPDATE_CHECK = '1';
// the agent this session runs in is pinned to 'not known': a run inside Claude Code (CLAUDECODE set) or Codex gives the same results as CI
process.env.GSD_SESSION_PROVIDER = '';
// One locale for both sides: UTF-8 characters (bash counts é as one letter),
// C collation. GNU sed/grep read a range like [a-z] by the locale's collation,
// so under en_US.UTF-8 on Linux é falls inside [a-z] and the old code keeps it
// in slugs and ticket ids; BSD (macOS) reads ranges as ASCII, which is what the
// old code means and what the new code does. LC_ALL would override
// LC_COLLATE, so it is unset. Files that build their own env use LOCALE_ENV.
export const LOCALE_ENV = { LANG: 'en_US.UTF-8', LC_CTYPE: 'en_US.UTF-8', LC_COLLATE: 'C' } as const;
delete process.env.LC_ALL;
Object.assign(process.env, LOCALE_ENV);

// awk's length(): BSD awk (macOS) and mawk count bytes; gawk under a UTF-8
// locale counts characters. The port counts bytes (docs/ts-port-progress.md,
// gsd_listing_size). Where awk is gawk (GitHub's ubuntu runner), AWK_DIR holds
// an `awk` that runs it with -b (--characters-as-bytes); it goes first on PATH.
// Files that build their own PATH add it themselves.
export const AWK_DIR: string | null = (() => {
  const real = spawnSync('sh', ['-c', 'command -v awk'], { encoding: 'utf8' }).stdout.trim();
  if (!real || !/^GNU Awk/.test(spawnSync(real, ['--version'], { encoding: 'utf8' }).stdout ?? '')) return null;
  const dir = mkdtempSync(path.join(tmpdir(), 'gsd-awk-'));
  writeFileSync(path.join(dir, 'awk'), `#!/bin/sh\nexec '${real}' -b "$@"\n`, { mode: 0o755 });
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  return dir;
})();
if (AWK_DIR) process.env.PATH = `${AWK_DIR}:${process.env.PATH}`;

// Git: no host config, but the global ignore the goldens were made with (Claude Code
// keeps .claude/settings.local.json out of every repo that way). One dir for the run.
const GIT_HOME = mkdtempSync(path.join(tmpdir(), 'gsd-gitcfg-'));
writeFileSync(path.join(GIT_HOME, 'ignore'), '**/.claude/settings.local.json\n');
writeFileSync(path.join(GIT_HOME, 'config'), `[core]\n\texcludesfile = ${path.join(GIT_HOME, 'ignore').replace(/\\/g, '/')}\n`);
process.on('exit', () => rmSync(GIT_HOME, { recursive: true, force: true }));
process.env.GIT_CONFIG_GLOBAL = path.join(GIT_HOME, 'config');
process.env.GIT_CONFIG_NOSYSTEM = '1';

/** What `$( … )` would capture. */
export const chomp = (s: string): string => s.replace(/\n+$/, '');

/** Set env vars (undefined = unset) while fn runs, so bash and TS see the same. */
export function withEnv<T>(env: Record<string, string | undefined>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const roots: string[] = [];
export function tmp(): string {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsd-p1-')));
  roots.push(d);
  return d;
}
process.on('exit', () => {
  for (const d of roots) rmSync(d, { recursive: true, force: true });
});

export function sh(cwd: string, cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  return r.stdout ?? '';
}

/** A repo on branch `develop` with one commit (the way the bash suites make them). */
export function repo(dir: string = path.join(tmp(), 'r'), conf?: string): string {
  mkdirSync(dir, { recursive: true });
  sh(dir, 'git', ['init', '-q', '-b', 'develop']);
  sh(dir, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init']);
  if (conf !== undefined) writeFileSync(path.join(dir, '.gsd.conf'), conf);
  return dir;
}

export function write(file: string, content: string, mode?: number): string {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  if (mode !== undefined) chmodSync(file, mode);
  return file;
}

/**
 * `text` with the folder `dir` replaced by `token`, in every spelling a program may print it in. POSIX: as is.
 * Windows: native and `/`, JSON-escaped, 8.3 (RUNNER~1) and long names; the path after the token then uses `/`.
 */
export function subst(text: string, dir: string, token: string): string {
  if (process.platform !== 'win32') return text.split(dir).join(token);
  const forms = new Set<string>();
  let real = dir;
  try {
    real = realpathSync.native(dir);
  } catch {
    /* not there (yet): its own spelling only */
  }
  for (const d of [dir, real]) {
    for (const x of [d, d.replace(/\\/g, '/')]) {
      forms.add(x.replace(/\\/g, '\\\\'));
      forms.add(x);
    }
  }
  let t = text;
  for (const f of [...forms].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), token);
  }
  const tk = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return t.replace(new RegExp(`(${tk})((?:\\\\\\\\|\\\\(?![nrt](?:["\\\\\\s]|$)))(?:(?!\\\\[nrt](?:["\\\\\\s]|$))[^\\s"'\`<>|*?]| (?=[^\\s\\\\/"']*[\\\\/]))*)`, 'g'), (_m, p: string, rest: string) =>
    p + (rest.includes('\\\\') ? rest.replaceAll('\\\\', '/') : rest.replaceAll('\\', '/')),
  );
}
