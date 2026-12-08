// Command paths no other suite exercised: gsdt-derive-port, gsdt-start's refusals / --insert / -p / --flow /
// TDD default, a conflicting finish, stale lock reclaim, gsdt-init's docs detection, and gsdt-finish --pr.
// CI-safe: GSD's gsd_run and gh are stubbed; remotes are local bare repos.
// (gsdt-tracker has its own suite: tests/node/tracker.test.ts.)
// Port of tests/test-commands.sh. Run: node --test tests/node/commands.test.ts
import { after, describe, it } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  GH_JS, GSD_RUN_JS, LAUNCH, NO_PTY, PKG, W, WIN, assertionCount, commit, countLines, envOf, exists, fails, fwd, git, gitOk, gitOut, gsdt, has, hasnt, inTty, inTtyAsync,
  is, isDir, linesOf, nodeModule, ok, project, read, readLf, run, setBaseEnv, setStubDirs, sleep, stubNode, stubSh, worktreeOf, write,
} from './g3-helpers.ts';
import { confGet, phaseBranch } from '../../src/common.ts';
import { canonicalBlock, providerEntryBlock, rulesText } from '../../src/provider.ts';

after(() => console.log(`# commands: ${assertionCount()} assertions`));

// ── stubs ────────────────────────────────────────────────────────────────────
const STUB = path.join(W, 'stub');
const GH_LOG = path.join(W, 'gh.log');
const GSD_RUN = stubNode(STUB, 'gsd_run', GSD_RUN_JS);
stubNode(STUB, 'gh', GH_JS);
setStubDirs(STUB);
setBaseEnv({ GSD_CLI: GSD_RUN, GH_LOG });
const rmStub = (name: string): void => {
  for (const f of [name, `${name}.js`, `${name}.cmd`]) rmSync(path.join(STUB, f), { force: true });
};
const cfgWorkflow = (R: string): Record<string, unknown> => (JSON.parse(gitOut(R, ['show', 'HEAD:.planning/config.json'])) as { workflow: Record<string, unknown> }).workflow;
const T = { tdd: (R: string): unknown => cfgWorkflow(R).tdd_mode, deepVerify: (R: string): unknown => cfgWorkflow(R).deep_verify };
const originShow = (R: string, spec: string): string => readLf2(git(W, ['--git-dir', `${R}.git`, 'show', spec]).stdout);
const readLf2 = (s: string): string => s.replace(/\r\n/g, '\n');
const start = (R: string, args: string[], env: Record<string, string | undefined> = {}): ReturnType<typeof gsdt> => gsdt('gsdt-start', args, { cwd: R, env });

describe('gsdt-derive-port — base + phase number', () => {
  const portOn = (branch: string): string => {
    const d = path.join(W, `port-${Math.random().toString(36).slice(2)}`);
    gitOk(W, ['init', '-q', '-b', branch, d]);
    gitOk(d, ['commit', '-qm', 'i', '--allow-empty']);
    return gsdt('gsdt-derive-port', ['3000'], { cwd: d }).out.trim();
  };
  it('ports follow the phase number', () => {
    is('phase-7-x → 3007', portOn('phase-7-x'), '3007');
    is('phase-12-x → 3012', portOn('phase-12-x'), '3012');
    is('phase-3.1-x uses the integer part', portOn('phase-3.1-x'), '3003');
    is('padded phase-08.1-x is not octal', portOn('phase-08.1-x'), '3008');
    is('a non-phase branch → the base', portOn('main'), '3000');
    is('outside git → the base', gsdt('gsdt-derive-port', ['3000'], { cwd: W }).out.trim(), '3000');
    fails('a non-numeric base is refused', gsdt('gsdt-derive-port', ['abc']));
  });
});

describe('gsdt-start — refusals', () => {
  const R = path.join(W, 'shop');
  project(R);
  it('a bare description, -n with -p, an unknown phase, a duplicate title are refused', () => {
    let r = fails('a bare description is refused (must say -n/-p/--insert)', start(R, ['cart', '--no-launch']));
    has('…and the refusal lists the three choices', r.out, 'gsdt-start -n');
    fails('-n and -p together are refused', start(R, ['-n', 'x', '-p', '1', '--no-launch']));
    r = fails('-p of a phase not in the roadmap', start(R, ['-p', '9', '--no-launch']));
    has('…and says so', r.out, 'phase 9 not found');
    fails('re-claiming an existing title', start(R, ['-n', 'Catalog', '--no-launch']));
  });
  it('no gsd-core, only the old gsd-sdk → a claim is refused, with the install command', () => {
    // no gsd-core (the old GSD's gsd-sdk does not count) → refused, with the install.
    // A bare PATH and an empty HOME, so no gsd-core of this machine is found.
    const oldgsd = path.join(W, 'oldgsd');
    const oldhome = path.join(W, 'oldhome');
    mkdirSync(oldhome, { recursive: true });
    stubSh(oldgsd, 'gsd-sdk', '#!/bin/sh\necho 1.42.0\n');
    // the TypeScript gsdt-start needs node (run by its full path here) and git: a PATH holding only those
    const gitBin = run(WIN ? 'where' : 'which', ['git']).stdout.split(/\r?\n/)[0]!.trim();
    const env = envOf({ GSD_CLI: undefined, CLAUDE_CONFIG_DIR: undefined, CODEX_HOME: undefined, HOME: oldhome, USERPROFILE: oldhome, PATH: [oldgsd, path.dirname(gitBin)].join(path.delimiter) });
    const r = fails('no gsd-core, only the old gsd-sdk → a claim is refused', gsdt('gsdt-start', ['-n', 'cart', '--no-launch'], { cwd: R, rawEnv: env }));
    has('…and says gsd-core is missing', r.out, 'GSD (gsd-core) not found');
    has('…with the install command', r.out, 'npx @opengsd/gsd-core@latest --claude --global');
  });
});

describe('gsdt-start — the knowledge-base warning (one stderr line, never blocks)', () => {
  const W1 = '⚠ no knowledge base: phases skip the business steps (study, draft, review, approve, keep) — run: gsdt-domain seed  (once, in the main checkout; or study = off in .gsd.conf to never)';
  it('present when not seeded; absent when seeded, study = off, a seed in flight; no ROADMAP is refused before it', () => {
    const R = project(path.join(W, 'kbwarn'));
    let r = start(R, ['-p', '1', '--no-launch']);
    is('not seeded: exit 0', r.status, 0);
    has('…the warning on stderr', r.stderr, W1);
    is('…once', countLines(r.stderr, /no knowledge base/), 1);
    gitOk(R, ['branch', 'batch-2026-12-07-domain-seed']);
    hasnt('a seed in flight: no warning', start(R, ['-p', '1', '--no-launch']).stderr, 'no knowledge base');
    gitOk(R, ['branch', '-D', 'batch-2026-12-07-domain-seed']);
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\nstudy = off\n');
    commit(R, 'study off');
    hasnt('study = off: no warning', start(R, ['-p', '1', '--no-launch']).stderr, 'no knowledge base');
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\n');
    write(path.join(R, '.planning', 'domain', 'INDEX.md'), '# Index\n');
    commit(R, 'seed');
    hasnt('seeded: no warning', start(R, ['-p', '1', '--no-launch']).stderr, 'no knowledge base');
    const N = path.join(W, 'kbwarn-noroadmap');
    mkdirSync(N, { recursive: true });
    gitOk(N, ['init', '-qb', 'main']);
    write(path.join(N, 'a.txt'), 'x\n');
    commit(N, 'init');
    hasnt('no ROADMAP: refused, no warning', fails('no ROADMAP is refused', start(N, ['-n', 'x', '--no-launch'])).out, 'no knowledge base');
  });
});

describe('gsdt-start — claim, attach, insert, flow mode', () => {
  const R = path.join(W, 'shop');
  const hasWt = (n: string): boolean => gitOut(R, ['worktree', 'list']).includes(`phase-${n}-`);
  it('-n claims phase 2', () => {
    const r = start(R, ['-n', 'shopping cart', '--no-launch']);
    is('-n claims phase 2', r.status, 0);
    has('…prints the flow launch (the default)', r.out, 'gsdt-flow');
    ok('…and creates the phase-2 worktree', hasWt('2'));
    is('…and pushes the claim', countLines(originShow(R, 'main:.planning/ROADMAP.md'), /^### Phase 2: shopping cart/), 1);
  });
  it('-p re-attaches (idempotent)', () => {
    is('-p re-attaches (idempotent)', start(R, ['-p', '2', '--no-launch']).status, 0);
    is('…without a second worktree', countLines(gitOut(R, ['worktree', 'list']), /phase-2-/), 1);
  });
  it('--insert claims a padded decimal phase', () => {
    const r = start(R, ['--insert', '1', 'price bug', '--no-launch']);
    is('--insert claims a padded decimal phase', r.status, 0);
    ok('…on a phase-01.1 worktree (guard accepts it)', gitOut(R, ['worktree', 'list']).includes('phase-01.1-'), r.out.split('\n').slice(-3).join('\n'));
  });
  it('--flow prints the gsdt-flow launch', () => {
    has('--flow prints the gsdt-flow launch', start(R, ['-p', '2', '--flow', '--no-launch']).out, 'gsdt-flow');
  });
});

describe('gsdt-start — opens the session by default (in a terminal)', () => {
  const R = path.join(W, 'launch');
  const launched = path.join(W, 'launched');
  project(R);
  const agent = (): void => {
    // a fake agent CLI records that it was launched, and where
    stubNode(STUB, 'claude', `require('fs').writeFileSync(${JSON.stringify(launched)}, process.cwd() + '\\n');\n`);
  };
  it('in a terminal the agent opens, in the worktree; --no-launch only prints', { skip: NO_PTY }, () => {
    agent();
    rmSync(launched, { force: true });
    let r = inTty(`cd '${R}' && gsdt-start -p 1`);
    ok('in a terminal the agent opens, in the worktree', exists(launched) && /[\\/]phase-1-/.test(read(launched)), r.out.split('\n').slice(-5).join('\n'));
    rmSync(launched, { force: true });
    r = inTty(`cd '${R}' && gsdt-start -p 1 --no-launch`);
    ok('--no-launch only prints', !exists(launched));
    has('…the command to run', r.out, 'Next:');
  });
  it('with no terminal it only prints; with no agent CLI the default still succeeds', () => {
    agent();
    rmSync(launched, { force: true });
    start(R, ['-p', '1']);
    ok('with no terminal it only prints', !exists(launched));
    rmStub('claude');
    is('no agent CLI installed → the default still succeeds (prints)', start(R, ['-p', '1']).status, 0);
  });
});

describe('gsdt-start — TDD mode is the default', () => {
  const R = path.join(W, 'tdd');
  project(R);
  it('no config.json (before /gsd-new-project) → claim still works, makes no config.json', () => {
    is('no config.json (before /gsd-new-project) → claim still works', start(R, ['-n', 'no config yet', '--no-launch']).status, 0);
    ok('…and makes no config.json', !exists(path.join(R, '.planning', 'config.json')));
  });
  it('tdd_mode unset → the claim commit turns it on', () => {
    write(path.join(R, '.planning', 'config.json'), '{\n  "workflow": {\n    "research": true\n  }\n}\n');
    commit(R, 'config');
    gitOk(R, ['push', '-q']);
    const r = start(R, ['-n', 'first claim', '--no-launch']);
    is('tdd_mode unset → the claim commit turns it on', T.tdd(R), true);
    has('…and says so', r.out, 'TDD mode on');
    is('…in the pushed claim', countLines(originShow(R, 'main:.planning/config.json'), /"tdd_mode": true/), 1);
    is('deep_verify unset → turned on too', T.deepVerify(R), true);
    has('…and says so', r.out, 'deep verify on');
  });
  it('tdd_mode false (the project chose) → kept', () => {
    write(path.join(R, '.planning', 'config.json'), '{\n  "workflow": {\n    "tdd_mode": false\n  }\n}\n');
    commit(R, 'tdd-off');
    gitOk(R, ['push', '-q']);
    start(R, ['-n', 'after opting out', '--no-launch']);
    is('tdd_mode false (the project chose) → kept', T.tdd(R), false);
    is('…and deep_verify, still unset, is turned on on its own', T.deepVerify(R), true);
  });
  it('--insert turns it on too', () => {
    write(path.join(R, '.planning', 'config.json'), '{\n  "workflow": {}\n}\n');
    commit(R, 'tdd-unset');
    gitOk(R, ['push', '-q']);
    start(R, ['--insert', '1', 'hotfix', '--no-launch']);
    is('--insert turns it on too', T.tdd(R), true);
  });
});

describe('gsdt-wt-finish — a conflicting merge aborts cleanly', () => {
  it('finish refuses, names the conflict, leaves main, origin and the worktree alone', () => {
    const R = path.join(W, 'conflict');
    const wt = path.join(W, 'conflict-wt');
    project(R);
    write(path.join(R, 'shared.txt'), 'base\n');
    commit(R, 'base-file');
    gitOk(R, ['push', '-q']);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    write(path.join(wt, 'shared.txt'), 'phase version\n');
    commit(wt, 'phase-edit');
    write(path.join(R, 'shared.txt'), 'main version\n');
    commit(R, 'main-edit');
    gitOk(R, ['push', '-q']);
    const before = gitOut(R, ['rev-parse', 'HEAD']);
    const r = fails('finish refuses', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    has('…naming the conflict', r.out, 'merge conflict');
    is('…main HEAD unchanged', gitOut(R, ['rev-parse', 'HEAD']), before);
    ok('…no merge left in progress', !exists(path.join(R, '.git', 'MERGE_HEAD')));
    is('…main working tree clean', gitOut(R, ['status', '--porcelain']), '');
    ok('…worktree kept', isDir(wt));
    is('…origin untouched', git(W, ['--git-dir', `${R}.git`, 'rev-parse', 'main']).stdout.trim(), before);
  });
});

describe('checkout lock — a crashed run\'s lock is reclaimed', () => {
  const R = path.join(W, 'lock');
  project(R);
  const lock = path.join(R, '.git', 'gsd-cmd.lock');
  it('a stale lock is reclaimed and released at the end', () => {
    mkdirSync(lock);
    writeFileSync(path.join(lock, 'pid'), '999999\n');
    const r = gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    is('the command still runs', r.status, 0);
    has('…after reclaiming the lock', r.out, 'reclaimed stale gsd lock');
    ok('…and releases it at the end', !isDir(lock));
  });
  it('a TERM stops the command at once (killed by the signal)', { skip: WIN && 'POSIX signals: process.kill(SIGTERM) is a hard kill on Windows' }, () => {
    // Port note: the bash lock trapped TERM, released the lock and exited 143. The TypeScript lock
    // (src/common.ts acquireLock) has no signal handler on purpose: a signal kills the process at once and the
    // lock it leaves names a dead PID, which the next command reclaims (asserted here and in the signal section).
    const r = nodeModule(
      `import { acquireLock } from '__PKG__/src/common.ts';\nacquireLock(${JSON.stringify(R)});\nprocess.kill(process.pid, 'SIGTERM');\nsetTimeout(() => console.log('went-on'), 500);\n`,
    );
    is('a TERM stops the command (exit 143 = killed by SIGTERM)…', `${r.signal}:${r.stdout.includes('went-on') ? 'went-on' : ''}`, 'SIGTERM:');
    ok('…and the lock it left names a dead PID', isDir(lock) && Number.isInteger(Number(read(path.join(lock, 'pid')).trim())));
    const dead = Number(read(path.join(lock, 'pid')).trim());
    let alive = true;
    try {
      process.kill(dead, 0);
    } catch {
      alive = false;
    }
    ok('…(that PID is gone)', !alive);
    const next = gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    has('…which the next command reclaims', next.out, 'reclaimed stale gsd lock');
    ok('…and releases the lock', !isDir(lock));
  });
});

describe('gsdt-init — picks ingest when planning docs exist', () => {
  const plain = (name: string, files: Record<string, string>): string => {
    const R = path.join(W, name);
    mkdirSync(R, { recursive: true });
    gitOk(R, ['init', '-qb', 'main']);
    for (const [f, c] of Object.entries(files)) write(path.join(R, f), c);
    commit(R, 'docs');
    return R;
  };
  it('a PRD → /gsd-ingest-docs; no docs → /gsd-new-project', () => {
    const docs = plain('docs', { 'docs/PRD-checkout.md': '# PRD\n' });
    has('a PRD → /gsd-ingest-docs', gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: docs }).out, 'gsd-ingest-docs');
    const nodocs = plain('nodocs', { 'a.txt': 'x\n' });
    has('no docs → /gsd-new-project', gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: nodocs }).out, 'gsd-new-project');
  });

  describe('gsdt-init — asks where the tickets live', () => {
    it('the answer lands in .gsd.conf, is committed, and is not asked again', () => {
      const R = plain('ask', { 'a.txt': 'x\n' });
      const env = { GSD_TRACKER_ASK: 'always' };
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: R, input: '3\nscripts/t.sh\n', env });
      is('the answer lands in .gsd.conf', `${confGet(R, 'tracker')}/${confGet(R, 'tracker_command')}`, 'custom/scripts/t.sh');
      has('…and the next steps say what it needs', r.out, 'write scripts/t.sh');
      is('…committed with the bootstrap', gitOut(R, ['status', '--porcelain', '--', '.gsd.conf']), '');
      r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: R, input: '', env });
      hasnt('a set tracker is not asked again', r.out, 'Where do this project');
    });
    it('--tracker clickup sets it without a question; jira and a script-less custom are refused', () => {
      const R = plain('askflag', { 'a.txt': 'x\n' });
      gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'clickup', '--no-launch'], { cwd: R });
      is('--tracker clickup sets it, no question', confGet(R, 'tracker'), 'clickup');
      fails('--tracker jira is refused', gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'jira', '--no-launch'], { cwd: R }));
      fails('--tracker custom needs its script', gsdt('gsdt-bootstrap-repo', ['--agent', 'claude', '--tracker', 'custom'], { cwd: path.join(W, 'nodocs') }));
    });
    it('no terminal, no flag → no question, no tracker key, and a hint how to set one', () => {
      const R = plain('noask', { 'a.txt': 'x\n' });
      const r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: R, input: '' });
      is('no terminal, no flag → no question, no tracker key', `${countLines(r.out, /Where do this project/)}:${confGet(R, 'tracker')}`, '0:');
      has('…and a hint how to set one', r.out, 'gsdt-init --tracker clickup|custom');
    });
  });

  // tracker = clickup with no token on this machine: gsdt-init runs gsdt-tracker login in a terminal.
  // A throwaway HOME per case and a curl stub for ClickUp (GET /user: pk_bad is refused); no network.
  describe('gsdt-init — asks for the ClickUp token when this machine has none', () => {
    const CURL_DIR = path.join(W, 'stub-clickup');
    stubNode(CURL_DIR, 'curl', `const a = process.argv.slice(2);
const h = a.filter((x, i) => a[i - 1] === '-H').find((x) => x.startsWith('Authorization:')) || '';
process.stdout.write(h === 'Authorization: pk_bad' ? '{"err":"Token invalid"}\\n401' : '{"user":{"id":7}}\\n200');
`);
    const NOPY = NO_PTY || (spawnSync('python3', ['-c', 'import pty'], { encoding: 'utf8' }).status !== 0 && 'python3 pty not available');
    // types each answer once its prompt shows (in order); stops a run that waits for more
    const PTY = write(path.join(W, 'init-pty.py'), `import json, os, pty, select, sys
cwd, plan, *cmd = sys.argv[1:]
steps = json.loads(plan)
pid, fd = pty.fork()
if pid == 0:
    os.chdir(cwd)
    os.execvp(cmd[0], cmd)
buf = b''
at = 0
while True:
    r, _, _ = select.select([fd], [], [], 20)
    if not r:
        os.kill(pid, 9)
        sys.stdout.write('<<TIMEOUT>>')
        break
    try:
        d = os.read(fd, 4096)
    except OSError:
        break
    if not d:
        break
    buf += d
    while steps:
        i = buf.find(steps[0][0].encode(), at)
        if i < 0:
            break
        at = i + len(steps[0][0])
        os.write(fd, steps.pop(0)[1].encode() + b'\\n')
_, st = os.waitpid(pid, 0)
sys.stdout.write(buf.decode('utf8', 'replace').replace('\\r\\n', '\\n'))
sys.exit(os.waitstatus_to_exitcode(st))
`);
    const home = (name: string): string => {
      const h = path.join(W, `home-${name}`);
      mkdirSync(h, { recursive: true });
      return h;
    };
    const envFor = (h: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv =>
      envOf({ HOME: h, USERPROFILE: h, XDG_CONFIG_HOME: path.join(h, '.config'), PATH: `${CURL_DIR}${path.delimiter}${envOf().PATH ?? ''}`, ...extra });
    const ptyInit = (R: string, h: string, steps: [string, string][], args: string[], extra: Record<string, string> = {}): { out: string; rc: number } => {
      const r = spawnSync('python3', ['-I', PTY, R, JSON.stringify(steps), process.execPath, LAUNCH, 'init', '--provider', 'claude', '--no-ui', '--no-study', '--no-launch', ...args], { env: envFor(h, extra), encoding: 'utf8', timeout: 120000 });
      return { out: r.stdout ?? '', rc: r.status ?? -1 };
    };
    const TOKEN = 'pk_good123';
    const tokenFile = (h: string, R: string): string => path.join(h, '.config', 'gsd', `clickup-${path.basename(R)}.env`);

    it('a terminal, ClickUp picked, no token: the two lines, the hidden prompt; the token is saved 0600 and never shown', { skip: NOPY }, () => {
      const R = plain('cu-login', { 'a.txt': 'x\n' });
      const h = home('login');
      const r = ptyInit(R, h, [['Tracker [1]: ', '2'], ['typing is hidden): ', TOKEN]], []);
      is('exit 0', r.rc, 0);
      hasnt('no run waited for more', r.out, '<<TIMEOUT>>');
      has('the menu line', r.out, '2) clickup  ClickUp (asks for your token when this machine has none)');
      has('line 1: no token yet', r.out, 'this machine has no ClickUp token yet.');
      hasnt('…and no file is named: login says where it saved', r.out, 'ClickUp token yet (');
      has('line 2: where to get one; Enter skips', r.out, 'ClickUp → Settings → Apps and paste it below; Enter skips');
      has('login\'s prompt', r.out, 'typing is hidden): ');
      has('login\'s ✔ line', r.out, 'ClickUp token OK — saved');
      const f = tokenFile(h, R);
      is('the token is saved in the throwaway config dir', read(f), `CLICKUP_API_TOKEN=${TOKEN}\n`);
      if (!WIN) is('…mode 0600', (statSync(f).mode & 0o777).toString(8), '600');
      hasnt('the token is not in the output', r.out, TOKEN);
      has('init goes on to its normal end', r.out, 'Next:');
      has('the end notice: a token is there', r.out, '• tracker = clickup — gsdt-start then needs --ticket <id>');
      is('.gsd.conf says clickup', confGet(R, 'tracker'), 'clickup');
    });

    it('a terminal, Enter at the prompt: the "later" line, init goes on, exit 0', { skip: NOPY }, () => {
      const R = plain('cu-skip', { 'a.txt': 'x\n' });
      const h = home('skip');
      const r = ptyInit(R, h, [['typing is hidden): ', '']], ['--tracker', 'clickup']);
      is('exit 0', r.rc, 0);
      hasnt('no run waited for more', r.out, '<<TIMEOUT>>');
      is('one login prompt', countLines(r.out, /typing is hidden\): /), 1);
      has('the later line', r.out, '• no ClickUp token saved — later: gsdt-tracker login');
      has('init goes on', r.out, 'Next:');
      has('the end notice says there is no token', r.out, '• tracker = clickup but no ClickUp token on this machine — run: gsdt-tracker login   (gsdt-start then needs --ticket <id>)');
      ok('nothing saved', !exists(path.join(h, '.config', 'gsd')) || readdirSync(path.join(h, '.config', 'gsd')).every((n) => !n.startsWith('clickup')));
    });

    it('a terminal, a refused token three times: three tries, then the "later" line, init goes on', { skip: NOPY }, () => {
      const R = plain('cu-bad', { 'a.txt': 'x\n' });
      const h = home('bad');
      const P = 'typing is hidden): ';
      const r = ptyInit(R, h, [[P, 'pk_bad'], [P, 'pk_bad'], [P, 'pk_bad']], ['--tracker', 'clickup']);
      is('exit 0', r.rc, 0);
      hasnt('no fourth prompt waited', r.out, '<<TIMEOUT>>');
      is('three prompts', countLines(r.out, /typing is hidden\): /), 3);
      is('three refusals', countLines(r.out, /ClickUp did not accept that token/), 3);
      has('the later line', r.out, '• no ClickUp token saved — later: gsdt-tracker login');
      has('init goes on', r.out, 'Next:');
    });

    it('a token already there (a file, or CLICKUP_API_TOKEN): no prompt', { skip: NOPY }, () => {
      const R = plain('cu-file', { 'a.txt': 'x\n' });
      const h = home('file');
      write(path.join(h, '.config', 'gsd', 'clickup.env'), 'CLICKUP_API_TOKEN=pk_file\n');
      let r = ptyInit(R, h, [], ['--tracker', 'clickup']);
      is('file: exit 0', r.rc, 0);
      hasnt('file: no prompt', r.out, 'typing is hidden');
      hasnt('file: no "no token" line', r.out, 'no ClickUp token yet');
      has('file: the end notice', r.out, '• tracker = clickup — gsdt-start then needs --ticket <id>');
      const R2 = plain('cu-env', { 'a.txt': 'x\n' });
      r = ptyInit(R2, home('env'), [], ['--tracker', 'clickup'], { CLICKUP_API_TOKEN: 'pk_env' });
      is('env: exit 0', r.rc, 0);
      hasnt('env: no prompt', r.out, 'typing is hidden');
      has('env: the end notice', r.out, '• tracker = clickup — gsdt-start then needs --ticket <id>');
    });

    it('no terminal: no prompt, no wait; the end notice names gsdt-tracker login', () => {
      const R = plain('cu-noterm', { 'a.txt': 'x\n' });
      const h = home('noterm');
      const r = gsdt('gsdt-init', ['--provider', 'claude', '--no-ui', '--tracker', 'clickup', '--no-launch'], { cwd: R, rawEnv: envFor(h), timeout: 60000 });
      is('exit 0', r.status, 0);
      hasnt('no prompt', r.out, 'typing is hidden');
      hasnt('no "no token yet" lines', r.out, 'no ClickUp token yet');
      has('the end notice names gsdt-tracker login', r.out, '• tracker = clickup but no ClickUp token on this machine — run: gsdt-tracker login');
      // GSD_TRACKER_ASK=always (the tracker question's test switch) does not start the login
      const R2 = plain('cu-askonly', { 'a.txt': 'x\n' });
      const a = gsdt('gsdt-init', ['--provider', 'claude', '--no-ui', '--no-launch'], { cwd: R2, rawEnv: envFor(home('askonly'), { GSD_TRACKER_ASK: 'always' }), input: '2\npk_stray\n', timeout: 60000 });
      is('GSD_TRACKER_ASK=always: exit 0', a.status, 0);
      hasnt('…no login', a.out, 'no ClickUp token yet');
    });

    it('GSD_TRACKER_LOGIN_ASK=always (no pty, e.g. Windows): the token on stdin is checked and saved', () => {
      const R = plain('cu-switch', { 'a.txt': 'x\n' });
      const h = home('switch');
      const r = gsdt('gsdt-init', ['--provider', 'claude', '--no-ui', '--tracker', 'clickup', '--no-launch'], { cwd: R, rawEnv: envFor(h, { GSD_TRACKER_LOGIN_ASK: 'always' }), input: `${TOKEN}\n`, timeout: 60000 });
      is('exit 0', r.status, 0);
      has('the two lines', r.out, 'Enter skips');
      is('saved', read(tokenFile(h, R)), `CLICKUP_API_TOKEN=${TOKEN}\n`);
      hasnt('the token is not in the output', r.out, TOKEN);
      has('the end notice: a token is there', r.out, '• tracker = clickup — gsdt-start then needs --ticket <id>');
      const R2 = plain('cu-switch-bad', { 'a.txt': 'x\n' });
      const b = gsdt('gsdt-init', ['--provider', 'claude', '--no-ui', '--tracker', 'clickup', '--no-launch'], { cwd: R2, rawEnv: envFor(home('switch-bad'), { GSD_TRACKER_LOGIN_ASK: 'always' }), input: 'pk_bad\npk_bad\npk_bad\npk_bad\n', timeout: 60000 });
      is('refused three times: exit 0', b.status, 0);
      is('…three tries, not four', countLines(b.out, /ClickUp did not accept that token/), 3);
      has('…the later line', b.out, '• no ClickUp token saved — later: gsdt-tracker login');
    });
  });

  describe('gsdt-init — asks whether the project has screens', () => {
    const env = { GSD_UI_ASK: 'always' };
    it('no → ui_gates = off; yes → ui_gates = warn; neither is asked again', () => {
      const N = plain('ui-no', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--no-launch'], { cwd: N, input: '2\n', env });
      has('the question is asked', r.out, 'Does this project have screens');
      is('no → ui_gates = off', confGet(N, 'ui_gates'), 'off');
      has('…so only Foundation is reserved', r.out, 'the roadmap starts with phase 1 "Foundation"\n');
      const Y = plain('ui-yes', { 'a.txt': 'x\n' });
      r = gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--no-launch'], { cwd: Y, input: '\n', env });
      is('Enter = yes → ui_gates = warn', confGet(Y, 'ui_gates'), 'warn');
      has('…both phases are reserved', r.out, 'the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"');
      is('…committed with the bootstrap', gitOut(Y, ['status', '--porcelain', '--', '.gsd.conf']), '');
      r = gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--no-launch'], { cwd: Y, input: '', env });
      hasnt('a set ui_gates is not asked again', r.out, 'Does this project have screens');
    });
    it('--ui / --no-ui answer it; both together are refused; --ui keeps a strict', () => {
      const R = plain('ui-flag', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--no-ui', '--no-launch'], { cwd: R, input: '', env });
      hasnt('--no-ui: no question', r.out, 'Does this project have screens');
      is('--no-ui → off', confGet(R, 'ui_gates'), 'off');
      gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--ui', '--no-launch'], { cwd: R });
      is('--ui turns an off back on', confGet(R, 'ui_gates'), 'warn');
      writeFileSync(path.join(R, '.gsd.conf'), read(path.join(R, '.gsd.conf')).replace('ui_gates = warn', 'ui_gates = strict'));
      gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'none', '--ui', '--no-launch', '--no-commit'], { cwd: R });
      is('--ui keeps a strict', confGet(R, 'ui_gates'), 'strict');
      r = gsdt('gsdt-init', ['--provider', 'claude', '--ui', '--no-ui', '--no-launch'], { cwd: R });
      fails('--ui with --no-ui is refused', r);
    });
    it('no terminal, no flag → no question and no ui_gates key', () => {
      const R = plain('ui-noask', { 'a.txt': 'x\n' });
      const r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: R, input: '' });
      is('no question, no key', `${countLines(r.out, /Does this project have screens/)}:${confGet(R, 'ui_gates')}`, '0:');
    });
  });

  describe('gsdt-init — asks whether to study the business; the seed after the plan', () => {
    const env = { GSD_STUDY_ASK: 'always' };
    const Q = 'Should the agent study the business before each phase?';
    const base = ['--provider', 'claude', '--tracker', 'none', '--no-ui', '--no-launch'];
    it('no → study = off, committed, no line; Enter = yes → no key, the seed line; not asked again', () => {
      const N = plain('study-no', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', base, { cwd: N, input: '2\n', env });
      has('the question is asked', r.out, Q);
      is('no → study = off', confGet(N, 'study'), 'off');
      is('…committed with the bootstrap', gitOut(N, ['status', '--porcelain', '--', '.gsd.conf']), '');
      hasnt('…and no knowledge-base line', r.out, 'no knowledge base');
      const Y = plain('study-yes', { 'a.txt': 'x\n' });
      r = gsdt('gsdt-init', base, { cwd: Y, input: '\n', env });
      has('the question is asked', r.out, Q);
      is('Enter = yes → no study key', confGet(Y, 'study'), '');
      has('…the one line (no plan yet)', r.out, '⚠ no knowledge base: phases skip the business steps (study, draft, review, approve, keep) — once the plan is committed, run: gsdt-domain seed  (once, in the main checkout; or study = off in .gsd.conf to never)');
      r = gsdt('gsdt-init', base, { cwd: N, input: '', env });
      hasnt('a set study is not asked again', r.out, Q);
    });
    it('not asked: a flag, a seeded base, a plan, no terminal; --no-study keeps a set study; both flags refused', () => {
      const F = plain('study-flag', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', [...base, '--study'], { cwd: F, input: '', env });
      hasnt('--study: no question', r.out, Q);
      is('--study writes nothing', confGet(F, 'study'), '');
      r = gsdt('gsdt-init', [...base, '--no-study'], { cwd: plain('study-flag-no', { 'a.txt': 'x\n' }), input: '', env });
      hasnt('--no-study: no question', r.out, Q);
      const K = plain('study-on', { 'a.txt': 'x\n', '.gsd.conf': 'study = on\n' });
      r = gsdt('gsdt-init', [...base, '--no-study'], { cwd: K, input: '', env });
      is('--no-study keeps a set study = on', confGet(K, 'study'), 'on');
      r = gsdt('gsdt-init', base, { cwd: plain('study-key', { 'a.txt': 'x\n', '.gsd.conf': 'study = on\n' }), input: '', env });
      hasnt('a study key: no question', r.out, Q);
      r = gsdt('gsdt-init', base, { cwd: plain('study-seeded', { 'a.txt': 'x\n', '.planning/domain/INDEX.md': '# Index\n' }), input: '', env });
      hasnt('a seeded base: no question', r.out, Q);
      hasnt('…and no line', r.out, 'no knowledge base');
      r = gsdt('gsdt-init', base, { cwd: plain('study-plan', { 'a.txt': 'x\n', '.planning/ROADMAP.md': '# Roadmap\n\n### Phase 1: one\n' }), input: '', env });
      hasnt('a plan: no question', r.out, Q);
      has('…but the line, with the command', r.out, '⚠ no knowledge base: phases skip the business steps (study, draft, review, approve, keep) — run: gsdt-domain seed  (once');
      r = gsdt('gsdt-init', base, { cwd: plain('study-notty', { 'a.txt': 'x\n' }), input: '' });
      hasnt('no terminal, no switch: no question', r.out, Q);
      has('…the line', r.out, 'no knowledge base');
      fails('--study with --no-study is refused', gsdt('gsdt-init', [...base, '--study', '--no-study'], { cwd: F }));
    });

    // a fake agent: the planning session writes (and with COMMIT=1 commits) a roadmap; the seed session
    // (on a batch-*-domain-seed branch) writes the knowledge base and the report (SEED=report), and with
    // SEED=land also puts them on main, as a landed seed would
    const agentLog = path.join(W, 'seed-agent.log');
    const seedAgent = (): void => {
      stubNode(
        STUB,
        'claude',
        `const fs = require('fs'); const cp = require('child_process');
const g = (...a) => cp.execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const br = g('branch', '--show-current');
fs.appendFileSync(${JSON.stringify(agentLog)}, 'argv: ' + process.argv.slice(2).join(' ') + '\\ncwd: ' + process.cwd() + '\\nbranch: ' + br + '\\n');
if (br.endsWith('-domain-seed')) {
  if (process.env.SEED === 'report' || process.env.SEED === 'land') {
    fs.mkdirSync('.planning/domain', { recursive: true });
    fs.writeFileSync('.planning/domain/INDEX.md', '# Index\\n');
    fs.writeFileSync('.planning/domain/SEED-REPORT.md', '# Seed report\\n\\n## Missing\\n\\nnothing found\\n');
    g('add', '-A'); g('commit', '-qm', 'seed');
  }
  if (process.env.SEED === 'land') {
    const main = g('worktree', 'list', '--porcelain').split('\\n')[0].slice(9);
    cp.execFileSync('git', ['-C', main, 'merge', '-q', '--ff-only', br]);
  }
} else {
  fs.mkdirSync('.planning', { recursive: true });
  fs.writeFileSync('.planning/ROADMAP.md', '# Roadmap\\n\\n### Phase 1: Foundation\\n\\n### Phase 2: catalog\\n');
  if (process.env.COMMIT === '1') { g('add', '-A', '.planning'); g('commit', '-qm', 'plan'); }
}
`,
      );
    };
    const seedOf = (R: string): string => gitOut(R, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/batch-*-domain-seed']);
    it('yes, in a terminal: the plan, then the seed in its own worktree (lands itself when clean), its report named', { skip: NO_PTY }, () => {
      seedAgent();
      rmSync(agentLog, { force: true });
      const R = plain('seed-auto', { 'package.json': '{}\n' });
      const r = inTty(`cd '${R}' && COMMIT=1 SEED=report gsdt-init --provider claude --tracker none --no-ui --study; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      has('the line before the seed', r.out, '▶ next: the knowledge base (the agent studies the business once; it lands by itself when done)');
      const br = seedOf(R);
      has('a batch-<date>-domain-seed worktree', br, /^batch-\d{4}-\d{2}-\d{2}-domain-seed$/);
      const log = readLf(agentLog);
      has('the seed session got /gsdt-domain seed --finish', log, /^argv: .*\/gsdt-domain seed --finish$/m);
      has('…in the seed worktree', log, `branch: ${br}`);
      has('the launch line', r.out, `a clean seed lands by itself (--finish); if it does not: gsdt-finish ${br}`);
      has('not landed (the fake agent did not finish)', r.out, `the knowledge base is not landed yet (branch ${br}) — later: gsdt-domain seed --resume, then gsdt-finish ${br}`);
      has("the report, in the seed's worktree", r.out, new RegExp(`• the seed's report \\(missing, wrong, better\\): .*${br}/\\.planning/domain/SEED-REPORT\\.md`));
      has('then the closing lines', r.out, 'plan ready: 2 phase');
      has('…and Next', r.out, 'gsdt-start -p 1');
      ok('the seed comes before the closing lines', r.out.indexOf('▶ next: the knowledge base') < r.out.indexOf('plan ready'));
    });
    it('a seed that landed: "seeded", the report on the base', { skip: NO_PTY }, () => {
      seedAgent();
      const R = plain('seed-land', { 'package.json': '{}\n' });
      const r = inTty(`cd '${R}' && COMMIT=1 SEED=land gsdt-init --provider claude --tracker none --no-ui --study; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      has('seeded', r.out, '✔ knowledge base seeded: each phase studies its field first');
      has('the report, in the main checkout', r.out, `• the seed's report (missing, wrong, better): ${R}/.planning/domain/SEED-REPORT.md`);
      hasnt('no warning line', r.out, '⚠ no knowledge base');
    });
    it('the seed cannot start (.planning/ not committed): its reason, "later", exit 0; no report line', { skip: NO_PTY }, () => {
      seedAgent();
      const R = plain('seed-refused', { 'package.json': '{}\n' });
      const r = inTty(`cd '${R}' && SEED=report gsdt-init --provider claude --tracker none --no-ui --study; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      has('the reason', r.out, "'.planning/' is not committed");
      has('…later', r.out, '  later: gsdt-domain seed\n');
      is('no seed worktree', seedOf(R), '');
      hasnt('no report line', r.out, "seed's report");
      has('the closing lines', r.out, 'plan ready');
    });
    it('--no-launch or --no-study in a terminal: no seed; --no-launch prints the line', { skip: NO_PTY }, () => {
      seedAgent();
      const R = plain('seed-nolaunch', { 'package.json': '{}\n' });
      let r = inTty(`cd '${R}' && COMMIT=1 SEED=report gsdt-init --provider claude --tracker none --no-ui --study --no-launch; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      is('no seed', seedOf(R), '');
      has('the line', r.out, '⚠ no knowledge base: phases skip the business steps');
      const N = plain('seed-nostudy', { 'package.json': '{}\n' });
      r = inTty(`cd '${N}' && COMMIT=1 SEED=report gsdt-init --provider claude --tracker none --no-ui --no-study; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      is('no seed', seedOf(N), '');
      hasnt('no line', r.out, 'no knowledge base');
      rmStub('claude');
    });
  });

  describe('gsdt-init — opens the planning session, then checks the plan', () => {
    const initArgs = path.join(W, 'init-args');
    // a fake agent: records its argv; with PLAN=1 it writes a roadmap that starts with the reserved
    // phases, as /gsd-new-project would; with PLAN=2 one that does not
    const agent = (): void => {
      stubNode(
        STUB,
        'claude',
        `const fs = require('fs');
fs.writeFileSync(${JSON.stringify(initArgs)}, process.argv.slice(2).join(' ') + '\\n');
if (process.env.PLAN === '1' || process.env.PLAN === '2') {
  fs.mkdirSync('.planning', { recursive: true });
  const reserved = process.env.PLAN === '1' ? '### Phase 1: Foundation\\n\\n### Phase 2: Design system\\n\\n' : '';
  fs.writeFileSync('.planning/ROADMAP.md', '# Roadmap\\n\\n' + reserved + '### Phase 3: catalog\\n\\n### Phase 4: cart\\n');
}
if (process.env.STACK === '1') {
  const cp = require('child_process');
  cp.execFileSync('gsdt-stack', ['init']);
  const f = '.planning/STACK-CHOICE.md';
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^<!-- gsd:stack-stub.*\\n/m, '').replace('## Parts\\n', '## Parts\\n- database: Postgres — SQL\\n'));
  cp.execFileSync('gsdt-stack', ['approve', '--by', 'test']);
}
`,
      );
    };
    it('in a terminal it runs the session, and the plan is there → exit 0', { skip: NO_PTY }, () => {
      agent();
      const R = plain('plan', { 'a.txt': 'x\n' });
      const r = inTty(`cd '${R}' && PLAN=1 gsdt-init --provider claude --tracker none --no-study --ui`);
      is('in a terminal it runs the session, and the plan is there → exit 0', r.status, 0);
      has('…the session got /gsd-new-project', read(initArgs), 'gsd-new-project');
      has('…it says what the roadmap starts with', r.out, 'the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"');
      has('…it says the plan is ready', r.out, 'plan ready: 4 phase');
      has('…and names the first phase', r.out, 'gsdt-start -p 1');
      has('…a new project whose stack is not approved: one line', r.out, '⚠ the tech stack is not approved by the owner yet (.planning/STACK-CHOICE.md is missing) — the Foundation phase asks first (its stack step)');
      // the session filled and approved the stack: no line
      const S = plain('plan-stack', { 'a.txt': 'x\n' });
      const s2 = inTty(`cd '${S}' && PLAN=1 STACK=1 gsdt-init --provider claude --tracker none --no-study --ui; echo rc=$?`);
      has('…approved in the session: exit 0', s2.out, 'rc=0');
      has('…plan ready', s2.out, 'plan ready: 4 phase');
      hasnt('…and no stack line', s2.out, 'the tech stack is not approved');
    });
    it('a roadmap without the reserved phases → a warning with the fix, not "plan ready"', { skip: NO_PTY }, () => {
      agent();
      const R = plain('unreserved', { 'a.txt': 'x\n' });
      let r = inTty(`cd '${R}' && PLAN=2 gsdt-init --provider claude --tracker none --no-study --ui; echo rc=$?`);
      has('an empty repo with screens: both phases are missed', r.out, 'phase 1 should be "Foundation" — it is "catalog"');
      has('…the second too', r.out, 'phase 2 should be "Design system" — it is "cart"');
      has('…with what to tell the agent', r.out, 'make phase 1 "Foundation" and phase 2 "Design system" in the roadmap');
      hasnt('…and no "plan ready"', r.out, 'plan ready');
      hasnt('…nor the line that starts the wrong phase 1', r.out, 'gsdt-start -p');
      has('…a warning: exit 0', r.out, 'rc=0');
      // a repo that has a project and no screens reserves nothing: the same roadmap is ready
      const C = plain('unreserved-code', { 'package.json': '{}\n' });
      r = inTty(`cd '${C}' && PLAN=2 gsdt-init --provider claude --tracker none --no-study --no-ui`);
      hasnt('code and no screens: nothing reserved', r.out, 'the roadmap starts with');
      has('…so the plan is ready', r.out, 'plan ready: 2 phase');
      hasnt('…and a repo with code gets no stack line', r.out, 'the tech stack is not approved');
    });
    it('a session closed with no ROADMAP → exit 1; --no-launch only prints', { skip: NO_PTY }, () => {
      agent();
      const R = plain('quit', { 'a.txt': 'x\n' });
      let r = inTty(`cd '${R}' && gsdt-init --provider claude --tracker none --no-study --ui; echo rc=$?`);
      has('a session closed with no ROADMAP → exit 1', r.out, 'rc=1');
      has('…saying to run gsdt-init again', r.out, 'Run gsdt-init again');
      rmSync(initArgs, { force: true });
      r = inTty(`cd '${R}' && gsdt-init --provider claude --tracker none --no-study --ui --no-launch`);
      ok('--no-launch only prints', !exists(initArgs));
      has('…the command', r.out, 'Next:');
      rmStub('claude');
    });
  });
});

describe('gsdt-finish --pr — push + open a PR, keep the worktree', () => {
  it('pushes the branch, opens a PR with gh, merges nothing', () => {
    const R = path.join(W, 'pr');
    const wt = path.join(W, 'pr-wt');
    project(R);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    write(path.join(wt, 'f.txt'), 'feature\n');
    commit(wt, 'feature');
    writeFileSync(GH_LOG, '');
    const r = gsdt('gsdt-finish', ['1', '--pr'], { cwd: R });
    is('--pr succeeds', r.status, 0);
    ok('…branch pushed', git(W, ['--git-dir', `${R}.git`, 'rev-parse', '-q', '--verify', 'refs/heads/phase-1-catalog']).status === 0, r.out.split('\n').slice(-4).join('\n'));
    has('…gh pr create, base main', read(GH_LOG), /pr create.*--base main/);
    has('…head is the phase branch', read(GH_LOG), '--head phase-1-catalog');
    ok('…worktree kept', isDir(wt));
    is('…nothing merged into main', countLines(gitOut(R, ['log', '--oneline', 'main']), /feature/), 0);
  });
});

describe('gsdt-finish — flow = strict refuses a phase without the test audit', () => {
  it('refuses without the audit, then lands once audited', () => {
    const R = path.join(W, 'audit');
    const wt = path.join(W, 'audit-wt');
    project(R);
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\nflow = strict\n');
    commit(R, 'strict');
    gitOk(R, ['push', '-q']);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    mkdirSync(path.join(wt, '.planning', 'phases', '01-catalog'), { recursive: true });
    write(path.join(wt, 'f.txt'), 'feature\n');
    commit(wt, 'feature');
    const before = gitOut(R, ['rev-parse', 'HEAD']);
    let r = fails('finish refuses without 01-VALIDATION.md', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    has('…names the step', r.out, '/gsd-validate-phase 1');
    is('…nothing merged', gitOut(R, ['rev-parse', 'HEAD']), before);
    r = fails('--pr refuses too', gsdt('gsdt-finish', ['1', '--pr'], { cwd: R }));
    has('…and opens no PR', r.out, 'no PR was opened');
    write(path.join(wt, '.planning', 'phases', '01-catalog', '01-VALIDATION.md'), '---\nnyquist_compliant: false\n---\n');
    commit(wt, 'draft');
    fails("the plan's draft does not count", gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    r = gsdt('gsdt-finish', ['1', '--pr'], { cwd: R, env: { GSD_SKIP_GUARD: '1' } });
    is('GSD_SKIP_GUARD=1 skips the gate (--pr opens the PR)', r.status, 0);
    git(R, ['branch', '-q', '--unset-upstream', 'phase-1-catalog']); // the PR push tracked it; the merge path below expects none
    write(path.join(wt, '.planning', 'phases', '01-catalog', '01-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n');
    commit(wt, 'audited');
    r = gsdt('gsdt-wt-finish', ['1'], { cwd: R });
    is('audited → finish lands', r.status, 0);
    is('…the feature is on main', countLines(gitOut(R, ['log', '--oneline', 'main']), /feature/), 1);
  });
});

describe('finish — the gates read the branch when its worktree is gone', () => {
  it('--pr and the merge path still refuse a missing audit, leaving no throwaway worktree', () => {
    const R = path.join(W, 'gone');
    const wt = path.join(W, 'gone-wt');
    project(R);
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\nflow = strict\n');
    commit(R, 'strict');
    gitOk(R, ['push', '-q']);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
    write(path.join(wt, 'f.txt'), 'feature\n');
    commit(wt, 'feature');
    gitOk(R, ['worktree', 'remove', wt]);
    const r = fails('--pr with no worktree still refuses a missing audit', gsdt('gsdt-finish', ['1', '--pr'], { cwd: R }));
    has('…names the step', r.out, '/gsd-validate-phase 1');
    fails('…and so does the merge path', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    is('…leaving no throwaway worktree', linesOf(gitOut(R, ['worktree', 'list'])).length, 1);
  });
});

describe('finish — files the tests leave behind do not stop the cleanup', () => {
  it('finish succeeds, says what it removed, removes the worktree and branch', () => {
    const R = path.join(W, 'leftover');
    project(R);
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = mkdir -p cov && echo a > cov/out\n');
    commit(R, 'tests');
    gitOk(R, ['push', '-q']);
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    const wt = worktreeOf(R, 'phase-1-');
    write(path.join(wt, 'f.txt'), 'x\n');
    commit(wt, 'feat');
    const r = gsdt('gsdt-wt-finish', ['1'], { cwd: R });
    is('finish succeeds', r.status, 0);
    has('…saying what it removed', r.out, 'cov/');
    ok('…worktree removed', !isDir(wt), r.out.split('\n').slice(-3).join('\n'));
    is('…branch deleted', linesOf(gitOut(R, ['branch', '--list', 'phase-1-*'])).length, 0);
  });
});

describe('finish — a phase merged with every plan run but its ROADMAP row unticked', () => {
  const setup = (name: string, tick: boolean): { R: string; wt: string } => {
    const R = path.join(W, name);
    const wt = path.join(W, `${name}-wt`);
    project(R);
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\nflow = strict\n');
    commit(R, 'strict');
    gitOk(R, ['push', '-q']);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    const pd = path.join(wt, '.planning', 'phases', '01-catalog');
    mkdirSync(pd, { recursive: true });
    write(path.join(pd, '01-01-PLAN.md'), 'plan\n');
    write(path.join(pd, '01-01-SUMMARY.md'), 'done\n');
    write(path.join(pd, '01-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n## Validation Audit\n');
    write(path.join(pd, '01-VERIFICATION.md'), '---\nstatus: human_needed\n---\n');
    write(path.join(wt, '.planning', 'ROADMAP.md'), `# Roadmap\n- [${tick ? 'x' : ' '}] **Phase 1: catalog** - x\n### Phase 1: catalog\n`);
    write(path.join(wt, 'f.txt'), 'feature\n');
    commit(wt, 'feature');
    return { R, wt };
  };
  it('warns (naming VERIFICATION and UAT states) and still lands, repeating a short line at the end', () => {
    const { R } = setup('unverified', false);
    const r = gsdt('gsdt-wt-finish', ['1'], { cwd: R });
    is('finish succeeds even with flow = strict', r.status, 0);
    has('…warns', r.out, 'every plan ran, but its ROADMAP checklist row is not ticked');
    has('…names the VERIFICATION state', r.out, '01-VERIFICATION.md: human_needed');
    has('…and the UAT state', r.out, 'UAT: missing');
    has('…and the fix', r.out, '/gsd-verify-work 1 in the phase worktree');
    ok('…ends with the short line', r.out.trimEnd().endsWith('merged but not marked complete — /gsd-verify-work 1'), r.out.slice(-200));
    is('…the feature is on main', countLines(gitOut(R, ['log', '--oneline', 'main']), /feature/), 1);
  });
  it('is silent when the row is ticked', () => {
    const { R } = setup('verified', true);
    const r = gsdt('gsdt-wt-finish', ['1'], { cwd: R });
    is('finish succeeds', r.status, 0);
    ok('…no warning', !r.out.includes('not marked complete') && !r.out.includes('not ticked'), r.out);
  });
});

describe('finish — a gsdt-batch worktree (batch-*)', () => {
  const R = path.join(W, 'batch');
  const BB = 'batch-2026-11-09-fix-labels';
  const bw = path.join(W, 'batch-worktrees', BB);
  it('gsdt-wt-new --batch makes a clean worktree off main, and reuses it', () => {
    project(R);
    // strict gates on: a batch has no phase folder, and must land anyway
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\nflow = strict\nui_gates = strict\n');
    commit(R, 'strict');
    gitOk(R, ['push', '-q']);
    fails('gsdt-wt-new --batch refuses a name that is not batch-…', gsdt('gsdt-wt-new', ['--batch', 'fix-labels'], { cwd: R }));
    let r = gsdt('gsdt-wt-new', ['--batch', BB], { cwd: R });
    is('gsdt-wt-new --batch makes the worktree', r.status, 0);
    is('…on its own branch, off main', `${gitOut(bw, ['branch', '--show-current'])}:${gitOut(R, ['merge-base', 'main', BB])}`, `${BB}:${gitOut(R, ['rev-parse', 'main'])}`);
    is('…no ROADMAP change', linesOf(gitOut(R, ['status', '--porcelain'])).length, 0);
    is('…and a clean worktree', linesOf(gitOut(bw, ['status', '--porcelain'])).length, 0);
    r = gsdt('gsdt-wt-new', ['--batch', BB], { cwd: R });
    has('…reused when run again', r.out, 'already has a worktree');
  });
  it('--pr from inside the batch worktree keeps it; gsdt-finish with no argument lands it', () => {
    write(path.join(bw, 'f.txt'), 'label\n');
    commit(bw, 'fix: labels');
    writeFileSync(GH_LOG, '');
    let r = gsdt('gsdt-finish', ['--pr'], { cwd: bw });
    is('--pr from inside the batch worktree', r.status, 0);
    has('…head is the batch branch', read(GH_LOG), `--head ${BB}`);
    ok('…worktree kept', isDir(bw));
    is('…nothing merged into main', countLines(gitOut(R, ['log', '--oneline', 'main']), /fix: labels/), 0);
    git(R, ['branch', '-q', '--unset-upstream', BB]);
    r = gsdt('gsdt-finish', [], { cwd: bw });
    is('gsdt-finish with no argument lands it', r.status, 0);
    is('…the fix is on main', countLines(gitOut(R, ['log', '--oneline', 'main']), /fix: labels/), 1);
    is('…and pushed', countLines(git(W, ['--git-dir', `${R}.git`, 'log', '--oneline', 'main']).stdout, /fix: labels/), 1);
    ok('…worktree removed', !isDir(bw), r.out.split('\n').slice(-3).join('\n'));
    is('…branch deleted', linesOf(gitOut(R, ['branch', '--list', BB])).length, 0);
  });
  it('failing tests stop a batch finish', () => {
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = false\n');
    commit(R, 'failing');
    gitOk(R, ['push', '-q']);
    gsdt('gsdt-wt-new', ['--batch', `${BB}-2`], { cwd: R });
    write(path.join(`${bw}-2`, 'g.txt'), 'y\n');
    commit(`${bw}-2`, 'fix: other');
    const before = gitOut(R, ['rev-parse', 'main']);
    const r = fails('failing tests stop a batch finish', gsdt('gsdt-finish', [`${BB}-2`], { cwd: R }));
    has('…naming the batch worktree', r.out, 'removing the batch worktree');
    is('…nothing merged', gitOut(R, ['rev-parse', 'main']), before);
    ok('…worktree kept', isDir(`${bw}-2`));
  });
});

describe('phase branches — a slug ending in -pr, a worktree deleted by hand', () => {
  it('a phase titled "improve PR" gets phase-1-improve-pr, is re-created, and finishes', () => {
    const R = path.join(W, 'slugpr');
    project(R);
    write(path.join(R, '.planning', 'ROADMAP.md'), '# Roadmap\n\n### Phase 1: improve PR\n');
    commit(R, 'title');
    gitOk(R, ['push', '-q']);
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    const wt = path.join(W, 'slugpr-worktrees', 'phase-1-improve-pr');
    ok("a phase titled 'improve PR' gets phase-1-improve-pr", isDir(wt));
    rmSync(wt, { recursive: true, force: true });
    const r = gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    is('a deleted worktree folder is re-created', `${r.status}:${isDir(wt) ? 'yes' : ''}`, '0:yes');
    write(path.join(wt, 'f.txt'), 'x\n');
    commit(wt, 'feat');
    is('…and the -pr phase finishes', gsdt('gsdt-wt-finish', ['1'], { cwd: R }).status, 0);
    gitOk(R, ['branch', '-q', 'phase-2-thing']);
    gitOk(R, ['branch', '-q', 'phase-2-thing-pr']);
    is('a real /gsd-pr-branch helper is still skipped', phaseBranch(R, '2'), 'phase-2-thing');
    fails('…and finishing it by name is refused', gsdt('gsdt-wt-finish', ['phase-2-thing-pr'], { cwd: R }));
  });
});

describe("origin without the base branch, gsdt-start -p after another machine's claim", () => {
  it('an empty origin is refused with a hint (start and wt-finish)', () => {
    const R = path.join(W, 'noorigin');
    gitOk(W, ['init', '-q', '--bare', '-b', 'main', `${R}.git`]);
    mkdirSync(path.join(R, '.planning', 'phases'), { recursive: true });
    gitOk(R, ['init', '-qb', 'main']);
    write(path.join(R, '.planning', 'ROADMAP.md'), '# Roadmap\n\n### Phase 1: catalog\n');
    write(path.join(R, '.gsd.conf'), 'install = none\ntest = none\n');
    commit(R, 'init');
    gitOk(R, ['remote', 'add', 'origin', `${R}.git`]);
    let r = fails('gsdt-start on an empty origin refuses', start(R, ['-n', 'next', '--no-launch']));
    has("…saying to push the base branch", r.out, "origin has no 'main' branch");
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    r = fails('gsdt-wt-finish on an empty origin refuses', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    has('…with the same hint', r.out, "origin has no 'main' branch");
  });
  it('gsdt-start -p sees a phase claimed elsewhere', () => {
    const R = path.join(W, 'attach');
    project(R);
    const other = path.join(W, 'attach-other');
    gitOk(W, ['clone', '-q', `${R}.git`, other]);
    write(path.join(other, '.planning', 'ROADMAP.md'), read(path.join(other, '.planning', 'ROADMAP.md')) + '\n### Phase 2: other\n');
    commit(other, 'claim2');
    gitOk(other, ['push', '-q']);
    is('gsdt-start -p sees a phase claimed elsewhere', start(R, ['-p', '2', '--no-launch']).status, 0);
  });
});

describe('worktree.baseRef = head — a wave\'s plans can run in parallel', () => {
  // gsd-core's base-check reads it from the PHASE worktree's .claude/ (or the user's ~/.claude) — an empty
  // HOME, so this machine's settings do not count.
  const brhome = path.join(W, 'brhome');
  mkdirSync(brhome, { recursive: true });
  const bh = { CLAUDE_CONFIG_DIR: undefined, HOME: brhome, USERPROFILE: brhome };
  const baseref = (dir: string): unknown => {
    try {
      return (JSON.parse(readFileSync(path.join(dir, '.claude', 'settings.local.json'), 'utf8')) as { worktree?: { baseRef?: unknown } }).worktree?.baseRef;
    } catch {
      return undefined;
    }
  };
  it('gsdt-start: the new worktree has worktree.baseRef = head, keeping the copied permissions', () => {
    const R = path.join(W, 'baseref');
    project(R);
    write(path.join(R, '.gitignore'), '.claude/settings.local.json\n');
    commit(R, 'ignore');
    gitOk(R, ['push', '-q']);
    write(path.join(R, '.claude', 'settings.local.json'), '{"permissions":{"allow":["Bash(ls)"]}}\n');
    start(R, ['-n', 'cart', '--no-launch'], bh);
    const wt = worktreeOf(R, 'phase-2-');
    is('gsdt-start: the new worktree has worktree.baseRef = head', baseref(wt), 'head');
    is('…keeping the copied permissions', (JSON.parse(read(path.join(wt, '.claude', 'settings.local.json'))) as { permissions: { allow: string[] } }).permissions.allow[0], 'Bash(ls)');
    is("…the main checkout's copy is untouched", baseref(R), undefined);
    is('…and the worktree stays clean', gitOut(wt, ['status', '--porcelain']), '');
    rmSync(path.join(wt, '.claude', 'settings.local.json'));
    start(R, ['-p', '2', '--no-launch'], bh);
    is('gsdt-start -p adds it to a reused worktree without it', baseref(wt), 'head');
    write(path.join(wt, '.claude', 'settings.local.json'), '{"worktree":{"baseRef":"origin"}}\n');
    const r = start(R, ['-p', '2', '--no-launch'], bh);
    is("another value is the user's: kept", baseref(wt), 'origin');
    has('…and said', r.out, 'keeps worktree.baseRef = "origin"');
  });
  it("no .gitignore line: still set (the repo's exclude list covers it)", () => {
    const R = path.join(W, 'baseref-noignore');
    project(R);
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R, env: bh });
    const wt = path.join(W, 'baseref-noignore-worktrees', 'phase-1-catalog');
    is("no .gitignore line: still set (the repo's exclude list covers it)", baseref(wt), 'head');
    is('…and the worktree stays clean', gitOut(wt, ['status', '--porcelain']), '');
  });
  it('a TRACKED settings.local.json is not changed', () => {
    const R = path.join(W, 'baseref-tracked');
    project(R);
    write(path.join(R, '.claude', 'settings.local.json'), '{}\n');
    gitOk(R, ['add', '-f', '.claude/settings.local.json']);
    commit(R, 'tracked');
    gitOk(R, ['push', '-q']);
    const r = gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R, env: bh });
    const wt = path.join(W, 'baseref-tracked-worktrees', 'phase-1-catalog');
    is('a TRACKED settings.local.json is not changed', gitOut(wt, ['status', '--porcelain']), '');
    has('…and said', r.out, 'is tracked by git');
  });
});

describe('a signal stops a command that holds the lock (TS port review, 2026-11-12)', () => {
  const R = path.join(W, 'sig');
  let wt = '';
  it('set up: a finished phase whose test command takes a while', { skip: WIN && 'POSIX signals' }, () => {
    project(R);
    write(path.join(R, '.gsd.conf'), `install = none\ntest = touch "${fwd(path.join(W, 'sig-started'))}"; sleep 4\n`);
    commit(R, 'tests');
    gitOk(R, ['push', '-q']);
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    wt = worktreeOf(R, 'phase-1-');
    write(path.join(wt, 'f.txt'), 'x\n');
    commit(wt, 'feat');
  });
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    it(`${sig} → the command stops at once, nothing merged, worktree kept`, { skip: WIN && 'POSIX signals: kill(SIGTERM/SIGINT) is a hard kill on Windows' }, async () => {
      // gsdt-wt-finish gets the signal while its tests run
      rmSync(path.join(W, 'sig-started'), { force: true });
      const before = gitOut(R, ['rev-parse', 'main']);
      const child = spawn(process.execPath, [LAUNCH, 'wt-finish', '1'], { cwd: R, env: envOf(), stdio: 'ignore' });
      const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
      for (let n = 0; n < 100 && !exists(path.join(W, 'sig-started')); n++) await sleep(100);
      const t0 = Date.now();
      child.kill(sig);
      const r = await exited;
      const took = (Date.now() - t0) / 1000;
      await sleep(5000); // let the orphaned test command end
      is(`${sig} → the command stops at once`, `${r.signal}:${took < 3 ? 'fast' : ''}`, `${sig}:fast`);
      is('…nothing merged', gitOut(R, ['rev-parse', 'main']), before);
      is('…origin untouched', git(W, ['--git-dir', `${R}.git`, 'rev-parse', 'main']).stdout.trim(), before);
      ok('…worktree kept', isDir(wt));
    });
  }
  it('…the next command reclaims the lock it left', { skip: WIN && 'POSIX signals' }, () => {
    const r = gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    has('…the next command reclaims the lock it left', r.out, 'reclaimed stale gsd lock');
  });
});

describe('a launched session gets the signals bash\'s exec gave it', () => {
  const R = path.join(W, 'sigl');
  const f = (n: string): string => path.join(W, n);
  const agent = (): void => {
    stubSh(
      STUB,
      'claude',
      `#!/usr/bin/env bash
trap 'echo term > "${f('claude-sig')}"; exit 0' TERM
trap 'echo int >> "${f('claude-int')}"' INT
echo $$ > "${f('claude-pid')}"
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do sleep 0.1; done
echo done > "${f('claude-done')}"; exit 7
`,
    );
  };
  /** the signal goes to the gsdt launcher only, not the session */
  const launchSig = async (sig: NodeJS.Signals, what: string): Promise<void> => {
    for (const n of ['claude-sig', 'claude-int', 'claude-pid', 'claude-done', 'l-pid', 'l-rc']) rmSync(f(n), { force: true });
    const tty = inTtyAsync(`cd '${R}' && { perl -e '$SIG{INT}="DEFAULT"; exec @ARGV' ${what} < /dev/tty & echo $! > '${f('l-pid')}'; wait $!; echo $? > '${f('l-rc')}'; }`);
    for (let n = 0; n < 100 && !exists(f('claude-pid')); n++) await sleep(100);
    process.kill(Number(read(f('l-pid')).trim()), sig);
    await tty.done;
  };
  const cat = (n: string): string => (exists(f(n)) ? read(f(n)).trim() : '');
  it('gsdt-start: a TERM reaches the session', { skip: NO_PTY }, async () => {
    agent();
    project(R);
    await launchSig('SIGTERM', 'gsdt-start -p 1');
    is('gsdt-start: a TERM reaches the session', cat('claude-sig'), 'term');
  });
  it('gsdt-batch: an INT to it alone neither kills it nor the session', { skip: NO_PTY }, async () => {
    await launchSig('SIGINT', "gsdt-batch '- fix a typo'");
    is('gsdt-batch: an INT to it alone neither kills it nor the session', `${cat('claude-done')}:${cat('l-rc')}`, 'done:7');
    rmStub('claude');
  });
});

describe('gsdt-start — losing a claim race keeps uncommitted work in the main checkout', () => {
  it('the claim is renumbered and pushed; the uncommitted edit is still there', () => {
    const R = path.join(W, 'race');
    project(R);
    write(path.join(R, 'notes.txt'), 'local edit\n');
    commit(R, 'notes');
    gitOk(R, ['push', '-q']);
    const other = path.join(W, 'race-other');
    gitOk(W, ['clone', '-q', `${R}.git`, other]);
    write(
      path.join(R, '.git', 'hooks', 'pre-push'),
      `#!/bin/sh
[ -e "${fwd(path.join(W, 'raced'))}" ] && exit 0
touch "${fwd(path.join(W, 'raced'))}"
cd "${fwd(other)}" && printf '\\n### Phase 2: theirs\\n' >> .planning/ROADMAP.md && git commit -qam theirs && git push -q origin main
exit 1
`,
      0o755,
    );
    write(path.join(R, 'notes.txt'), 'uncommitted edit\n');
    const r = start(R, ['-n', 'mine', '--no-launch']);
    is('the claim is renumbered and pushed', `${r.status}:${countLines(originShow(R, 'main:.planning/ROADMAP.md'), /^### Phase 3: mine/)}`, '0:1');
    has('…after losing phase 2', r.out, 'renumbering');
    is('…and the uncommitted edit is still there', readLf(path.join(R, 'notes.txt')).replace(/\n+$/, ''), 'uncommitted edit');
  });
});

describe('finish — a stray untracked file in .planning/ does not strand the merge', () => {
  it('finish succeeds, the merge is on origin, the stray file is left alone', () => {
    const R = path.join(W, 'stray');
    project(R);
    gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R });
    const wt = worktreeOf(R, 'phase-1-');
    write(path.join(wt, 'f.txt'), 'x\n');
    commit(wt, 'feat');
    write(path.join(R, '.planning', 'scratch.md'), 'notes\n');
    const r = gsdt('gsdt-wt-finish', ['1'], { cwd: R });
    is('finish succeeds', r.status, 0);
    is('…the merge is on origin', originShow(R, 'main:f.txt').replace(/\n+$/, ''), 'x');
    is('…the stray file is left alone', readLf(path.join(R, '.planning', 'scratch.md')).replace(/\n+$/, ''), 'notes');
  });
});

// ── lints ────────────────────────────────────────────────────────────────────

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    out.push(p);
    if (statSync(p).isDirectory()) walk(p, out);
  }
  return out;
}
const filesIn = (dir: string, re: RegExp): string[] => (existsSync(path.join(PKG, dir)) ? readdirSync(path.join(PKG, dir)).filter((n) => re.test(n)).map((n) => path.join(dir, n)) : []);

describe('lint — bash 3.2 traps', () => {
  it('no $VAR directly followed by a non-ASCII character', () => {
    // macOS bash 3.2 in a UTF-8 locale reads "$VAR…" as a variable named VAR plus the first byte of "…" →
    // "unbound variable" under set -u. Worse, with the lock's EXIT trap installed the script then exits 0, so the
    // crash looks like success. Always brace a variable that touches a non-ASCII character: ${VAR}…
    const files = [
      ...filesIn('bin', /.*/),
      ...filesIn('lib', /\.sh$/),
      'install.sh',
      ...filesIn('tools', /\.sh$/),
      ...filesIn(path.join('shims', 'scripts'), /\.sh$/),
      ...filesIn(path.join('shims', 'scripts', 'hooks'), /\.sh$/),
    ].filter((f) => existsSync(path.join(PKG, f)) && statSync(path.join(PKG, f)).isFile());
    const risky: string[] = [];
    for (const f of files) {
      readFileSync(path.join(PKG, f), 'latin1')
        .split('\n')
        .forEach((l, i) => {
          if (/\$[A-Za-z_][A-Za-z0-9_]*[^\x20-\x7e\t\n\v\f\r]/.test(l)) risky.push(`${f}:${i + 1}:${l}`);
        });
    }
    is('no $VAR directly followed by a non-ASCII character', risky.join('\n'), '');
  });
});

describe('lint — gsd-* is gsd-core\'s prefix (0.10.0)', () => {
  // Our commands are gsdt-*: a gsd-* one could clash with a gsd-core skill.
  const OLD_RE = /(^|[^/A-Za-z0-9_.-])gsd-(init|start|list|finish|doctor|update|bootstrap-repo|planning-repair|tracker|ui|codex-wait|batch|batch-report|wt-new|wt-finish|worktree-guard|flow-next|planning-merge|derive-port|rules|migrate)([^A-Za-z0-9-]|$)/;
  it('no command or shim is named gsd-*', () => {
    const old = [...walk(path.join(PKG, 'bin')), ...walk(path.join(PKG, 'shims'))].filter((p) => path.basename(p).startsWith('gsd-'));
    is('no command or shim is named gsd-*', old.join('\n'), '');
  });
  it('no shim names an old command', () => {
    // Shims and generated text must never send anyone to an old command.
    const hits: string[] = [];
    for (const p of walk(path.join(PKG, 'shims'))) {
      if (!statSync(p).isFile()) continue;
      readFileSync(p, 'utf8')
        .split('\n')
        .forEach((l, i) => {
          if (OLD_RE.test(l)) hits.push(`${path.relative(PKG, p)}:${i + 1}:${l}`);
        });
    }
    is('no shim names an old command', hits.join('\n'), '');
  });
  it('no rule or instruction block names an old command', () => {
    const blocks = [rulesText('on'), canonicalBlock('claude,codex', 'claude', 'main', 'x-worktrees'), providerEntryBlock('claude'), providerEntryBlock('codex,custom')].join('\n');
    const hits = blocks.split('\n').filter((l) => OLD_RE.test(l));
    is('no rule or instruction block names an old command', hits.join('\n'), '');
  });
});

describe('the gsdt-idea skill — the step before gsdt-start', () => {
  const SK = path.join(PKG, 'skills/gsdt-idea/SKILL.md');
  const FLOW = path.join(PKG, 'skills/gsdt-flow/SKILL.md');
  it('says what it never does, and hands over a command', () => {
    ok('skills/gsdt-idea/SKILL.md exists', existsSync(SK));
    const sk = read(SK);
    has('its name', sk, /^name: gsdt-idea$/);
    has('it takes words, a ticket id or a ticket URL', sk, 'Takes plain words, a ticket id or a ticket URL');
    has('it never claims: gsdt-start is printed, not run', sk, 'Never run `gsdt-start`');
    has('…and says so again at the hand-over', sk, 'Print the command; do not run it.');
    has('it writes nothing to the repo', sk, '**It writes nothing to the repo.**');
    has('it does not run gsd-explore (that one commits in the checkout)', sk, 'Do not run `gsd-explore`');
    has('no ticket without a yes to the exact text', sk, 'without a yes to the exact text');
    has('a failed ticket lookup never becomes "create one"', sk, 'A failed lookup is never a reason');
    has('it never invents product intent', sk, '**Never invent product intent.**');
    has("it never removes another person's ticket text", sk, 'Never remove or');
    has('the default list comes from gsdt-tracker config', sk, '`gsdt-tracker config` prints `list=`');
    has('the hand-over uses the full flow (start_mode = discuss would skip the ticket step)', sk, '`gsdt-start --flow --ticket <id>`');
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
  });
  it('the flow reads the saved ticket before discuss; the rules name the skill', () => {
    has('flow skill: discuss starts from <P>-TICKET.md', read(FLOW), 'First read `<P>-TICKET.md`');
    has('the toolkit rules (gsdt-rules) send an idea to the skill', rulesText('off'), 'run the `gsdt-idea` skill on it first');
  });
});

describe('gsdt-stack — the tech stack, the owner\'s choice: the skill matches the command', () => {
  it('the skill', () => {
    const sk = read(path.join(PKG, 'skills/gsdt-stack/SKILL.md'));
    has('its name', sk, /^name: gsdt-stack$/m);
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
    for (const c of ['gsdt-stack init', 'gsdt-stack status [--json]', 'gsdt-stack approve --by', '.planning/STACK-CHOICE.md', '## Open', 'research/STACK.md', 'Key Decisions', 'hard to change later', 'easy to change later', 'one at a time']) has(`the skill names ${c}`, sk, c);
    has('never before the yes', sk, 'never run `approve` before');
    const h = gsdt('gsdt-stack', ['--help']).stdout;
    for (const c of ['gsdt-stack init', 'gsdt-stack status [--json]', 'gsdt-stack approve [--by']) has(`--help names ${c}`, h, c);
    has('the flow skill has the stack row', read(path.join(PKG, 'skills/gsdt-flow/SKILL.md')), '| `stack` |');
    has('the doctor skill knows T093', read(path.join(PKG, 'skills/gsdt-doctor/SKILL.md')), 'T093');
  });
});

describe('gsdt-accept — the owner test: the skills match the command', () => {
  it('every form the skills name is in --help', () => {
    const sk = read(path.join(PKG, 'skills/gsdt-domain/SKILL.md'));
    const h = gsdt('gsdt-accept', ['--help']).stdout;
    const forms = ['gsdt-accept run', '--print-brief', '--from <file> --reviewer', '--fresh', 'gsdt-accept overrule', '--by "<who>: <why>"', 'gsdt-accept status', 'gsdt-accept audit --phase <N>', '--reqs <reqs-file>', '--remote', '--out', 'reason=no-requirements', 'reason=remote', 'reason=incomplete'];
    for (const c of forms) has(`the skill names ${c}`, sk, c);
    for (const c of forms.map((x) => x.replace('reason=', ''))) has(`--help names ${c}`, h, c);
    has('the six uses', sk, 'Six uses.');
    has('never overrule before the yes', sk, 'never runs `gsdt-accept overrule`');
    has('the flow skill has the acceptance row', read(path.join(PKG, 'skills/gsdt-flow/SKILL.md')), '| `acceptance` |');
    has('the worktrees skill lists the command', read(path.join(PKG, 'skills/gsdt-worktrees/SKILL.md')), '| `gsdt-accept` |');
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
  });
});

describe('gsdt-domain and gsdt-reqs — the knowledge base, a phase\'s requirements, one skill', () => {
  it('are commands: package.json bin, the launchers, --help', () => {
    const pkg = JSON.parse(read(path.join(PKG, 'package.json'))) as { bin: Record<string, string> };
    is('29 commands', Object.keys(pkg.bin).length, 29);
    const lock = JSON.parse(read(path.join(PKG, 'package-lock.json'))) as { packages: Record<string, { bin?: Record<string, string> }> };
    for (const [c, sub] of [['gsdt-domain', 'domain'], ['gsdt-reqs', 'reqs'], ['gsdt-stack', 'stack'], ['gsdt-accept', 'accept']] as const) {
      is(`${c}: package.json bin`, pkg.bin[c], `dist/bin/${c}.js`);
      is(`${c}: package-lock.json bin`, lock.packages['']?.bin?.[c], `dist/bin/${c}.js`);
      has(`${c}: the launcher runs launch.mjs ${sub}`, read(path.join(PKG, 'bin', c)), new RegExp(`launch\\.mjs" ${sub} "\\$@"$`, 'm'));
    }
    for (const [name] of Object.entries(pkg.bin)) ok(`${name}: a bin/ launcher`, exists(path.join(PKG, 'bin', name)));
    const h = gsdt('gsdt-domain', ['--help']);
    is('gsdt-domain --help: exit 0', h.status, 0);
    for (const sub of ['seed', 'status', 'sources', 'facts', 'skill', 'fold', 'resolve']) has(`gsdt-domain --help names ${sub}`, h.stdout, `gsdt-domain ${sub}`);
    for (const sub of ['review', 'approve']) hasnt(`gsdt-domain --help no longer offers ${sub}`, h.stdout, `gsdt-domain ${sub}`);
    for (const g of ['Once per project:', 'Look at it (anywhere):', 'Care, in the main checkout:']) has(`gsdt-domain --help: the group ${g}`, h.stdout, g);
    has('gsdt-domain --help: the closing line names gsdt-reqs', h.stdout, /gsdt-reqs review[\s\S]*gsdt-reqs approve/);
    is('gsdt-domain: no subcommand: exit 64', gsdt('gsdt-domain', []).status, 64);
    is('gsdt-domain: an unknown subcommand: exit 64', gsdt('gsdt-domain', ['nope']).status, 64);
    const m = gsdt('gsdt-domain', ['approve', '3']);
    is('gsdt-domain approve: exit 64', m.status, 64);
    is('gsdt-domain approve: the moved line', m.stderr, 'gsdt-domain approve moved: run  gsdt-reqs approve 3\n');
    const r = gsdt('gsdt-reqs', ['--help']);
    is('gsdt-reqs --help: exit 0', r.status, 0);
    for (const c of ['gsdt-reqs review [<N>]', '--print-brief', '--from <file> --reviewer', '--from <file> --second --reviewer', '--no-second', 'gsdt-reqs approve [<N>]', '--repo', 'reason=usage-limit']) has(`gsdt-reqs --help names ${c}`, r.stdout, c);
    hasnt('gsdt-reqs --help: no knowledge-base subcommand', r.stdout, /gsdt-reqs (seed|status|sources|facts|fold|resolve)/);
    is('gsdt-reqs -h: exit 0', gsdt('gsdt-reqs', ['-h']).status, 0);
    is('gsdt-reqs: no subcommand: exit 64', gsdt('gsdt-reqs', []).status, 64);
    const u = gsdt('gsdt-reqs', ['seed']);
    is('gsdt-reqs: an unknown subcommand: exit 64', u.status, 64);
    has('…names the two', u.stderr, 'unknown subcommand: seed (review, approve)');
    is('gsdt-reqs: an unknown option: exit 64', gsdt('gsdt-reqs', ['review', '--json']).status, 64);
  });
  it('the skill matches the commands', () => {
    const sk = read(path.join(PKG, 'skills/gsdt-domain/SKILL.md'));
    has('its name', sk, /^name: gsdt-domain$/);
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
    for (const c of ['gsdt-reqs review <N> --print-brief', 'gsdt-reqs review <N> --from <file>', '--second --reviewer', 'gsdt-reqs review <N> --no-second', 'gsdt-reqs approve <N>', 'gsdt-domain facts --base', 'gsdt-domain resolve <key> --keep <n>', 'gsdt-domain status', 'gsdt-domain sources']) {
      has(`the skill names ${c}`, sk, c);
    }
    for (const c of ['gsdt-domain review', 'gsdt-domain approve']) hasnt(`the skill no longer names ${c}`, sk, c);
    hasnt('the flow skill no longer names gsdt-domain review|approve', read(path.join(PKG, 'skills/gsdt-flow/SKILL.md')), /gsdt-domain (review|approve)/);
    has('the draft is never named SPEC', sk, 'never name it <P>-SPEC.md');
  });
});
