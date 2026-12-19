import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { canonicalBlock, providerEntryBlock } from '../../src/provider.ts';

function fixture(t: TestContext, claude?: string, agents?: string) {
  const home = mkdtempSync(path.join(tmpdir(), 'gsdt-instructions-'));
  t.after(() => rmSync(home, {recursive: true, force: true}));
  const repo = path.join(home, 'repo');
  mkdirSync(repo);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home,
    GIT_CONFIG_NOSYSTEM: '1', GSD_NO_UPDATE_CHECK: '1', GSD_NO_CORE: '1', GSD_PKG: path.resolve(import.meta.dirname, '../..') };
  const run = (cmd: string, args: string[]) => spawnSync(cmd, args, {cwd: repo, env, encoding: 'utf8'});
  function git(...args: string[]) {
    const r = run('git', args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }
  const cli = (name: string, ...args: string[]) => run(process.execPath, [path.join(env.GSD_PKG, 'src/launch.mjs'), name, ...args]);
  const migrate = (...args: string[]) => cli('migrate', '--instructions', ...args);
  const file = (name: string) => path.join(repo, name);
  const read = (name: string) => readFileSync(file(name), 'utf8');
  const write = (name: string, content: string) => writeFileSync(file(name), content);
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  mkdirSync(file('.gsd'));
  write('.gsd.conf', 'providers = claude,codex\n');
  write('.gsd/INSTRUCTIONS.md', canonicalBlock('claude,codex', 'claude', 'main', 'repo-worktrees'));
  if (claude !== undefined) write('CLAUDE.md', claude);
  if (agents !== undefined) write('AGENTS.md', agents);
  function commit() {
    git('add', '.');
    git('-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'fixture');
  }
  commit();
  return {home, repo, git, cli, migrate, file, read, write, commit};
}

test('concise instruction summaries keep file contents in the verbose preview only', t => {
  const f = fixture(t, 'Shared project details\n');
  const preview = f.migrate();
  assert.equal(preview.status, 1);
  assert.match(preview.stdout, /^Ready.*CLAUDE.md.*AGENTS.md/);
  assert.match(preview.stdout, /--verbose/);
  assert.match(preview.stdout, /gsdt-migrate --instructions --apply/);
  assert.doesNotMatch(preview.stdout, /Shared project details|provider:start/);
  assert.match(f.migrate('--verbose').stdout, /Shared project details/);
  assert.equal(f.git('status', '--porcelain'), '');
  const applied = f.migrate('--apply');
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(applied.stdout, /^Migrated .*AGENTS.md.*unstaged.*\n$/);
  assert.match(f.migrate().stdout, /^No project CLAUDE.md to migrate\.\n$/);
});

test('verbose mode requires a read-only single checkout instruction preview', t => {
  const f = fixture(t, 'Project policy');
  assert.match(f.cli('migrate', '--help').stdout, /--verbose/);
  for (const args of [[], ['--instructions', '--apply'], ['--instructions', '--all-worktrees'], ['--instructions', '--check']]) {
    const r = f.cli('migrate', '--verbose', ...args);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--verbose/);
  }
  assert.equal(f.git('status', '--porcelain'), '');
});

test('concise blocker comes first and never prints private rules or suggests apply', t => {
  const f = fixture(t);
  f.git('switch', '-qc', 'phase-3');
  f.write('AGENTS.md', 'Branch rule');
  f.commit();
  f.git('switch', '-q', 'main');
  f.write('CLAUDE.md', 'Private policy');
  const preview = f.migrate();
  assert.match(preview.stdout, /^Blocked: CLAUDE.md is untracked/);
  assert.doesNotMatch(preview.stdout, /Private policy|Branch rule|--apply|provider:start/);
  const apply = f.migrate('--apply');
  assert.equal(apply.status, 2);
  assert.equal(apply.stdout, '');
  assert.match(apply.stderr, /CLAUDE.md is untracked/);
  assert.equal(f.read('CLAUDE.md'), 'Private policy');
});

const backups = (dir: string) => readdirSync(dir).filter(name => name.startsWith('gsdt-instructions-'));
for (const ignored of [false, true]) {
  test('generated adapter automatic backup for ' + (ignored ? 'ignored nested file' : 'untracked legacy root'), t => {
    const f = fixture(t);
    mkdirSync(f.file('.claude'));
    const plain = ignored ? 'CLAUDE.md' : '.claude/CLAUDE.md';
    const generated = ignored ? '.claude/CLAUDE.md' : 'CLAUDE.md';
    f.write(plain, 'Project policy\n');
    if (ignored) f.write('.gitignore', '.claude/\n');
    f.commit();
    const block = providerEntryBlock('claude');
    const original = ignored ? block.replaceAll('\n', '\r\n') : '\n' + block.replace(
      /Use the .*?\nIf the .*?\nContinue .*?\n/,
      'Use the `gsdt-flow` skill when it is available; otherwise run\n`gsdt-flow-next <N>` and follow each printed action.\n');
    f.write(generated, original);
    const dir = f.git('rev-parse', '--absolute-git-dir').trim();
    const preview = f.migrate();
    assert.equal(preview.status, 1, preview.stderr);
    assert.match(preview.stdout, /back up.*CLAUDE\.md/i);
    assert.match(preview.stdout, /--apply/);
    assert.doesNotMatch(preview.stdout, /Blocked|Project policy|provider:start/);
    assert.deepEqual(backups(dir), []);
    assert.equal(f.read(generated), original);
    const applied = f.migrate('--apply');
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(backups(dir).length, 1);
    const backup = path.join(dir, backups(dir)[0]!, generated);
    assert.equal(readFileSync(backup, 'utf8'), original);
    assert.ok(applied.stdout.replaceAll('\\', '/').includes(backup.replaceAll('\\', '/')));
    assert.equal(existsSync(f.file(generated)), false);
    assert.equal(existsSync(f.file(plain)), false);
    assert.equal(f.read('AGENTS.md'), 'Project policy\n\n' + providerEntryBlock('claude,codex'));
    assert.equal(f.git('diff', '--cached', '--name-only'), '');
    assert.equal(f.migrate('--apply').status, 0);
    assert.equal(backups(dir).length, 1);
  });
}

test('generated backup refuses edited blocks, other blockers and incomplete setup', t => {
  const f = fixture(t, undefined, 'Shared');
  const block = providerEntryBlock('claude');
  for (const text of [block + 'Personal', block.replace('Read and follow', 'Private rule'), block]) {
    f.write('CLAUDE.md', text);
    if (text === block) f.write('AGENTS.md', 'Local edit');
    const r = f.migrate('--apply');
    assert.equal(r.status, 2);
    assert.equal(f.read('CLAUDE.md'), text);
    assert.deepEqual(backups(f.file('.git')), []);
  }
  f.write('AGENTS.md', 'Shared');
  rmSync(f.file('.gsd/INSTRUCTIONS.md'));
  assert.equal(f.migrate('--apply').status, 2);
  assert.equal(f.read('CLAUDE.md'), block);
});

test('generated legacy file can migrate in a linked checkout without touching main', t => {
  const f = fixture(t, 'Project rules');
  const dir = path.join(f.home, 'work tree');
  f.git('worktree', 'add', '-qb', 'instructions', dir);
  mkdirSync(path.join(dir, '.claude'));
  writeFileSync(path.join(dir, '.claude/CLAUDE.md'), providerEntryBlock('claude'));
  const preview = f.migrate('--repo', dir);
  assert.match(preview.stdout, /--apply --repo .*work\\ tree/);
  const r = f.migrate('--repo', dir, '--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(backups(f.git('-C', dir, 'rev-parse', '--absolute-git-dir').trim()).length, 1);
  assert.deepEqual(backups(f.file('.git')), []);
  assert.equal(f.git('status', '--porcelain'), '');
});

test('doctor identifies a legacy split, and local files that shadow AGENTS.md', t => {
  const f = fixture(t, 'My rules\n' + providerEntryBlock('claude'), providerEntryBlock('codex'));
  const doctor = () => JSON.parse(f.cli('doctor', '--json').stdout);
  assert.match(JSON.stringify(doctor().findings), /T095.*gsdt-migrate --instructions/);
  f.write('CLAUDE.local.md', 'local');
  assert.match(JSON.stringify(doctor().warnings), /T096.*CLAUDE.local.md/);
});

test('preview and apply preserve both policies, replace both blocks once and leave the index alone', t => {
  const f = fixture(t, 'Claude café\r\n' + providerEntryBlock('claude').replaceAll('\n', '\r\n') + 'tail', 'Codex\r\n' + providerEntryBlock('codex').replaceAll('\n', '\r\n'));
  const preview = f.migrate('--verbose');
  assert.equal(preview.status, 1, preview.stderr);
  assert.match(preview.stdout, /Codex[\s\S]*Claude café[\s\S]*tail/);
  assert.equal(f.git('status', '--porcelain'), '');
  const apply = f.migrate('--apply');
  assert.equal(apply.status, 0, apply.stderr);
  const shared = f.read('AGENTS.md');
  assert.ok(preview.stdout.includes(shared));
  assert.doesNotMatch(shared, /(?<!\r)\n/);
  assert.equal(shared.match(/provider:start/g)?.length, 1);
  assert.match(shared, /claude,codex adapter/);
  assert.equal(existsSync(f.file('CLAUDE.md')), false);
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  assert.equal(f.migrate().status, 0);
  assert.equal(f.migrate('--apply').status, 0);
  assert.equal(f.read('AGENTS.md'), shared);
});

test('Claude-only migration creates AGENTS.md in the selected worktree', t => {
  const f = fixture(t, 'Policy\n' + providerEntryBlock('claude'));
  f.write('.gsd.conf', 'providers = claude\n');
  f.commit();
  const wt = path.join(f.repo, '../other');
  f.git('worktree', 'add', '-qb', 'other', wt);
  const r = f.migrate('--apply', '--repo', wt);
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(path.join(wt, 'AGENTS.md'), 'utf8'), /Policy[\s\S]*claude adapter/);
  assert.equal(existsSync(path.join(wt, 'CLAUDE.md')), false);
  assert.equal(f.git('status', '--porcelain'), '');
});

test('setup stops until migration removes the import and identical text', t => {
  const f = fixture(t, '@AGENTS.md\nSame rule\n', 'Same rule\n');
  const init = () => f.cli('init', '--no-launch', '--no-commit');
  assert.match(init().stderr, /gsdt-migrate --instructions/);
  assert.equal(f.git('status', '--porcelain'), '');
  const r = f.migrate('--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(init().status, 0);
  assert.doesNotMatch(f.read('AGENTS.md'), /@AGENTS.md/);
  assert.equal(f.read('AGENTS.md').match(/Same rule/g)?.length, 1);
});

for (const [reason, text, pattern] of [
  ['malformed', '<!-- gsd-toolkit:provider:start -->\n', /marker/],
  ['recursive import', 'See @AGENTS.md for more', /import/],
  ['too large', 'x'.repeat(32768), /32 KiB/],
  ['dirty', 'abc', /uncommitted/],
  ['untracked', 'abc', /tracked/],
  ['symlink', 'abc', /symlink/],
] as const) {
  test('migration refuses ' + reason + ' without writes', {skip: reason === 'symlink' && process.platform === 'win32'}, t => {
    const f = fixture(t, text, 'keep');
    if (reason === 'dirty') f.write('CLAUDE.md', 'changed');
    if (reason === 'untracked') f.git('rm', '--cached', 'CLAUDE.md');
    if (reason === 'symlink') {
      rmSync(f.file('CLAUDE.md'));
      symlinkSync('AGENTS.md', f.file('CLAUDE.md'));
    }
    const before = f.read('CLAUDE.md');
    const r = f.migrate('--apply');
    assert.equal(r.status, 2);
    assert.match(r.stderr, pattern);
    assert.equal(f.read('CLAUDE.md'), before);
    assert.equal(f.read('AGENTS.md'), 'keep');
  });
}

test('migration refuses a reverse import before writing', t => {
  const f = fixture(t, 'Local policy', '@CLAUDE.md\n');
  const result = f.migrate('--apply');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /import/);
  assert.equal(f.git('status', '--porcelain'), '');
});

test('migration preserves Markdown examples containing an import or a Setext heading', t => {
  const sample = 'How to configure Claude\n=======\n\n```md\n@AGENTS.md\n```\n';
  const f = fixture(t, sample, 'Shared');
  const r = f.migrate('--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(f.read('AGENTS.md').includes(sample));
});

test('migration refuses changes hidden from git status', t => {
  const f = fixture(t, 'tracked', 'other');
  f.git('update-index', '--assume-unchanged', 'CLAUDE.md');
  f.write('CLAUDE.md', 'private edits');
  const r = f.migrate('--apply');
  assert.equal(r.status, 2, r.stdout);
  assert.equal(f.read('CLAUDE.md'), 'private edits');
  assert.equal(f.read('AGENTS.md'), 'other');
});

test('migration does not break an import from a local override', t => {
  const f = fixture(t, 'tracked', 'other');
  mkdirSync(f.file('.claude'));
  f.write('.claude/CLAUDE.md', '@../CLAUDE.md\n');
  const r = f.migrate('--apply');
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /\.claude\/CLAUDE.md/);
  assert.equal(f.read('CLAUDE.md'), 'tracked');
});

test('doctor reports an ancestor Claude override', t => {
  const f = fixture(t, undefined, providerEntryBlock('claude,codex'));
  f.write('../CLAUDE.md', 'personal');
  const d = JSON.parse(f.cli('doctor', '--json').stdout);
  assert.match(JSON.stringify(d.warnings), /T096.*CLAUDE.md/);
});

test('setup refuses a directory in the shared file location before writing', t => {
  const f = fixture(t);
  mkdirSync(f.file('AGENTS.md'));
  const result = f.cli('init', '--no-launch', '--no-commit');
  assert.notEqual(result.status, 0);
  assert.equal(f.git('status', '--porcelain'), '');
});

test('legacy command renames keep the original split until instruction migration', t => {
  const f = fixture(t, providerEntryBlock('claude'), providerEntryBlock('codex').replace('(codex adapter)', '').replaceAll('gsdt-rules', 'gsd-rules'));
  const r = f.cli('migrate', '--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(f.read('AGENTS.md'), providerEntryBlock('codex'));
});

test('setup blocks even when AGENTS.md links to CLAUDE.md', {skip: process.platform === 'win32'}, t => {
  const f = fixture(t, 'Local policy');
  symlinkSync('CLAUDE.md', f.file('AGENTS.md'));
  f.commit();
  assert.match(f.cli('init', '--no-launch').stderr, /gsdt-migrate --instructions/);
  assert.equal(f.git('status', '--porcelain'), '');
  const d = JSON.parse(f.cli('doctor', '--json').stdout);
  assert.match(JSON.stringify(d.findings), /T095/);
  assert.deepEqual(d.safe, []);
});

test('migration keeps distinct Markdown indentation in otherwise similar policies', t => {
  const f = fixture(t, '    code example\n', 'code example\n');
  const r = f.migrate('--apply');
  assert.equal(r.status, 0, r.stderr);
  assert.match(f.read('AGENTS.md'), /code example\n\n    code example\n/);
});

test('preview identifies the selected checkout and warns when Claude would skip AGENTS.md', t => {
  const f = fixture(t, 'Policy');
  f.write('CLAUDE.local.md', 'local');
  const preview = f.migrate('--repo', f.repo);
  assert.equal(preview.status, 1);
  assert.ok(preview.stdout.includes(f.git('rev-parse', '--show-toplevel').trim()));
  assert.match(preview.stdout, /CLAUDE.local.md.*AGENTS.md/);
  assert.equal(f.read('CLAUDE.md'), 'Policy');
});

test('an instruction preview cannot be combined with --check and --apply', t => {
  const f = fixture(t, 'Policy');
  const r = f.migrate('--check', '--apply');
  assert.equal(r.status, 2, r.stdout);
  assert.equal(f.read('CLAUDE.md'), 'Policy');
});

for (const cmd of ['start -p 1 --no-launch', 'flow-next 1', 'finish 1', 'batch task', 'wt-new --phase 1',
  'wt-finish 1', 'stack init', 'domain seed', 'ui design', 'reqs review 1', 'accept run 1', 'planning-repair',
  'list', 'doctor --fix --yes', 'rules']) {
  test(cmd + ' stops on an accidental CLAUDE.md before changing anything', t => {
    const f = fixture(t, undefined, 'shared');
    f.write('CLAUDE.md', '');
    const [name, ...args] = cmd.split(' ');
    const r = f.cli(name!, ...args);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /CLAUDE.md.*gsdt-migrate --instructions/);
    assert.equal(f.git('status', '--porcelain'), '?? CLAUDE.md\n');
  });
}

test('a case variant can be migrated and accidental recreation blocks again', t => {
  const f = fixture(t, undefined, 'shared');
  f.write('claude.md', 'policy');
  f.commit();
  assert.match(f.cli('start', '-p', '1', '--no-launch').stderr, /claude.md.*gsdt-migrate --instructions/i);
  assert.equal(f.migrate('--apply').status, 0);
  assert.match(f.read('AGENTS.md'), /policy/);
  assert.equal(existsSync(f.file('claude.md')), false);
  f.write('Claude.md', 'oops');
  assert.match(f.cli('init', '--no-launch').stderr, /gsdt-migrate --instructions/);
  assert.equal(f.cli('init', '--help').status, 0);
});

test('migration can clear the guard before setup when the canonical file is missing', t => {
  const f = fixture(t, 'policy\n' + providerEntryBlock('claude'));
  f.git('rm', '-q', '.gsd/INSTRUCTIONS.md');
  f.commit();
  assert.equal(f.migrate('--apply').status, 0);
  assert.equal(f.read('AGENTS.md'), 'policy\n');
  assert.equal(f.cli('init', '--no-launch', '--no-commit').status, 0);
});

test('an explicit worktree target is checked even from a clean main checkout', t => {
  const f = fixture(t);
  const wt = path.join(f.repo, '../other');
  f.git('worktree', 'add', '-qb', 'other', wt);
  writeFileSync(path.join(wt, 'CLAUDE.md'), 'other');
  const r = f.cli('flow-next', '1', '--repo', wt);
  assert.match(r.stderr, /other.*gsdt-migrate --instructions/);
  assert.doesNotMatch(f.cli('flow-next', '1').stderr, /gsdt-migrate --instructions/);
});

test('a dangling CLAUDE.md symlink still blocks setup', {skip: process.platform === 'win32'}, t => {
  const f = fixture(t);
  symlinkSync('missing', f.file('CLAUDE.md'));
  assert.match(f.cli('init', '--no-launch').stderr, /gsdt-migrate --instructions/);
});

test('finish checks the phase worktree and the committed tree of an unattached branch', t => {
  const f = fixture(t);
  const wt = path.join(f.repo, '../phase');
  const branch = 'phase-1-example';
  f.git('worktree', 'add', '-qb', branch, wt);
  writeFileSync(path.join(wt, 'CLAUDE.md'), 'accident');
  assert.match(f.cli('wt-finish', '1').stderr, /CLAUDE.md.*gsdt-migrate --instructions/);
  f.git('-C', wt, 'add', 'CLAUDE.md');
  f.git('-C', wt, '-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'accident');
  f.git('worktree', 'remove', wt);
  assert.match(f.cli('wt-finish', '1').stderr, /CLAUDE.md.*phase-1-example.*gsdt-migrate --instructions/);
  assert.equal(existsSync(f.file('CLAUDE.md')), false);
});

test('worktree creation checks the committed base before recreating a removed legacy file', t => {
  const f = fixture(t, 'old');
  f.git('rm', 'CLAUDE.md');
  assert.match(f.cli('wt-new', '--batch', 'batch-example', '--no-install').stderr, /CLAUDE.md.*gsdt-migrate --instructions/);
  assert.equal(f.git('branch', '--list', 'batch-*'), '');
});

test('session rules ask for migration instead of loading a second set of instructions', t => {
  const f = fixture(t, 'old');
  const hook = () => f.cli('rules', '--hook', '--repo', f.repo);
  const blocked = hook();
  assert.equal(blocked.status, 0);
  assert.match(blocked.stdout, /gsdt-migrate --instructions/);
  assert.doesNotMatch(blocked.stdout, /GSD toolkit rules/);
  assert.equal(f.migrate('--apply').status, 0);
  assert.match(hook().stdout, /GSD toolkit rules/);
});

test('doctor directs migration to the affected linked worktree before any other fixes', t => {
  const f = fixture(t);
  const wt = path.join(f.repo, '../legacy');
  f.git('worktree', 'add', '-qb', 'legacy', wt);
  writeFileSync(path.join(wt, 'CLAUDE.md'), 'other worktree');
  const result = f.cli('doctor', '--repo', wt);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /legacy.*gsdt-migrate --instructions/);
  assert.doesNotMatch(result.stdout, /finding\(s\).* Run:/);
});

for (const cmd of ['start', 'wt-finish']) {
  test(cmd + ' refuses a fast-forward that would bring back CLAUDE.md', t => {
    const f = fixture(t, undefined, 'shared');
    mkdirSync(f.file('.planning'));
    f.write('.planning/ROADMAP.md', '### Phase 1: Example\n');
    f.commit();
    const clean = f.git('rev-parse', 'HEAD');
    f.git('branch', 'phase-1-example');
    const origin = path.join(f.repo, '../origin');
    f.git('clone', '-q', f.repo, origin);
    f.git('remote', 'add', 'origin', origin);
    writeFileSync(path.join(origin, 'CLAUDE.md'), 'old');
    f.git('-C', origin, 'add', 'CLAUDE.md');
    f.git('-C', origin, '-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'split');
    const r = cmd === 'start' ? f.cli('start', '-p', '1', '--no-launch') : f.cli('wt-finish', '1');
    assert.match(r.stderr, /CLAUDE.md.*origin\/main.*gsdt-migrate --instructions/);
    assert.equal(f.git('rev-parse', 'HEAD'), clean);
    assert.equal(existsSync(f.file('CLAUDE.md')), false);
  });
}

function splitWorktrees(t: TestContext) {
  const f = fixture(t, 'Claude policy\n', 'Shared policy\n');
  const branch = (name: string, detached = false) => {
    const dir = path.join(f.repo, '..', 'checkout ' + name);
    f.git('worktree', 'add', '-q', ...(detached ? ['--detach'] : ['-b', name]), dir);
    return dir;
  };
  const commitAt = (dir: string) => {
    f.git('-C', dir, 'add', '.');
    f.git('-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'branch edit');
  };
  const migrateBase = () => {
    const r = f.migrate('--apply');
    assert.equal(r.status, 0, r.stderr);
    f.commit();
  };
  const report = (dir = f.repo) => f.migrate('--all-worktrees', '--repo', dir);
  return { ...f, branch, commitAt, migrateBase, report };
}

test('worktree report separates inherited, changed, detached and migrated instructions without writes', t => {
  const f = splitWorktrees(t);
  const inherited = f.branch('phase-1-example');
  const changed = f.branch('phase-2-custom');
  const detached = f.branch('detached', true);
  writeFileSync(path.join(inherited, 'unrelated'), 'some work');
  f.commitAt(inherited);
  writeFileSync(path.join(changed, 'CLAUDE.md'), 'unique branch rule');
  f.commitAt(changed);
  f.migrateBase();
  const snapshot = () => [f.git('worktree', 'list', '--porcelain'), ...[inherited, changed, detached, f.repo].map(
    dir => f.git('-C', dir, 'status', '--porcelain') + f.git('-C', dir, 'diff', 'HEAD'))];
  const before = snapshot();
  const report = f.report(inherited);
  assert.equal(report.status, 1, report.stderr);
  assert.match(report.stdout, /main.*Migrated/);
  assert.match(report.stdout, /phase-1-example.*Needs synchronization.*main/);
  assert.match(report.stdout, /phase-2-custom.*[Rr]eview.*unique/i);
  assert.match(report.stdout, /detached.*Needs synchronization/i);
  assert.ok(report.stdout.includes(inherited));
  assert.deepEqual(snapshot(), before);
  assert.equal(readFileSync(path.join(changed, 'CLAUDE.md'), 'utf8'), 'unique branch rule');
});

test('worktree report uses configured base, identifies pending migration and becomes clear after sync', t => {
  const f = splitWorktrees(t);
  f.write('.gsd.conf', 'base = release\nproviders = claude,codex\n');
  f.commit();
  f.git('branch', '-m', 'release');
  const linked = f.branch('main');
  assert.match(f.report().stdout, /release.*[Mm]igration required/i);
  assert.equal(f.migrate('--apply').status, 0);
  assert.match(f.report().stdout, /release.*[Pp]ending/i);
  f.commit();
  assert.match(f.report().stdout, /main.*Needs synchronization.*release/);
  f.git('-C', linked, 'merge', '--ff-only', 'release');
  const done = f.report();
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /main.*Migrated/);
  assert.doesNotMatch(f.cli('flow-next', '1', '--repo', linked).stderr, /synchroniz|gsdt-migrate --instructions/i);
});

test('worktree guard and migration direct unchanged branches to sync instead of duplicating migration', t => {
  const f = splitWorktrees(t);
  const linked = f.branch('phase-1-example');
  f.migrateBase();
  const doctor = JSON.parse(f.cli('doctor', '--json', '--repo', linked).stdout);
  const finding = doctor.findings.find((x: {code: string}) => x.code === 'T095');
  assert.match(finding.fix, /sync.*main/i);
  for (const r of [f.cli('flow-next', '1', '--repo', linked), f.cli('wt-finish', '1'), f.migrate('--repo', linked)]) {
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /sync.*main/i);
    assert.doesNotMatch(r.stdout + r.stderr, /--instructions --apply/);
  }
  const refused = f.migrate('--repo', linked, '--apply');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /sync.*main/i);
  assert.equal(f.git('-C', linked, 'status', '--porcelain'), '');
  f.git('worktree', 'remove', linked);
  assert.match(f.cli('wt-finish', '1').stderr, /sync.*main/i);
});

test('worktree guard requires review for unique rules, staged edits, hidden changes and ignored files', t => {
  const f = splitWorktrees(t);
  const local = f.branch('local');
  const staged = f.branch('staged');
  const hidden = f.branch('hidden');
  const custom = f.branch('custom');
  f.migrateBase();
  const accidental = f.branch('accidental');
  writeFileSync(path.join(local, 'CLAUDE.md'), 'private uncommitted rule');
  writeFileSync(path.join(staged, 'AGENTS.md'), 'staged rule');
  f.git('-C', staged, 'add', 'AGENTS.md');
  f.git('-C', hidden, 'update-index', '--assume-unchanged', 'CLAUDE.md');
  writeFileSync(path.join(hidden, 'CLAUDE.md'), 'hidden');
  writeFileSync(path.join(custom, 'AGENTS.md'), 'branch rule');
  f.commitAt(custom);
  writeFileSync(path.join(accidental, '.gitignore'), 'CLAUDE.md\n');
  writeFileSync(path.join(accidental, 'CLAUDE.md'), 'ignored');
  const report = f.report();
  assert.equal(report.status, 1, report.stderr);
  for (const dir of [local, staged, hidden, custom, accidental]) {
    const row = report.stdout.split('\n').find(line => line.includes(dir));
    assert.match(row ?? '', /review/i, dir);
    const blocked = f.cli('flow-next', '1', '--repo', dir);
    assert.match(blocked.stderr, /reconcile|preserve/i);
    assert.doesNotMatch(blocked.stderr, /--instructions --apply/);
  }
  assert.equal(f.migrate('--repo', custom, '--apply').status, 2);
  assert.equal(readFileSync(path.join(custom, 'AGENTS.md'), 'utf8'), 'branch rule');
});

test('worktree report rejects write modes, handles missing checkouts and never prunes', t => {
  const f = splitWorktrees(t);
  const gone = f.branch('missing');
  rmSync(gone, {recursive: true});
  for (const flags of [['--apply'], ['--commit'], ['--check'], ['--untrack-generated-state']]) {
    const r = f.migrate('--all-worktrees', ...flags);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /read.only/i);
  }
  assert.equal(f.cli('migrate', '--all-worktrees').status, 2);
  assert.match(f.cli('migrate', '--help').stdout, /--all-worktrees/);
  const report = f.report();
  assert.equal(report.status, 1);
  assert.match(report.stdout, /missing.*unavailable/i);
  assert.ok(f.git('worktree', 'list', '--porcelain').includes(gone));
  assert.equal(f.read('CLAUDE.md'), 'Claude policy\n');
});

test('a worktree awaiting the base gets one migration recommendation and can host that migration', t => {
  const f = splitWorktrees(t);
  const linked = f.branch('migrate-once');
  assert.match(f.report().stdout, /migrate-once.*Awaiting base migration/);
  const guard = f.cli('flow-next', '1', '--repo', linked);
  assert.match(guard.stderr, /migrate once.*main/i);
  assert.doesNotMatch(guard.stderr, /--instructions --apply/);
  assert.equal(f.migrate('--repo', linked, '--apply').status, 0);
  assert.equal(f.read('CLAUDE.md'), 'Claude policy\n');
  assert.match(f.report().stdout, /migrate-once.*Pending/);
});

test('a worktree missing the shared file is not reported as migrated or clear', t => {
  const f = splitWorktrees(t);
  f.migrateBase();
  const linked = f.branch('missing-shared');
  f.git('-C', linked, 'rm', 'AGENTS.md');
  const report = f.report();
  assert.equal(report.status, 1);
  assert.match(report.stdout, /missing-shared.*[Rr]eview.*AGENTS.md/);
});

test('nested policy alone migrates with actual case and leaves personal instructions and settings alone', t => {
  const f = fixture(t);
  mkdirSync(f.file('.ClAuDe'));
  const name = '.ClAuDe/claude.md';
  f.write(name, 'Nested rule\r\n' + providerEntryBlock('claude'));
  f.write('.ClAuDe/settings.json', '{}');
  f.write('CLAUDE.local.md', 'Personal');
  mkdirSync(f.file('../.claude'));
  f.write('../.claude/CLAUDE.md', 'Global');
  f.commit();
  const preview = f.migrate('--verbose');
  assert.equal(preview.status, 1, preview.stdout);
  assert.ok(preview.stdout.includes(name));
  assert.match(preview.stdout, /Nested rule/);
  assert.doesNotMatch(preview.stdout, /Global|Personal/);
  assert.equal(f.git('status', '--porcelain'), '');
  const result = f.migrate('--apply');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(preview.stdout.includes(f.read('AGENTS.md')));
  assert.match(f.read('AGENTS.md'), /Nested rule[\s\S]*claude,codex adapter/);
  assert.equal(existsSync(f.file(name)), false);
  assert.equal(f.read('CLAUDE.local.md'), 'Personal');
  assert.equal(f.read('../.claude/CLAUDE.md'), 'Global');
  assert.equal(f.read('.ClAuDe/settings.json'), '{}');
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  assert.equal(f.migrate().status, 0);
});

test('both Claude policies follow AGENTS.md with one generated block and no stale override warning', t => {
  const f = fixture(t, 'Root rule\n' + providerEntryBlock('claude'), 'Shared\n' + providerEntryBlock('codex'));
  mkdirSync(f.file('.claude'));
  f.write('.claude/CLAUDE.md', '@../AGENTS.md\nNested rule\n' + providerEntryBlock('claude'));
  f.commit();
  const preview = f.migrate('--verbose');
  assert.equal(preview.status, 1, preview.stderr);
  assert.doesNotMatch(preview.stdout, /can prevent Claude/);
  assert.match(preview.stdout, /Shared[\s\S]*Root rule[\s\S]*Nested rule/);
  const r = f.migrate('--apply');
  assert.equal(r.status, 0, r.stderr);
  const combined = f.read('AGENTS.md');
  assert.ok(preview.stdout.includes(combined));
  assert.doesNotMatch(combined, /@\.\.\//);
  assert.equal(combined.match(/provider:start/g)?.length, 1);
  assert.equal(existsSync(f.file('CLAUDE.md')), false);
  assert.equal(existsSync(f.file('.claude/CLAUDE.md')), false);
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
});

test('identical Claude policies are included only once', t => {
  const f = fixture(t, 'Same rule\n', 'Shared');
  mkdirSync(f.file('.claude'));
  f.write('.claude/CLAUDE.md', 'Same rule\r\n');
  f.commit();
  assert.equal(f.migrate('--apply').status, 0);
  assert.equal(f.read('AGENTS.md').match(/Same rule/g)?.length, 1);
  assert.equal(existsSync(f.file('.claude/CLAUDE.md')), false);
});

for (const reason of ['untracked', 'ignored', 'dirty', 'hidden', 'large', 'symlink', 'import', 'local import', 'relative import', 'missing']) {
  test('nested migration refuses ' + reason + ' before changing either policy', {skip: reason === 'symlink' && process.platform === 'win32'}, t => {
    const f = fixture(t, 'Root', reason === 'import' ? '@.claude/CLAUDE.md\n' : 'Shared');
    const name = '.claude/CLAUDE.md';
    mkdirSync(f.file('.claude'));
    f.write(name, reason === 'large' ? 'x'.repeat(32768) : reason === 'relative import' ? '@./rules.md\n' : 'Nested');
    if (reason === 'local import') f.write('CLAUDE.local.md', '@./.claude/CLAUDE.md\n');
    if (reason === 'ignored') f.write('.gitignore', '.claude/\n');
    if (reason !== 'untracked') f.commit();
    if (reason === 'dirty') f.write(name, 'Edited');
    if (reason === 'hidden') f.git('update-index', '--assume-unchanged', name);
    if (reason === 'missing' || reason === 'symlink') rmSync(f.file(name));
    if (reason === 'symlink') symlinkSync('../AGENTS.md', f.file(name));
    const before = f.git('status', '--porcelain');
    const r = f.migrate('--apply');
    assert.equal(r.status, 2, r.stdout);
    assert.equal(f.read('CLAUDE.md'), 'Root');
    assert.equal(f.read('AGENTS.md'), reason === 'import' ? '@.claude/CLAUDE.md\n' : 'Shared');
    assert.equal(f.git('status', '--porcelain'), before);
  });
}

test('nested migration never reads or removes instructions through a linked parent', {skip: process.platform === 'win32'}, t => {
  const f = fixture(t, 'Root');
  mkdirSync(f.file('../outside'));
  f.write('../outside/CLAUDE.md', 'Private policy');
  symlinkSync('../outside', f.file('.claude'));
  assert.equal(f.migrate('--apply').status, 2);
  assert.doesNotMatch(f.migrate().stdout, /Private policy/);
  assert.equal(f.read('../outside/CLAUDE.md'), 'Private policy');
  assert.equal(f.read('CLAUDE.md'), 'Root');
});

test('nested migration refuses ambiguous case variants on case-sensitive filesystems', t => {
  const f = fixture(t);
  mkdirSync(f.file('.claude'));
  f.write('.claude/CLAUDE.md', 'First');
  if (existsSync(f.file('.claude/claude.md'))) return t.skip('case-insensitive filesystem');
  f.write('.claude/claude.md', 'Second');
  f.commit();
  assert.match(f.migrate('--apply').stderr, /case variants/);
  assert.equal(f.git('status', '--porcelain'), '');
});

test('instruction help lists both project locations', t => {
  assert.match(fixture(t).cli('migrate', '--help').stdout, /\.claude\/CLAUDE\.md/);
});

for (const state of ['untracked', 'ignored', 'dirty', 'staged']) {
  test('preview explains ' + state + ' input and withholds unusable apply advice', t => {
    const f = fixture(t, undefined, 'Current');
    f.write('CLAUDE.md', 'Rule');
    if (state === 'ignored') f.write('.gitignore', 'CLAUDE.md\n');
    if (state === 'dirty') { f.commit(); f.write('CLAUDE.md', 'Updated rule'); }
    if (state === 'staged') f.git('add', 'CLAUDE.md');
    const before = f.git('status', '--porcelain');
    const r = f.migrate();
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /CLAUDE\.md.*(untracked|ignored|uncommitted)/i);
    assert.doesNotMatch(r.stdout, /gsdt-migrate --instructions --apply/);
    assert.match(r.stdout, /review/i);
    assert.equal(f.migrate('--apply').status, 2);
    assert.equal(f.git('status', '--porcelain'), before);
    assert.equal(f.read('AGENTS.md'), 'Current');
  });
}

test('preview and inventory warn about unique AGENTS.md on attached, local-only and remote-tracking branches', t => {
  const f = splitWorktrees(t);
  const open = f.branch('phase-3-open');
  const closed = f.branch('phase-4-closed');
  const dirty = f.branch('phase-5-dirty');
  const other = f.branch('phase-6-unrelated');
  for (const dir of [open, closed]) {
    f.git('-C', dir, 'rm', 'CLAUDE.md');
    writeFileSync(path.join(dir, 'AGENTS.md'), 'branch-specific rules');
    f.commitAt(dir);
  }
  f.git('update-ref', 'refs/remotes/origin/remote-only', 'phase-4-closed');
  f.git('worktree', 'remove', closed);
  writeFileSync(path.join(dirty, 'AGENTS.md'), 'uncommitted policy');
  writeFileSync(path.join(other, 'unrelated'), 'work');
  f.commitAt(other);
  const show = f.migrate();
  assert.equal(show.status, 1, show.stderr);
  for (const report of [show, f.report()]) {
    for (const ref of ['phase-3-open', 'phase-4-closed', 'origin/remote-only', 'phase-5-dirty']) {
      assert.ok(report.stdout.split('\n').some(line => line.includes(ref) && line.includes('AGENTS.md') && /review|reconcile/i.test(line)), report.stdout);
    }
    assert.doesNotMatch(report.stdout, /phase-6-unrelated.*(review|reconcile)/i);
    assert.doesNotMatch(report.stdout, /branch-specific rules|uncommitted policy/);
  }
  assert.doesNotMatch(f.report().stdout, /phase-3-open.*Migrated/);
  const apply = f.migrate('--apply');
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(apply.stdout, /phase-3-open/);
  assert.equal(readFileSync(path.join(dirty, 'AGENTS.md'), 'utf8'), 'uncommitted policy');
});

test('branch warnings skip already merged history and an identical proposed AGENTS.md', t => {
  const f = splitWorktrees(t);
  const same = f.branch('phase-3-same');
  assert.equal(f.migrate('--repo', same, '--apply').status, 0);
  f.commitAt(same);
  f.git('branch', 'old');
  const preview = f.migrate();
  assert.equal(preview.status, 1, preview.stderr);
  assert.doesNotMatch(preview.stdout, /phase-3-same|\bold\b/);
});

test('inventory catches a different AGENTS.md even when all checkouts have removed their Claude files', t => {
  const f = splitWorktrees(t);
  const wt = f.branch('phase-3-active');
  f.git('-C', wt, 'rm', 'CLAUDE.md');
  writeFileSync(path.join(wt, 'AGENTS.md'), 'Branch-specific policy');
  f.commitAt(wt);
  f.migrateBase();
  const report = f.report();
  assert.equal(report.status, 1, report.stdout);
  assert.match(report.stdout, /phase-3-active.*[Rr]eview.*AGENTS.md/);
  assert.match(f.migrate().stdout, /phase-3-active/);
});

function nestedGuardFixture(t: TestContext) {
  const f = fixture(t, undefined, providerEntryBlock('claude,codex'));
  const { home, repo, git } = f;
  const write = (name: string, content: string, dir = repo) => {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const commit = (dir = repo) => {
    git('-C', dir, 'add', '.');
    git('-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.org', 'commit', '-qm', 'fixture');
  };
  const branch = (name: string) => {
    const dir = path.join(home, name);
    git('worktree', 'add', '-qb', name, dir);
    return dir;
  };
  write('.planning/ROADMAP.md', '### Phase 1: Example\n');
  write('.planning/config.json', '{"workflow":{"tdd_mode":true}}\n');
  commit();
  return { ...f, write, commit, branch };
}

for (const [name, args] of [
  ['init', ['--no-launch', '--no-commit']],
  ['bootstrap-repo', ['--agent', 'codex']],
  ['start', ['-p', '1', '--no-launch']],
  ['flow-next', ['1']],
] as const) {
  test(`${name} refuses an untracked, case-variant nested instruction file`, t => {
    const f = nestedGuardFixture(t);
    const legacy = '.ClAuDe/cLaUdE.Md';
    f.write(legacy, 'Project rules');
    const status = f.git('status', '--porcelain');
    const r = f.cli(name, ...args);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /\.claude\/claude\.md.*gsdt-migrate --instructions/i);
    assert.equal(f.git('status', '--porcelain'), status);
  });
}

test('the phase guard blocks ignored nested instructions in an attached worktree', t => {
  const f = nestedGuardFixture(t);
  f.write('.gitignore', '.claude/CLAUDE.md\n');
  f.commit();
  const wt = f.branch('phase-1-example');
  f.write('.claude/CLAUDE.md', 'ignored policy', wt);
  assert.equal(f.git('-C', wt, 'status', '--porcelain'), '');
  const r = f.cli('worktree-guard', '--command', 'gsd-plan-phase', '--phase', '1', '--repo', wt);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /\.claude\/CLAUDE\.md.*gsdt-migrate --instructions/i);
  const doctor = JSON.parse(f.cli('doctor', '--json', '--repo', wt).stdout);
  assert.match(JSON.stringify(doctor.findings), /T095/);
});

test('inventory distinguishes inherited nested instructions from branch changes after base migration', t => {
  const f = nestedGuardFixture(t);
  f.write('.claude/CLAUDE.md', 'base policy');
  f.commit();
  const inherited = f.branch('phase-1-example');
  const changed = f.branch('phase-2-custom');
  f.write('.claude/CLAUDE.md', 'branch policy', changed);
  f.commit(changed);
  f.git('rm', '.claude/CLAUDE.md');
  f.write('AGENTS.md', providerEntryBlock('claude,codex') + '\nbase policy');
  f.commit();
  const snapshot = () => [f.git('worktree', 'list', '--porcelain'), ...[f.repo, inherited, changed].map(dir => f.git('-C', dir, 'status', '--porcelain'))];
  const before = snapshot();
  const report = f.cli('migrate', '--instructions', '--all-worktrees');
  assert.equal(report.status, 1, report.stdout);
  assert.match(report.stdout, /main.*Migrated/);
  assert.match(report.stdout, /phase-1-example.*Needs synchronization.*main/);
  assert.match(report.stdout, /phase-2-custom.*Review.*unique/i);
  assert.match(f.cli('flow-next', '1', '--repo', inherited).stderr, /sync.*main/i);
  assert.match(f.cli('flow-next', '2', '--repo', changed).stderr, /reconcile|preserve/i);
  assert.deepEqual(snapshot(), before);
});

test('finish refuses phase branches whose only nested instruction file is committed', t => {
  const f = nestedGuardFixture(t);
  const wt = f.branch('phase-1-example');
  f.write('.ClAuDe/cLaUdE.Md', 'branch rule', wt);
  f.commit(wt);
  f.git('worktree', 'remove', wt);
  const r = f.cli('wt-finish', '1');
  assert.match(r.stderr, /\.claude\/claude\.md.*phase-1-example.*(?:reconcile|gsdt-migrate --instructions)/i);
  assert.match(f.git('branch', '--list', 'phase-1-example'), /phase-1-example/);
});

for (const name of ['start', 'wt-finish']) {
  test(`${name} refuses incoming nested instructions before syncing`, t => {
    const f = nestedGuardFixture(t);
    const before = f.git('rev-parse', 'HEAD');
    f.git('branch', 'phase-1-example');
    const origin = path.join(f.home, 'origin');
    f.git('clone', '-q', f.repo, origin);
    f.git('remote', 'add', 'origin', origin);
    f.git('fetch', 'origin');
    f.write('.ClAuDe/cLaUdE.Md', 'incoming policy', origin);
    f.commit(origin);
    const r = name === 'start' ? f.cli(name, '-p', '1', '--no-launch') : f.cli(name, '1');
    assert.match(r.stderr, /\.claude\/claude\.md.*origin\/main.*gsdt-migrate --instructions/i);
    assert.equal(f.git('rev-parse', 'HEAD'), before);
    assert.equal(f.git('status', '--porcelain'), '');
  });
}

test('plain migrate reports both project files even when command names are current', t => {
  const f = fixture(t);
  mkdirSync(f.file('.claude'));
  f.write('.claude/CLAUDE.md', 'Tracked project rule');
  f.commit();
  f.write('CLAUDE.md', 'Untracked project rule');
  const before = f.git('status', '--porcelain');
  for (const args of [[], ['--apply']]) {
    const r = f.cli('migrate', ...args);
    assert.equal(r.status, args.length ? 0 : 1, r.stdout);
    assert.match(r.stdout, /\bCLAUDE\.md, \.claude\/CLAUDE\.md/);
    assert.match(r.stdout, /gsdt-migrate --instructions/);
    assert.doesNotMatch(r.stdout, /nothing to migrate|project rule|--apply/i);
    assert.equal(f.git('status', '--porcelain'), before);
    assert.equal(existsSync(f.file('AGENTS.md')), false);
    assert.equal(f.read('CLAUDE.md'), 'Untracked project rule');
    assert.equal(f.read('.claude/CLAUDE.md'), 'Tracked project rule');
  }
  const check = f.cli('migrate', '--check');
  assert.equal(check.status, 0);
  assert.equal(check.stdout + check.stderr, '');
  f.commit();
  assert.equal(f.migrate('--apply').status, 0);
  const done = f.cli('migrate');
  assert.equal(done.status, 0, done.stdout);
  assert.match(done.stdout, /nothing to migrate/);
});

test('plain migrate sees ignored nested instructions in a selected linked checkout', t => {
  const f = fixture(t, undefined, 'Shared');
  f.write('.gitignore', '.ClAuDe/\n');
  f.commit();
  const dir = path.join(f.home, 'phase three');
  f.git('worktree', 'add', '-qb', 'phase-three', dir);
  mkdirSync(path.join(dir, '.ClAuDe'));
  writeFileSync(path.join(dir, '.ClAuDe/cLaUdE.md'), 'Private guidance');
  assert.equal(f.git('-C', dir, 'status', '--porcelain'), '');
  const r = f.cli('migrate', '--repo', path.join(dir, '.ClAuDe'));
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /\.ClAuDe\/cLaUdE\.md/);
  assert.match(r.stdout, /gsdt-migrate --instructions --repo .*phase\\ three/);
  assert.doesNotMatch(r.stdout, /nothing to migrate|Private guidance/);
  assert.equal(f.cli('migrate').status, 0);
});

test('plain migrate reports instruction work alongside legacy name changes', t => {
  const f = fixture(t, 'Existing policy');
  f.git('config', 'gsd-tracker.profile', 'fixture');
  const r = f.cli('migrate');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /gsdt-migrate --apply/);
  assert.match(r.stdout, /gsdt-migrate --instructions/);
  assert.equal(f.git('config', 'gsd-tracker.profile').trim(), 'fixture');
  assert.equal(f.read('CLAUDE.md'), 'Existing policy');
});
