// tools/land.sh and tools/release.sh (maintainers only): land a worktree's HEAD on main with a
// fast-forward push and bring the primary checkout up to date. Everything runs in throwaway repos.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

const PKG = path.resolve(import.meta.dirname, '..', '..');
const LAND = path.join(PKG, 'tools', 'land.sh');
const skip = process.platform === 'win32' ? 'maintainers\' bash tool' : false;

const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-land-'))); // git names worktrees by their real path
const env: NodeJS.ProcessEnv = {
  ...process.env,
  HOME: root,
  XDG_CONFIG_HOME: path.join(root, '.config'),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig-none'),
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  npm_config_cache: path.join(root, '.npm'),
  npm_config_update_notifier: 'false',
  LC_ALL: 'en_US.UTF-8',
};
for (const k of Object.keys(env)) if (k.startsWith('GIT_DIR') || k === 'GIT_WORK_TREE' || k === 'GIT_INDEX_FILE') delete env[k];

const git = (cwd: string, ...args: string[]): string => {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} in ${cwd}: ${r.stderr}`);
  return r.stdout.trim();
};
const run = (cmd: string, args: string[], cwd: string) => {
  const r = spawnSync('bash', [cmd, ...args], { cwd, env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const commit = (cwd: string, file: string, text: string, msg: string): string => {
  writeFileSync(path.join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-qm', msg);
  return git(cwd, 'rev-parse', 'HEAD');
};

let n = 0;
/** origin (bare) + primary clone on main + a linked worktree on a task branch at origin/main. */
function setup(extra?: (primary: string) => void) {
  const dir = path.join(root, `r${++n}`);
  mkdirSync(dir);
  const origin = path.join(dir, 'origin.git');
  const primary = path.join(dir, 'primary');
  const wt = path.join(dir, 'wt');
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'clone', '-q', origin, primary);
  git(primary, 'checkout', '-q', '-b', 'main');
  commit(primary, 'shared.txt', 'one\n', 'first');
  commit(primary, 'other.txt', 'other\n', 'second');
  extra?.(primary);
  git(primary, 'push', '-q', '-u', 'origin', 'main');
  git(primary, 'worktree', 'add', '-q', '--no-track', '-b', 'task/x', wt, 'origin/main');
  const originMain = () => git(origin, 'rev-parse', 'main');
  return { dir, origin, primary, wt, originMain };
}

describe('tools/land.sh', { skip }, () => {
  it('a. lands the worktree HEAD on main and fast-forwards the primary checkout', () => {
    const r = setup();
    const sha = commit(r.wt, 'shared.txt', 'two\n', 'change');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(r.originMain(), sha);
    assert.equal(git(r.primary, 'rev-parse', 'main'), sha);
    assert.equal(readFileSync(path.join(r.primary, 'shared.txt'), 'utf8'), 'two\n');
    assert.equal(git(r.primary, 'status', '--porcelain'), '');
    assert.match(res.out, /✔ primary checkout is at [0-9a-f]{7}/);
  });

  it('b. leaves the primary checkout untouched when its own edit is in the way', () => {
    const r = setup();
    const before = git(r.primary, 'rev-parse', 'main');
    writeFileSync(path.join(r.primary, 'shared.txt'), 'mine\n');
    const sha = commit(r.wt, 'shared.txt', 'two\n', 'change');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(r.originMain(), sha);
    assert.equal(git(r.primary, 'rev-parse', 'main'), before);
    assert.equal(readFileSync(path.join(r.primary, 'shared.txt'), 'utf8'), 'mine\n');
    assert.match(res.err, /⚠ the primary checkout stays behind origin\/main/);
    assert.ok(res.err.includes(`git -C "${r.primary}" merge --ff-only origin/main`), res.err);
  });

  it('c. fast-forwards past an unrelated uncommitted edit and keeps it', () => {
    const r = setup();
    writeFileSync(path.join(r.primary, 'other.txt'), 'mine\n');
    const sha = commit(r.wt, 'shared.txt', 'two\n', 'change');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(git(r.primary, 'rev-parse', 'main'), sha);
    assert.equal(readFileSync(path.join(r.primary, 'other.txt'), 'utf8'), 'mine\n');
    assert.equal(readFileSync(path.join(r.primary, 'shared.txt'), 'utf8'), 'two\n');
  });

  it('d. refuses when origin/main moved on and the worktree lacks it', () => {
    const r = setup();
    const other = path.join(r.dir, 'other');
    git(r.dir, 'clone', '-q', r.origin, other);
    const theirs = commit(other, 'other.txt', 'theirs\n', 'theirs');
    git(other, 'push', '-q', 'origin', 'main');
    commit(r.wt, 'shared.txt', 'two\n', 'change');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 1, res.err + res.out);
    assert.equal(r.originMain(), theirs);
    assert.match(res.err, /^land: .*integrate origin\/main/m);
  });

  it('e. refuses a dirty worktree and pushes nothing', () => {
    const r = setup();
    const before = r.originMain();
    commit(r.wt, 'shared.txt', 'two\n', 'change');
    writeFileSync(path.join(r.wt, 'other.txt'), 'dirty\n');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 1, res.err + res.out);
    assert.equal(r.originMain(), before);
    assert.match(res.err, /^land: .*uncommitted/m);
  });

  it('f. with nothing to push, still brings the primary checkout up to date', () => {
    const r = setup();
    // another clone lands a commit; the worktree then catches up with origin/main
    const other = path.join(r.dir, 'other');
    git(r.dir, 'clone', '-q', r.origin, other);
    const theirs = commit(other, 'shared.txt', 'theirs\n', 'theirs');
    git(other, 'push', '-q', 'origin', 'main');
    git(r.wt, 'fetch', '-q', 'origin', 'main');
    git(r.wt, 'merge', '-q', '--ff-only', 'origin/main');
    git(r.primary, 'update-ref', 'refs/remotes/origin/main', git(r.primary, 'rev-parse', 'main')); // stale view
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(r.originMain(), theirs);
    assert.match(res.out, /nothing to push/);
    assert.equal(git(r.primary, 'rev-parse', 'main'), theirs);
    assert.equal(readFileSync(path.join(r.primary, 'shared.txt'), 'utf8'), 'theirs\n');
  });

  it('g. warns and leaves the primary checkout alone when it is on another branch', () => {
    const r = setup();
    git(r.primary, 'checkout', '-q', '-b', 'side');
    const before = git(r.primary, 'rev-parse', 'main');
    const sha = commit(r.wt, 'shared.txt', 'two\n', 'change');
    const res = run(LAND, [], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(r.originMain(), sha);
    assert.equal(git(r.primary, 'rev-parse', 'main'), before);
    assert.equal(git(r.primary, 'branch', '--show-current'), 'side');
    assert.match(res.err, /⚠ the primary checkout stays behind origin\/main: it is on side/);
  });

  it('h. release.sh --push runs from a linked worktree and lands through land.sh', () => {
    const r = setup((primary) => {
      mkdirSync(path.join(primary, 'tools'));
      for (const f of ['release.sh', 'land.sh']) {
        copyFileSync(path.join(PKG, 'tools', f), path.join(primary, 'tools', f));
        chmodSync(path.join(primary, 'tools', f), 0o755);
      }
      writeFileSync(path.join(primary, 'VERSION'), '0.1.0\n');
      writeFileSync(path.join(primary, 'package.json'), '{\n  "name": "fixture",\n  "version": "0.1.0",\n  "private": true\n}\n');
      writeFileSync(path.join(primary, 'CHANGELOG.md'), '# Changelog\n\n## 0.2.0\n\n- a change\n');
      git(primary, 'add', '-A');
      git(primary, 'commit', '-qm', 'tools and fixtures');
    });
    const res = run(path.join(r.wt, 'tools', 'release.sh'), ['0.2.0', '--push'], r.wt);
    assert.equal(res.code, 0, res.err + res.out);
    assert.equal(git(r.origin, 'log', '-1', '--format=%s', 'main'), 'release v0.2.0');
    assert.equal(git(r.primary, 'rev-parse', 'main'), r.originMain());
    assert.equal(readFileSync(path.join(r.primary, 'VERSION'), 'utf8'), '0.2.0\n');
    assert.match(res.out, /✔ pushed — watch: gh run list --workflow release\.yml/);
  });

  it('i. an unknown argument is a usage error', () => {
    const r = setup();
    const res = run(LAND, ['--bogus'], r.wt);
    assert.equal(res.code, 64);
    assert.match(res.err, /usage/i);
    const help = run(LAND, ['--help'], r.wt);
    assert.equal(help.code, 0);
    assert.match(help.out, /usage/i);
  });
});
