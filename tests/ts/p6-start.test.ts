// gsdt-start: the TypeScript command behind bin/gsdt-start on its own copy of a fixture project. Every step's
// stdout, stderr, exit code and the files/commits/branches/worktrees left behind are compared with
// the saved goldens in tests/golden/p6-start/. Regenerate with UPDATE_GOLDEN=1 and review the diff.
// Run: node --test tests/ts/p6-start.test.ts
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test } from './golden.ts';
import {
  ROADMAP_PLAIN,
  ROADMAP_RICH,
  cleanPath,
  envFor,
  commitAll,
  git,
  makeSide,
  runStep,
  scenario,
  sub,
  write,
  type Side,
  type Step,
  NOPTY,
  PKG,
} from './p6-helpers.ts';

const NL = '--no-launch';
const DECLINED = '• not launched: the worktree is ready. Sign the reviewer in (or fix what the line above names), then run the same gsdt-start command again.';
const start = (args: Step['args'], extra: Partial<Step> = {}): Step => ({ cmd: 'start', args, ...extra });

test('refusals: flags, missing values, descriptions', () => {
  const bad: Array<[string[], Partial<Step>]> = [
    [['--bogus'], { rc: 1, err: /unknown flag: --bogus/ }],
    [['-p'], { rc: 1, err: /--phase needs a value/ }],
    [['--repo'], { rc: 1, err: /--repo needs a value/ }],
    [['--slug'], { rc: 1 }],
    [['--ticket'], { rc: 1, err: /--ticket was removed/ }],
    [['--cu'], { rc: 1, err: /--cu was removed/ }],
    [['--insert'], { rc: 1 }],
    [['--after'], { rc: 1 }],
    [['--provider'], { rc: 1 }],
    [['--model'], { rc: 1 }],
    [['--model', ''], { rc: 1, err: /--model needs a model ID/ }],
    [['--agent-command'], { rc: 1 }],
    [['--agent'], { rc: 1 }],
    [[], { rc: 1, err: /gsdt-start — start a GSD feature/ }],
    [['-n'], { rc: 1, err: /-n\/--new needs a phase description/ }],
    [['--insert', '3'], { rc: 1, err: /--insert needs a phase description/ }],
    [['--insert', 'x', 'desc'], { rc: 1, err: /--insert must be the phase number/ }],
    [['-p', 'abc'], { rc: 1, err: /--phase must be a phase number/ }],
    [['-p', '7.'], { rc: 1 }],
    [['-n', 'x', '-p', '1'], { rc: 1, err: /mutually exclusive/ }],
    [['--insert', '1', 'x', '-p', '1'], { rc: 1, err: /mutually exclusive/ }],
    [['cart', NL], { rc: 1, err: /refusing to guess/ }],
    [['two', 'words', NL], { rc: 1, err: /gsdt-start -n "two words"/ }],
    [['-p', '9', NL], { rc: 1, err: /phase 9 not found/ }],
    [['-p', '1', 'some words', NL], { rc: 0, err: /ignoring "some words"/ }],
    [['-n', 'catalog', NL], { rc: 1, err: /already has this exact description/ }],
    [['-n', 'CATALOG', NL], { rc: 1, err: /already has this exact description/ }],
    [['-n', 'x', '--provider', 'gemini', NL], { rc: 64, err: /Gemini is no longer supported/ }],
    [['-n', 'x', '--provider', 'nope', NL], { rc: 64, err: /unknown provider 'nope'/ }],
    [['-n', 'x', '--provider', 'custom', NL], { rc: 64, err: /requires an explicit agent command/ }],
    [['-n', 'x', '--model', 'a b', NL], { rc: 64, err: /model must be one model ID/ }],
    [['-n', 'x', '--agent-command', 'a b', NL], { rc: 64, err: /one executable/ }],
    [['-n', 'x', '--ticket', '!!', NL], { rc: 1, err: /--ticket was removed/ }],
  ];
  scenario({}, null, bad.map(([a, e]) => start(a, e)));
});

test('refusals: not a repo, --repo, no ROADMAP, old names, no gsd-core', () => {
  scenario({}, null, [
    start(['-n', 'x', NL], { cwd: () => mkdtempSync(path.join(tmpdir(), 'gsd-p6-')), rc: 1, err: /not inside a git repo/ }),
    start(['-n', 'x', NL, '--repo', '/nonexistent/place'], { rc: 1, err: /--repo is not a git checkout/ }),
  ]);
  scenario({ roadmap: '' }, (s) => rmSync(sub(s, '.planning/ROADMAP.md')), [start(['-n', 'x', NL], { rc: 1, err: /has no \.planning\/ROADMAP\.md/ })]);
  // the 0.10.0 rename: an old shim → refused
  scenario({ files: { 'scripts/gsd-derive-port.sh': '#!/bin/sh\n' } }, null, [start(['-n', 'x', NL], { rc: 1, err: /old gsd-\* names/ })]);
  // no gsd-core anywhere: a claim is refused with the install line, an attach does not need it
  // (Windows: npm puts gsd_run next to node.exe, which every test PATH needs; the preload shadows node there, see BASE)
  scenario({}, null, [
    start(['-n', 'cart', NL], { env: { GSD_CLI: undefined, PATH: cleanPath }, rc: 1, err: /GSD \(gsd-core\) not found/ }),
  ]);
});

test('-n claims: pushed, --no-push, no origin; rows, STATE note, tdd default', () => {
  scenario({ roadmap: ROADMAP_RICH, state: '# State\n\n### Roadmap Evolution\n\n- Phase 1 added: catalog\n\n## Other\n', config: '{\n  "workflow": {}\n}\n' }, null, [
    start(['-n', 'shopping cart', NL], { rc: 0, out: /claim pushed to origin\/main/ }),
    start(['-n', 'second one', NL, '--no-push'], { rc: 0, out: /--no-push: remember to push/ }),
  ]);
  scenario({ roadmap: ROADMAP_RICH, noOrigin: true }, null, [start(['-n', 'shopping cart', NL], { rc: 0, out: /no 'origin' remote — claim stays local/ })]);
  // STATE.md with no evolution section, a missing STATE.md, previously disabled TDD
  scenario({ state: '# State\n' }, null, [start(['-n', 'a', NL], { rc: 0 }), start(['-n', 'b', NL], { rc: 0 })]);
  scenario({ config: '{"workflow": {"tdd_mode": false}}' }, null, [start(['-n', 'a', NL], { rc: 0, out: /TDD mode on/ })]);
  scenario({ config: '{"workflow": {}}' }, null, [start(['-n', 'a', NL], { rc: 0, out: /TDD mode on for this project/ })]);
  // characters that would mean something in a regexp replacement / printf
  scenario({ state: '### Roadmap Evolution\n\n- old\n' }, null, [start(['-n', 'café $1 $& \\n %s 100% ünï', NL], { rc: 0 })]);
});

test('-n claim preconditions: not on the base branch, uncommitted .planning, diverged', () => {
  scenario({}, (s) => git(s.R, 'checkout', '-qb', 'side'), [start(['-n', 'x', NL], { rc: 1, err: /main checkout is on 'side', not 'main'/ })]);
  scenario({}, (s) => write(sub(s, '.planning/ROADMAP.md'), '# changed\n'), [start(['-n', 'x', NL], { rc: 1, err: /uncommitted \.planning\/ changes/ })]);
  scenario({}, (s) => {
    git(s.R, 'commit', '-q', '--allow-empty', '-m', 'local only');
    const other = path.join(s.root, 'other');
    git(s.root, 'clone', '-q', s.origin, other);
    git(other, 'commit', '-q', '--allow-empty', '-m', 'remote only');
    git(other, 'push', '-q', 'origin', 'main');
  }, [start(['-n', 'x', NL], { rc: 1, err: /has diverged from origin/ })]);
  // origin has no such branch / the remote is gone
  scenario({ conf: 'install = none\nbase = main\n' }, (s) => git(s.R, 'remote', 'set-url', 'origin', path.join(s.root, 'nowhere.git')), [
    start(['-n', 'x', NL], { rc: 1, err: /could not fetch 'main' from origin/ }),
  ]);
  scenario({}, (s) => {
    const empty = path.join(s.root, 'empty.git');
    git(s.root, 'init', '-q', '--bare', empty);
    git(s.R, 'remote', 'set-url', 'origin', empty);
  }, [start(['-n', 'x', NL], { rc: 1, err: /origin has no 'main' branch/ })]);
});

test('--insert: decimal phases, with and without STATE.md section', () => {
  scenario({ state: '### Roadmap Evolution\n\n- Phase 1 added: catalog\n' }, null, [
    start(['--insert', '1', 'hotfix reset email', NL], { rc: 0, out: /phase 01\.1 inserted after phase 1/ }),
    start(['--after', '1', 'second hotfix', NL], { rc: 0 }),
    start(['--insert', '1', 'urgent db backfill', '--slug', 'db-backfill', NL], { rc: 0 }),
    start(['--insert', '1', 'hotfix reset email', NL], { rc: 0 }), // inserting beside a same-named phase is allowed
  ]);
  scenario({}, null, [start(['--insert', '1', 'x', NL, '--no-push'], { rc: 0 })]);
  scenario({ config: '{"workflow": {}}' }, null, [start(['--insert', '1', 'x', NL], { rc: 0, out: /TDD mode on/ })]);
});

test('-p attaches: new worktree, reuse, deleted by hand, re-attach, discuss mode', () => {
  scenario({ roadmap: `${ROADMAP_RICH}\n### Phase 2: second thing\n\n### Phase 3.1: decimal\n` }, null, [
    start(['-p', '1', NL], { rc: 0, out: /attaching to existing phase 1: Catalog/ }),
    start(['-p', '1', NL], { rc: 0, out: /already has a worktree — reusing it/ }),
    start(['-p', '2', '--no-flow', NL], { rc: 0, out: /gsd-discuss-phase\\ 2/ }),
    start(['-p', '3.1', NL], { rc: 0 }),
    start(['-p', '2', '--slug', 'other-slug', NL], { rc: 0 }), // the existing branch wins over a new slug
  ]);
  // folder deleted by hand → pruned and re-created
  scenario({}, null, [
    start(['-p', '1', NL], { rc: 0 }),
    start(['-p', '1', NL], { rc: 0, cwd: (s) => s.R, env: {}, out: /reusing it/ }),
  ]);
  scenario({}, (s) => {
    // a first run makes the worktree, then the test removes the folder (the second step sees it gone)
    git(s.R, 'worktree', 'add', '-qb', 'phase-1-catalog', path.join(s.wtdir, 'phase-1-catalog'));
    rmSync(path.join(s.wtdir, 'phase-1-catalog'), { recursive: true, force: true });
  }, [start(['-p', '1', NL], { rc: 0, out: /gone from disk/ })]);
  // the branch exists, its worktree was removed properly → re-attached
  scenario({}, (s) => {
    git(s.R, 'worktree', 'add', '-qb', 'phase-1-catalog', path.join(s.wtdir, 'phase-1-catalog'));
    git(s.R, 'worktree', 'remove', path.join(s.wtdir, 'phase-1-catalog'));
  }, [start(['-p', '1', NL], { rc: 0, out: /re-attaching worktree for existing branch/ })]);
  // the destination is in the way and not a worktree
  scenario({}, (s) => mkdirSync(path.join(s.wtdir, 'phase-1-catalog'), { recursive: true }), [start(['-p', '1', NL], { rc: 1, err: /already exists but is not a registered worktree/ })]);
  // start_mode = discuss in .gsd.conf, --flow overrides it
  scenario({ conf: 'install = none\nstart_mode = discuss\n' }, null, [
    start(['-p', '1', NL], { rc: 0, out: /gsd-discuss-phase\\ 1/ }),
    start(['-p', '1', '--flow', NL], { rc: 0, out: /gsdt-flow\\ 1/ }),
  ]);
  // an existing phase directory with artifacts: gsdt-flow-next runs before the session is printed
  scenario({ phaseDirs: ['01-catalog'] }, null, [start(['-p', '1', NL], { rc: 0 })]);
  // a zero-padded phase number in the roadmap. NOT a parity test: the bash died here (`printf '%02d' 08` is
  // an invalid octal number, so `-p 08` exited 1 right after creating the worktree). The TypeScript reads it as decimal.
  {
    const side = makeSide('new', { roadmap: '# Roadmap\n\n### Phase 08: padded thing\n', phaseDirs: ['08-padded'] });
    const r = runStep(side, start(['-p', '08', NL]));
    assert.equal(r.rc, 0, r.err);
    assert.match(r.out, /Next:  cd .*phase-08-padded-thing/);
  }
  // from inside a worktree, and with --repo
  scenario({}, null, [
    start(['-p', '1', NL]),
    start(['-p', '1', NL], { cwd: (s) => path.join(s.wtdir, 'phase-1-catalog'), rc: 0 }),
    start((s) => ['-p', '1', NL, '--repo', s.R], { cwd: (s) => s.wtdir, rc: 0 }),
  ]);
});

test('the local config is copied, info/exclude is kept', () => {
  scenario(
    { files: { '.gitignore': '.env.local\n.mcp.json\n.claude/settings.local.json\n.claude/worktrees/\n' }, conf: 'install = none\n' },
    (s) => {
      write(sub(s, '.env.local'), 'SECRET=1\n');
      write(sub(s, '.mcp.json'), '{}\n');
      write(sub(s, '.claude/settings.local.json'), '{"permissions": {"allow": ["Bash(ls)"]}}\n');
      write(sub(s, '.claude/worktrees/agent-1/.env.local'), 'nested\n');
      write(sub(s, 'apps/web/.env.local'), 'web\n');
      write(sub(s, '.gitignore'), '.env.local\n.mcp.json\n.claude/settings.local.json\n.claude/worktrees/\n');
      commitAll(s.R);
      write(sub(s, '.env.local'), 'SECRET=1\n');
      write(sub(s, 'apps/web/.env.local'), 'web\n');
      write(sub(s, '.git/info/exclude'), 'already\n.gsd-install.status'); // no final newline
    },
    [start(['-p', '1', NL], { rc: 0, out: /copied \.env\.local/ })],
  );
  scenario({ files: { '.gitignore': '.env.local\n' } }, (s) => write(sub(s, '.env.local'), 'x\n'), [start(['-p', '1', NL], { rc: 0 })]);
  // a tracked settings.local.json is not changed; an unignored one is not written
  scenario({ files: { '.claude/settings.local.json': '{}\n' } }, null, [start(['-p', '1', NL], { rc: 0, out: /is tracked by git/ })]);
  scenario({}, (s) => write(sub(s, '.claude/settings.local.json'), '{"a": 1}\n'), [start(['-p', '1', NL], { rc: 0 })]);
});

test('installs: background by default, none with install = none', () => {
  scenario({ conf: 'install = echo installing && echo done\n' }, null, [start(['-p', '1', NL], { rc: 0, out: /running in background/ })]);
  scenario({ conf: 'install = false\n' }, null, [start(['-p', '1', NL], { rc: 0 })]);
});

test('the claim race: another session pushed first', () => {
  const setup = (s: Side): void => {
    const clone = path.join(s.root, 'racer');
    git(s.root, 'clone', '-q', s.origin, clone);
  };
  // the same phase number: renumbered
  scenario({ roadmap: ROADMAP_RICH }, setup, [
    start(['-n', 'shopping cart', NL], { rc: 0, env: (s) => ({ RACE_CLONE: path.join(s.root, 'racer'), RACE: 'heading' }), out: /claimed by the other session too — renumbering/ }),
  ]);
  // an unrelated commit: rebase and push again
  scenario({ roadmap: ROADMAP_RICH }, setup, [
    start(['-n', 'shopping cart', NL], { rc: 0, env: (s) => ({ RACE_CLONE: path.join(s.root, 'racer'), RACE: 'plain' }), out: /push rejected/ }),
  ]);
  // --insert in the same race
  scenario({ roadmap: ROADMAP_RICH }, setup, [
    start(['--insert', '1', 'urgent', NL], { rc: 0 }),
  ]);
});

test('the ticket link is gone (0.23.0): --ticket/--cu/--no-ticket refused, nothing claimed; tracker keys and tk- tags are plain', () => {
  const gone = /^✖ --(ticket|cu|no-ticket) was removed: phases no longer link to tickets — name the phase with -n "<description>"\n$/;
  scenario({ roadmap: '# Roadmap\n\n### Phase 1: catalog tk-ABC-1\n' }, null, [
    start(['--ticket', 'ABC-9', NL], { rc: 1, err: gone }),
    start(['-n', 'new work', '--ticket', 'PROJ-42', NL], { rc: 1, err: gone }),
    start(['-n', 'more', '--cu', 'abc123', NL], { rc: 1, err: gone }),
    start(['-n', 'chore', '--no-ticket', NL], { rc: 1, err: gone }),
    // a tk- tag in a description is plain text now
    start(['-n', 'tagged tk-ZZ-9', NL], { rc: 0, not: /ticket|tracker(?![/\w-])/ }),
    start(['-p', '1', NL], { rc: 0, not: /ticket|tracker(?![/\w-])/ }),
  ]);
  // a .gsd.conf from before still says tracker = clickup: a new claim needs nothing more
  scenario({ conf: 'install = none\ntracker = clickup\n' }, null, [
    start(['-n', 'plain work', NL], { rc: 0, not: /ticket|tracker(?![/\w-])/ }),
    start(['-p', '1', NL], { rc: 0, not: /ticket|tracker(?![/\w-])/ }),
  ]);
});

test('provider and model resolution; the session command that is printed', () => {
  scenario({}, null, [
    start(['-p', '1', NL, '--provider', 'codex'], { rc: 0, out: /codex/ }),
    start(['-p', '1', NL, '--provider', 'codex', '--model', 'gpt-5'], { rc: 0, out: /--model gpt-5/ }),
    start(['-p', '1', NL, '--model', 'sonnet'], { rc: 0, out: /--model sonnet/ }),
    start(['-p', '1', NL, '--model', 'default'], { rc: 0 }),
    start(['-p', '1', NL, '--agent', 'mycli'], { rc: 0, out: /mycli/ }),
    start(['-p', '1', NL, '--agent', 'codex'], { rc: 0 }),
    start(['-p', '1', NL, '--agent-command', '/opt/some tool'], { rc: 64 }),
    start(['-p', '1', NL, '--provider', 'custom', '--agent-command', 'wrapper'], { rc: 0 }),
  ]);
  scenario({ conf: 'install = none\nproviders = codex,claude\ncodex_model = o3\ncompact_at = 200000\n' }, null, [
    start(['-p', '1', NL], { rc: 0, out: /codex/ }),
    start(['-p', '1', NL, '--provider', 'claude'], { rc: 0, out: /CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000/ }),
    start(['-p', '1', NL, '--provider', 'claude'], { rc: 0, env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '123456', CLAUDECODE: '' } }),
  ]);
  scenario({ conf: 'install = none\ncompact_at = 5\n' }, null, [start(['-p', '1', NL], { rc: 64, err: /invalid compact_at/ })]);
  scenario({ conf: 'install = none\nstart_mode = bogus\n' }, null, [start(['-p', '1', NL], { rc: 64, err: /invalid start_mode/ })]);
  scenario({ conf: 'install = none\nproviders = gemini\n' }, null, [start(['-p', '1', NL], { rc: 64 })]);
  // compact_at is saved into an existing settings.local.json of the worktree
  scenario({}, (s) => write(sub(s, '.claude/settings.local.json'), '{"a": 1}\n'), [start(['-p', '1', NL], { rc: 0 })]);
});

test('the launch: a stub agent under a terminal, the executable check without one', { skip: NOPTY }, () => {
  scenario({}, null, [
    // a terminal: the agent runs in the worktree, after the lock is released, and its exit code comes back
    start((s) => ['-p', '1', '--agent-command', path.join(s.stub, 'agent')], { tty: true, rc: 5, out: /opening claude session in/ }),
  ]);
  scenario({}, null, [
    start(['-p', '1'], { tty: true, rc: 0, out: /Next:/ }), // claude is not on PATH: printed, not an error
    start(['-p', '1', '--launch'], { tty: true, rc: 127, out: /launch cancelled/ }),
    start(['-p', '1', '--no-launch', '--launch'], { tty: true, rc: 0 }),
    start(['-p', '1', '--launch'], { rc: 127 }), // no terminal, explicit launch, no executable
    start(['-p', '1', '--agent', 'nonexistent-cli'], { rc: 127, err: /launch cancelled/ }),
  ]);
  scenario({}, null, [
    start((s) => ['-p', '1', '--provider', 'codex', '--agent-command', path.join(s.stub, 'agent'), '--model', 'o3'], { tty: true, rc: 5 }),
  ]);
  // no terminal and the agent exists: printed, not run
  scenario({}, null, [start((s) => ['-p', '1', '--agent-command', path.join(s.stub, 'agent')], { rc: 0, out: /Next:/ })]);
});

// The reviewer check before a long run (docs/plan-phase-speed.md §2): one stderr line before a real
// --auto launch in a terminal, the probe run once; nothing for print-only, no terminal, or a start
// without --auto. A stub `codex` (the reviewer of a Claude session) logs each probe; never a real one.
test('gsdt-start --auto: the reviewer line once before a real launch; none for print-only, no terminal or no --auto', { skip: NOPTY }, () => {
  const s = makeSide('new', {});
  const probes = path.join(s.root, 'probes.log');
  const codex = (body: string): void => write(path.join(s.stub, 'codex'), `#!/bin/sh\necho "$*" >> "${probes}"\n${body}\n`, 0o755);
  const calls = (): string[] => (existsSync(probes) ? readFileSync(probes, 'utf8').trim().split('\n').filter((l) => l !== '') : []);
  const agent = path.join(s.stub, 'agent');
  const go = (args: string[], tty: boolean, input?: string) => runStep(s, { cmd: 'start', args: ['-p', '1', ...args], tty, ...(input !== undefined ? { input } : {}) });
  const agentLog = path.join(s.root, 'agent.log');
  const agentRan = (): boolean => existsSync(agentLog);
  const ask = /Start anyway\? \[y\/N\]/;
  const lineRe = /^(?:⚠ )?reviewer codex: /gm;
  codex('echo "Logged in using an invented method" >&2; exit 0');
  const a = go(['--auto', '--agent-command', agent], true);
  assert.equal(a.rc, 5, a.out);
  assert.equal((a.out.match(lineRe) ?? []).length, 1, a.out);
  assert.match(a.out, /^reviewer codex: ready$/m);
  assert.ok(a.out.indexOf('reviewer codex: ready') < a.out.indexOf('opening claude session'), 'before the launch');
  assert.deepEqual(calls(), ['login status'], 'the probe ran once');
  assert.doesNotMatch(a.out, ask, 'ready: no question');
  // signed out: said, with the fix, then one question; yes launches
  codex('echo "Not logged in" >&2; exit 1');
  rmSync(agentLog, { force: true });
  const b = go(['--auto', '--agent-command', agent], true, 'y\n');
  assert.equal(b.rc, 5, b.out);
  assert.match(b.out, /^⚠ reviewer codex: signed out — .*codex login/m);
  assert.equal((b.out.match(lineRe) ?? []).length, 1, b.out);
  assert.equal((b.out.match(new RegExp(ask, 'g')) ?? []).length, 1, b.out);
  assert.ok(b.out.indexOf('Start anyway?') > b.out.indexOf('⚠ reviewer codex'), 'asked after the line');
  assert.ok(agentRan(), 'yes: launched');
  assert.match(readFileSync(agentLog, 'utf8'), /^lock: free$/m, 'the lock was released before the launch');
  assert.equal(calls().length, 2);
  // no (and the default: an empty line, end of input): not launched, the worktree kept, how to start it later
  for (const typed of ['n\n', '\n', '\x04']) {
    rmSync(agentLog, { force: true });
    const c = go(['--auto', '--agent-command', agent], true, typed);
    assert.equal(c.rc, 1, `${JSON.stringify(typed)}: ${c.out}`);
    assert.match(c.out, ask);
    assert.ok(c.out.split('\n').includes(DECLINED), c.out);
    assert.doesNotMatch(c.out, /opening claude session/);
    assert.equal(agentRan(), false, `${JSON.stringify(typed)}: the agent never ran`);
  }
  assert.ok(readdirSync(s.wtdir).some((d) => d.startsWith('phase-1-')), 'the worktree is kept');
  assert.equal(calls().length, 5, 'one probe per gsdt-start');
  // unclear answer: said, no question, launched
  codex('echo "something else" >&2; exit 0');
  rmSync(agentLog, { force: true });
  const u = go(['--auto', '--agent-command', agent], true);
  assert.equal(u.rc, 5, u.out);
  assert.match(u.out, /^⚠ reviewer codex: the sign-in check gave no clear answer/m);
  assert.doesNotMatch(u.out, ask, 'unknown: no question');
  assert.ok(agentRan());
  assert.equal(calls().length, 6);
  codex('echo "Not logged in" >&2; exit 1');
  // print-only, no terminal, no --auto: no line, no probe
  for (const [args, tty] of [[['--auto', '--no-launch'], true], [['--auto', '--agent-command', agent], false], [['--agent-command', agent], true], [['--flow', '--agent-command', agent], true]] as const) {
    const r = go([...args], tty);
    assert.doesNotMatch(r.out + r.err, /reviewer codex/, `${args.join(' ')} tty=${tty}`);
  }
  assert.equal(calls().length, 6, 'no other probe');
});

// A terminal that waits for the question: once `Start anyway?` is on screen it notes whether the
// checkout's command lock is there, then types the answer. A deadline (seconds, default 20) bounds the
// whole run: on expiry the child is killed and reaped, and the driver exits 124 with what it captured.
const PTY_ASK = `
import os, pty, select, signal, sys, time
cwd, lock, answer, limit = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]); argv = sys.argv[5:]
pid, fd = pty.fork()
if pid == 0:
    os.chdir(cwd)
    os.execvp(argv[0], argv)
buf = b''; asked = False; end = time.monotonic() + limit; expired = False
while True:
    left = end - time.monotonic()
    if left <= 0:
        expired = True
        break
    r, _, _ = select.select([fd], [], [], left)
    if not r:
        continue
    try:
        d = os.read(fd, 4096)
    except OSError:
        break
    if not d:
        break
    buf += d
    if not asked and b'Start anyway?' in buf:
        asked = True
        buf += b'\\n[lock at the question: ' + (b'present' if os.path.exists(lock) else b'absent') + b']\\n'
        os.write(fd, answer.encode())
if expired:
    try:
        os.kill(pid, signal.SIGKILL)
    except OSError:
        pass
    os.waitpid(pid, 0)
    sys.stdout.buffer.write(buf + b'\\n[pty driver: deadline passed; child killed]\\n')
    sys.exit(124)
_, st = os.waitpid(pid, 0)
sys.stdout.buffer.write(buf)
sys.exit(os.waitstatus_to_exitcode(st))
`;
const ptyAsk = (cwd: string, lock: string, answer: string, cmd: string[], env: NodeJS.ProcessEnv, limit = 20): { rc: number; out: string } => {
  const p = spawnSync('python3', ['-c', PTY_ASK, cwd, lock, answer, String(limit), ...cmd], { env, encoding: 'utf8' });
  return { rc: p.status ?? -1, out: (p.stdout ?? '').replace(/\r\n/g, '\n') };
};

test('the question driver: a deadline kills and reaps a child that never asks, and keeps its output', { skip: NOPTY }, () => {
  const t0 = Date.now();
  const r = ptyAsk(tmpdir(), path.join(tmpdir(), 'no-such-lock'), 'n\n', ['/bin/sh', '-c', 'echo still-here; exec sleep 30'], process.env, 1);
  assert.equal(r.rc, 124, r.out);
  assert.match(r.out, /still-here/);
  assert.match(r.out, /\[pty driver: deadline passed; child killed\]/);
  assert.ok(Date.now() - t0 < 15_000, 'it did not wait for the child');
});

test('gsdt-start --auto, reviewer not ready, answered no: the lock free while it asks, nothing launched, the worktree ready, one fixed line; the same command again launches', { skip: NOPTY }, () => {
  const s = makeSide('new', {});
  const cfg = path.join(s.home, '.config');
  // a Codex session: its reviewer is claude, here a signed-out stub
  const claude = (body: string): void => write(path.join(s.stub, 'claude'), `#!/bin/sh\n${body}\n`, 0o755);
  claude(`echo '{"loggedIn": false}'; exit 1`);
  const agent = path.join(s.stub, 'agent');
  const agentLog = path.join(s.root, 'agent.log');
  const lock = path.join(s.R, '.git', 'gsd-cmd.lock');
  const env = envFor(s, { XDG_CONFIG_HOME: cfg });
  const args = ['-p', '1', '--auto', '--provider', 'codex', '--model', 'gpt-x', '--agent-command', agent];
  const { rc, out } = ptyAsk(s.R, lock, 'n\n', [path.join(s.pkg, 'bin', 'gsdt-start'), ...args], env);
  assert.equal(rc, 1, out);
  assert.match(out, /^\[lock at the question: absent\]$/m, 'the lock is released before the question waits');
  assert.equal(existsSync(agentLog), false, 'the agent never ran');
  assert.equal(existsSync(lock), false, 'no lock left behind');
  // the worktree: registered and intact
  const wt = /^worktree (.*phase-1-[^\n]*)$/m.exec(git(s.R, 'worktree', 'list', '--porcelain'))?.[1] ?? '';
  assert.notEqual(wt, '', 'the phase worktree is registered');
  assert.match(git(wt, 'branch', '--show-current'), /^phase-1-/);
  assert.equal(git(wt, 'status', '--porcelain', '--untracked-files=no').trim(), '', 'nothing changed in it');
  const recs = path.join(cfg, 'gsd', 'flow-fresh');
  assert.deepEqual(existsSync(recs) ? readdirSync(recs).filter((f) => f.endsWith('.json')) : [], [], 'no launch record');
  // one fixed line, no command rebuilt: the user runs the same gsdt-start again
  assert.ok(out.split('\n').includes(DECLINED), out);
  assert.doesNotMatch(out, /^• not launched:.*(?:cd |gsdt-start -p)/m, 'no agent command, no rebuilt gsdt-start command');
  assert.ok(!out.includes(`${agent} -c`), 'no agent command line');
  // the same command again, the reviewer now signed in: the normal launcher opens the agent
  claude(`echo '{"loggedIn": true}'; exit 0`);
  const again = runStep(s, { cmd: 'start', args, tty: true, env: { XDG_CONFIG_HOME: cfg } });
  assert.equal(again.rc, 5, again.out);
  assert.match(again.out, /▶ opening codex session in /);
  assert.ok(existsSync(agentLog), 'the stub agent started');
  assert.match(readFileSync(agentLog, 'utf8'), /\[--model\] \[gpt-x\]/, 'the model kept');
});

test('automatic flow is explicit and overrides the configured discuss mode', () => {
  scenario({ conf: 'install = none\nstart_mode = discuss\n' }, null, [
    start(['-p', '1', NL], { rc: 0, out: /\/gsd-discuss-phase/ }),
    start(['-p', '1', NL, '--flow'], { rc: 0, out: /\/gsdt-flow\\ 1\n/ }),
    start(['-p', '1', NL, '--auto'], { rc: 0, out: /\/gsdt-flow\\ 1\\ --auto/ }),
    start(['-p', '1', NL, '--auto', '--no-flow'], { rc: 1, err: /--auto and --no-flow are mutually exclusive/ }),
  ]);
});

// A fake `codex` for the watched launch (src/flow-fresh.ts, runSupervised): it plays a window — writes a
// rollout log whose last gsdt-flow-next output holds fresh=, and the session's note through the real
// `gsdt-notify --hook` with Codex payloads — then waits to be killed. Its second start exits 7.
// FAKE_MODE: restart (the turn ends), working (no Stop: exits 3 by itself), typed (the user typed
// after the output: exits 3 by itself), exit (exits 9 at once).
const FAKE_CODEX = `#!/usr/bin/env node
const fs = require('fs');
const { spawnSync } = require('child_process');
const dir = process.env.FAKE_DIR;
const n = (fs.existsSync(dir + '/count') ? Number(fs.readFileSync(dir + '/count', 'utf8')) : 0) + 1;
fs.writeFileSync(dir + '/count', String(n));
fs.appendFileSync(dir + '/argv.log', JSON.stringify(process.argv.slice(2)) + '\\n');
const mode = process.env.FAKE_MODE;
if (mode === 'exit') process.exit(9);
if (n > 1) process.exit(7);
const id = 'sess-' + n;
const log = dir + '/rollout-' + n + '.jsonl';
const L = (type, payload) => JSON.stringify({ timestamp: '2026-12-12T10:00:00Z', type, payload });
const lines = [L('session_meta', { id, cwd: process.cwd() }), L('turn_context', { model: 'gpt-a' }), L('event_msg', { type: 'user_message', message: '$gsdt-flow 1' }),
  L('response_item', { type: 'function_call', name: 'exec_command', call_id: 'c1', arguments: JSON.stringify({ cmd: 'gsdt-flow-next 1 --no-ui' + (mode === 'manual' ? '' : ' --auto') }) }),
  L('response_item', { type: 'function_call_output', call_id: 'c1', output: 'step=plan\\nfresh=plan model=gpt-new ui=no\\nrun=/gsd-plan-phase 1\\n' }),
  L('event_msg', { type: 'token_count', info: { last_token_usage: { input_tokens: 150000 } } })];
if (mode === 'typed') lines.push(L('event_msg', { type: 'user_message', message: 'one more thing' }));
fs.writeFileSync(log, lines.join('\\n') + '\\n');
const hook = (event, more) => spawnSync(process.env.FAKE_NOTIFY, ['--hook'], { input: JSON.stringify({ hook_event_name: event, session_id: id, cwd: process.cwd(), transcript_path: log, model: 'gpt-a', turn_id: 't', ...more }), env: { ...process.env, CLAUDE_PID: '', CLAUDE_PROJECT_DIR: '' } });
hook('UserPromptSubmit', { prompt: '$gsdt-flow 1' });
if (mode !== 'working') hook('Stop', { last_assistant_message: 'starting a fresh session for plan' });
setTimeout(() => process.exit(mode === 'restart' ? 11 : 3), mode === 'restart' ? 6000 : 1500);
`;

test('a Codex flow session, watched: restarted fresh on fresh= once the turn ended; never while working or after a typed line; hooks missing = launched as always', { skip: NOPTY }, () => {
  const run = (mode: string, extra: Record<string, string> = {}, hooks = true, auto = true, reviewer = { body: `echo '{"loggedIn": true}'; exit 0`, input: undefined as string | undefined }) => {
    const s = makeSide('new', {});
    const dir = path.join(s.root, 'fake');
    mkdirSync(dir, { recursive: true });
    const fake = path.join(dir, 'codex');
    write(fake, FAKE_CODEX, 0o755);
    // the reviewer of a Codex session is claude: a signed-in stub that logs each probe (never a real one)
    write(path.join(s.stub, 'claude'), `#!/bin/sh\necho "$*" >> "${dir}/probes.log"\n${reviewer.body}\n`, 0o755);
    const hookFile = path.join(s.root, 'codex-hooks.json');
    const bin = path.join(PKG, 'bin');
    const h = (c: string) => [{ hooks: [{ type: 'command', command: c }] }];
    if (hooks) {
      write(hookFile, JSON.stringify({ hooks: { SessionStart: h(`${bin}/gsdt-rules --hook`), UserPromptSubmit: [...h(`${bin}/gsdt-worktree-guard --global`), ...h(`${bin}/gsdt-notify --hook`)], Stop: h(`${bin}/gsdt-notify --hook`), PermissionRequest: h(`${bin}/gsdt-notify --hook`), SessionEnd: h(`${bin}/gsdt-notify --hook`) } }));
    }
    const cfg = path.join(s.root, 'config');
    const r = runStep(s, {
      cmd: 'start',
      args: ['-p', '1', '--provider', 'codex', '--agent-command', fake, ...(auto ? ['--auto'] : [])],
      tty: true,
      ...(reviewer.input !== undefined ? { input: reviewer.input } : {}),
      env: { XDG_CONFIG_HOME: cfg, GSD_CODEX_HOOKS: hookFile, FAKE_DIR: dir, FAKE_MODE: mode, FAKE_NOTIFY: `${bin}/gsdt-notify`, GSD_FLOW_FRESH_POLL_MS: '100', ...extra },
    });
    const argv = existsSync(`${dir}/argv.log`) ? readFileSync(`${dir}/argv.log`, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]) : [];
    const ls = (d: string) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')) : []);
    const probes = existsSync(`${dir}/probes.log`) ? readFileSync(`${dir}/probes.log`, 'utf8').trim().split('\n').filter((l) => l !== '') : [];
    return { r, argv, probes, notes: ls(path.join(cfg, 'gsd/sessions')), records: ls(path.join(cfg, 'gsd/flow-fresh')) };
  };
  const a = run('restart');
  assert.equal(a.r.rc, 7, a.r.out);
  assert.match(a.r.out, /starts in a fresh Codex session: gsdt-start closes this window/);
  assert.match(a.r.out, /▶ a fresh codex session for step plan, on gpt-new…/);
  assert.equal(a.argv.length, 2, 'started twice');
  assert.deepEqual(a.probes, ['auth status --json'], 'the reviewer probe ran once per gsdt-start, never again at the restart');
  assert.match(a.r.out, /^reviewer claude: ready$/m);
  assert.equal((a.r.out.match(/reviewer claude/g) ?? []).length, 1, 'one reviewer line across the restart');
  assert.ok(!(a.argv[0] as string[]).includes('--model'));
  assert.deepEqual((a.argv[1] as string[]).slice(-3, -1), ['--model', 'gpt-new'], 'the model fresh= named');
  assert.equal(
    (a.argv[0] as string[]).at(-1),
    '$gsdt-flow 1 --auto — first run gsdt-flow-next 1 --reviewer: if its state is not ready, tell the user in one line and go on, never ask. Then follow the skill in its own order (its entry checkpoint first, then the flow) and obey every reported gate. Continue until an owner gate or completion.',
    'automatic from launch: the reviewer check first, then the next step',
  );
  assert.equal(
    (a.argv[1] as string[]).at(-1),
    '$gsdt-flow 1 --no-ui --auto — first run gsdt-flow-next 1 --no-ui --reviewer: if its state is not ready, tell the user in one line and go on, never ask. Then follow the skill in its own order (its entry checkpoint first, then the flow) and obey every reported gate. Continue until an owner gate or completion.',
    'the restart: the same order, and the automatic flow and its UI choice survive',
  );
  assert.deepEqual(a.notes, [], "the closed session's note is removed (no SessionEnd ran)");
  assert.deepEqual(a.records, [], 'the launch record is removed at the end');
  // a signed-out reviewer, answered yes once: the restart still happens, the question and the probe once across both launches
  const y = run('restart', {}, true, true, { body: `echo '{"loggedIn": false}'; exit 1`, input: 'y\n' });
  assert.equal(y.r.rc, 7, y.r.out);
  assert.equal(y.argv.length, 2, 'restarted');
  assert.equal((y.r.out.match(/Start anyway\? \[y\/N\]/g) ?? []).length, 1, y.r.out);
  assert.deepEqual(y.probes, ['auth status --json'], 'one probe');
  assert.match(y.r.out, /▶ a fresh codex session for step plan/);
  // the turn never ended: never killed
  const b = run('working');
  assert.equal(b.r.rc, 3, b.r.out);
  assert.equal(b.argv.length, 1);
  assert.deepEqual(b.notes, ['sess-1.json']);
  assert.deepEqual(b.records, []);
  // the user typed after the output: no restart
  const c = run('typed');
  assert.equal(c.r.rc, 3, c.r.out);
  assert.equal(c.argv.length, 1);
  // hooks missing: launched as always, one line says why
  const d = run('exit', {}, false);
  assert.equal(d.r.rc, 9);
  assert.match(d.r.out, /⚠ no fresh Codex session between flow steps: the toolkit's Codex hooks are missing .*gsdt-setup --agent codex, then type \/hooks in Codex/);
  assert.doesNotMatch(d.r.out, /starts in a fresh Codex session/);
  assert.deepEqual(d.records, []);
  // off
  const e = run('restart', { GSDT_FLOW_FRESH: '0', FAKE_MODE: 'exit' });
  assert.equal(e.r.rc, 9);
  assert.doesNotMatch(e.r.out, /fresh Codex session/);
  // Manual calls must never restart, even in a watched window.
  const manualLookup = run('manual');
  assert.equal(manualLookup.r.rc, 3);
  assert.equal(manualLookup.argv.length, 1);
  const manualLaunch = run('manual', {}, true, false);
  assert.equal(manualLaunch.r.rc, 3);
  assert.equal(manualLaunch.argv.length, 1);
  assert.match(manualLaunch.argv[0]?.at(-1) ?? '', /^\$gsdt-flow 1 — .*Run one step/);
  assert.doesNotMatch(manualLaunch.r.out, /fresh Codex session/);
});

test('stale hooks and update notice stay on stderr', () => {
  scenario({}, (s) => {
    write(path.join(s.home, '.claude/settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Skill', hooks: [{ type: 'command', command: '/gone/away/gsdt-worktree-guard --global' }] }] } }));
  }, [start(['-p', '1', NL], { rc: 0, env: { GSD_UPDATE_NOTICE: 'always' }, err: /GSD hook\(s\) in .* run a file that is gone/ })]);
});

test('planning files over planning_max_kib: a warning; strict refuses a new phase, off is silent', () => {
  // just over 1 KiB, so the limit can be the smallest one (planning_max_kib = 1)
  const big = `${ROADMAP_PLAIN}\n${'- a line GSD reads at every step\n'.repeat(34)}`;
  const conf = (extra: string): string => `install = none\ntest = none\nplanning_max_kib = 1\n${extra}`;
  scenario({ roadmap: big, conf: conf('') }, null, [
    start(['-p', '1', NL], { rc: 0, err: /⚠ planning files over 1 KiB: \.planning\/ROADMAP\.md 1 KiB/ }),
  ]);
  scenario({ roadmap: big, conf: conf('planning_size = strict\n') }, null, [
    start(['-n', 'cart', NL], { rc: 1, err: /Nothing was claimed \(planning_size = strict\)/ }),
    // attaching to an existing phase only warns
    start(['-p', '1', NL], { rc: 0, err: /planning files over 1 KiB/ }),
  ]);
  scenario({ roadmap: big, conf: conf('planning_size = off\n') }, null, [start(['-p', '1', NL], { rc: 0, not: /planning files over/ })]);
  // under the limit: nothing
  scenario({}, null, [start(['-p', '1', NL], { rc: 0, not: /planning files over/ })]);
});

test('the lock: a stale one is reclaimed', () => {
  scenario({}, (s) => {
    mkdirSync(sub(s, '.git/gsd-cmd.lock'));
    writeFileSync(sub(s, '.git/gsd-cmd.lock/pid'), '2999999\n');
  }, [start(['-p', '1', NL], { rc: 0, out: /reclaimed stale gsd lock/ })]);
});

test('guard and flow-next stop a session that must not start', () => {
  // flow = strict: attaching to a phase whose earlier artifacts are missing is still allowed for the flow's first step
  scenario({ conf: 'install = none\nflow = strict\n', phaseDirs: ['01-catalog'] }, null, [start(['-p', '1', NL])]);
  // GSD_SKIP_GUARD passes the guard
  scenario({ conf: 'install = none\nflow = strict\n' }, null, [start(['-p', '1', NL], { env: { GSD_SKIP_GUARD: '1' }, rc: 0 })]);
});

