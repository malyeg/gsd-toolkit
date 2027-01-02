// Command paths no other suite exercised: gsdt-derive-port, gsdt-start's refusals / --insert / -p / --flow /
// TDD default, a conflicting finish, stale lock reclaim, gsdt-init's docs detection, and gsdt-finish --pr.
// CI-safe: GSD's gsd_run and gh are stubbed; remotes are local bare repos.
// (gsdt-tracker has its own suite: tests/node/tracker.test.ts.)
// Port of tests/test-commands.sh. Run: node --test tests/node/commands.test.ts
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  GH_JS, GSD_RUN_JS, LAUNCH, NO_PTY, PKG, W, WIN, assertionCount, commit, countLines, envOf, exists, fails, fwd, git, gitOk, gitOut, gsdt, has, hasnt, inTty, inTtyAsync,
  is, isDir, linesOf, nodeModule, ok, project, read, readLf, run, setBaseEnv, setStubDirs, sleep, stubNode, stubSh, worktreeOf, write,
} from './g3-helpers.ts';
import { confGet, phaseBranch } from '../../src/common.ts';
import { canonicalBlock, providerEntryBlock, rulesText } from '../../src/provider.ts';
import { skillParts } from '../../src/commands/rules.ts';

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

describe('gsdt-start --brief — the agreed brief has a home', () => {
  it('saved as <P>-BRIEF.md in the new phase, committed on the phase branch; refusals; discuss reads it', () => {
    const R = project(path.join(W, 'brief'));
    const empty = write(path.join(W, 'brief-empty.md'), '  \n');
    const BRIEF = write(path.join(W, 'brief-cart.md'), '# Shopping cart\n\nA buyer keeps items in a cart until they pay.\n');
    const base0 = gitOut(R, ['rev-parse', 'HEAD']);
    let r = fails('a missing file is refused', start(R, ['-n', 'shopping cart', '--brief', path.join(W, 'nope.md'), '--no-launch']));
    has('…says so', r.out, '--brief: no such file');
    r = fails('an empty file is refused', start(R, ['-n', 'shopping cart', '--brief', empty, '--no-launch']));
    has('…says so', r.out, 'is empty');
    is('…nothing was claimed', gitOut(R, ['rev-parse', 'HEAD']), base0);
    fails('--brief needs a file', start(R, ['-n', 'shopping cart', '--brief']));
    r = start(R, ['-n', 'shopping cart', '--brief', BRIEF, '--no-launch']);
    is('-n with --brief: exit 0', r.status, 0);
    has('…says where it went', r.out, '✔ the agreed brief saved as .planning/phases/02-shopping-cart/02-BRIEF.md (committed on phase-2-shopping-cart)');
    const br = gitOut(R, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/phase-2-*']);
    is('the phase branch', br, 'phase-2-shopping-cart');
    is('the brief is on the phase branch, as given', gitOut(R, ['show', `${br}:.planning/phases/02-shopping-cart/02-BRIEF.md`]), '# Shopping cart\n\nA buyer keeps items in a cart until they pay.');
    is('…in its own commit', gitOut(R, ['log', '-1', '--format=%s', br]), 'docs(phase 2): the agreed brief');
    is('…touching only the brief', gitOut(R, ['show', '--name-only', '--format=', br]), '.planning/phases/02-shopping-cart/02-BRIEF.md');
    ok('the claim on the base does not hold it', git(R, ['cat-file', '-e', 'main:.planning/phases/02-shopping-cart/02-BRIEF.md']).status !== 0);
    has('the claim is the base\'s last commit', gitOut(R, ['log', '-1', '--format=%s', 'main']), 'claim phase 2');
    // discuss reads it; it is no step's artifact and does not start discuss
    const wt = gitOut(R, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).find((w) => w.includes('phase-2-')) as string;
    const fn = gsdt('gsdt-flow-next', ['2', '--repo', wt]);
    has('flow: still discuss', fn.stdout, /^step=discuss$/m);
    has('…the note names the brief first', fn.stdout, /^note=run it live .*\. First read \.planning\/phases\/02-shopping-cart\/02-BRIEF\.md \(the agreed brief: the scope; do not ask again what it answers\)$/m);
    // -p: only for a phase that has none
    r = fails('-p of a phase that has its brief', start(R, ['-p', '2', '--brief', BRIEF, '--no-launch']));
    has('…says so', r.out, 'phase 2 already has its brief (.planning/phases/02-shopping-cart/02-BRIEF.md on phase-2-shopping-cart)');
    is('-p without --brief still attaches', start(R, ['-p', '2', '--no-launch']).status, 0);
    const p1 = start(R, ['-p', '1', '--brief', BRIEF, '--no-launch']);
    is('-p of a phase with none: saved', p1.status, 0, p1.out);
    has('…in its folder', p1.out, '01-BRIEF.md (committed on phase-1-');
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

describe('gsdt-start — TDD mode is enforced', () => {
  const R = path.join(W, 'tdd');
  project(R);
  it('creates a missing config in the claim commit', () => {
    is('no config.json (before /gsd-new-project) → claim still works', start(R, ['-n', 'no config yet', '--no-launch']).status, 0);
    is('TDD is enabled in the claim', T.tdd(R), true);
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
  it('a new claim enables an explicitly disabled TDD setting', () => {
    write(path.join(R, '.planning', 'config.json'), '{\n  "workflow": {\n    "tdd_mode": false, "research": false\n  }\n}\n');
    commit(R, 'tdd-off');
    gitOk(R, ['push', '-q']);
    is('claim succeeds', start(R, ['-n', 'after opting out', '--no-launch']).status, 0);
    is('tdd_mode is true', T.tdd(R), true);
    is('research retains its configured value', cfgWorkflow(R).research, false);
    is('…and deep_verify, still unset, is turned on on its own', T.deepVerify(R), true);
  });
  it('enables TDD locally when a claim ignores its config', () => {
    const repo = project(path.join(W, 'tdd-claim-ignored'), '', { '.gitignore': '.planning/config.json\n' });
    const cfg = '.planning/config.json';
    write(path.join(repo, cfg), '{"workflow":{"tdd_mode":false,"research":false}}\n');
    is('claim succeeds', start(repo, ['-n', 'ignored config', '--no-launch']).status, 0);
    const wt = worktreeOf(repo, 'phase-2-');
    const local = JSON.parse(read(path.join(repo, cfg)));
    is('local TDD is enabled', local.workflow.tdd_mode, true);
    is('local research setting is retained', local.workflow.research, false);
    is('phase TDD is enabled', JSON.parse(read(path.join(wt, cfg))).workflow.tdd_mode, true);
    is('the base config remains ignored', gitOut(repo, ['status', '--porcelain', '--ignored', '--', cfg]), '!! .planning/config.json');
    is('the phase config remains ignored', gitOut(wt, ['status', '--porcelain', '--ignored', '--', cfg]), '!! .planning/config.json');
  });
  it('--insert turns it on too', () => {
    write(path.join(R, '.planning', 'config.json'), '{\n  "workflow": {}\n}\n');
    commit(R, 'tdd-unset');
    gitOk(R, ['push', '-q']);
    start(R, ['--insert', '1', 'hotfix', '--no-launch']);
    is('--insert turns it on too', T.tdd(R), true);
  });
  it('rejects malformed config before recording a claim', () => {
    const invalid = '{"workflow":["keep this"]}\n';
    const repo = project(path.join(W, 'tdd-malformed'), '', { '.planning/config.json': invalid });
    const before = gitOut(repo, ['rev-parse', 'HEAD']);
    const refused = fails('cannot safely enable TDD', start(repo, ['-n', 'should not get claimed', '--no-launch']));
    has('explains the config problem', refused.stderr, 'workflow must be a JSON object');
    hasnt('no session command', refused.out, 'Next:');
    is('no claim commit', gitOut(repo, ['rev-parse', 'HEAD']), before);
    is('no edits to the planning files', gitOut(repo, ['status', '--short', '--', '.planning']), '');
    is('malformed config is preserved', read(path.join(repo, '.planning', 'config.json')), invalid);
  });
});

describe('the headless planning handoff', () => {
  it('warns on attach about local planning commits and clears after publication', () => {
    const R = project(path.join(W, 'local plan'));
    write(path.join(R, '.planning/PROJECT.md'), '# Interview decisions\n');
    commit(R, 'record the plan locally');
    const head = gitOut(R, ['rev-parse', 'HEAD']);
    const attach = () => start(R, ['-p', '1', '--no-launch']);
    const local = attach();
    is('attach succeeds', local.status, 0);
    has('names the recorded upstream', local.out, 'ahead of the recorded origin/main');
    is('the base stayed local', gitOut(R, ['rev-parse', 'HEAD']), head);
    gitOk(R, ['push', 'origin', 'main']);
    hasnt('published plan needs no warning', attach().out, 'Local planning commits');
    gitOk(R, ['remote', 'rename', 'origin', 'team']);
    gitOk(R, ['branch', '--unset-upstream']);
    write(path.join(R, '.planning/research/STACK.md'), 'Choices from the planning session\n');
    commit(R, 'record unpushed research');
    has('an untracked branch with a single named remote and planning research', attach().out, 'ahead of the recorded team/main');
  });
});

describe('gsdt-start -p — a phase the planning session claimed gets the defaults too', () => {
  it('repairs an ignored config on attach without committing local settings', () => {
    const repo = project(path.join(W, 'tdd-attach-ignored'), '', { '.gitignore': '.planning/config.json\n' });
    const cfg = '.planning/config.json';
    is('prepare a phase worktree', gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: repo }).status, 0);
    const wt = worktreeOf(repo, 'phase-1-');
    write(path.join(wt, cfg), '{"workflow":{"tdd_mode":false,"deep_verify":false},"local":true}\n');
    const before = gitOut(wt, ['rev-parse', 'HEAD']);
    is('attach succeeds', start(repo, ['-p', '1', '--no-launch']).status, 0);
    const local = JSON.parse(read(path.join(wt, cfg)));
    is('local TDD is enabled', local.workflow.tdd_mode, true);
    is('the deep verify choice is preserved', local.workflow.deep_verify, false);
    is('the top-level setting is preserved', local.local, true);
    is('the phase HEAD is unchanged', gitOut(wt, ['rev-parse', 'HEAD']), before);
    is('config remains ignored', gitOut(wt, ['status', '--porcelain', '--ignored', '--', cfg]), '!! .planning/config.json');
  });

  it('commits a new config only in the attached phase worktree', () => {
    const R = project(path.join(W, 'tdd-attach-missing'));
    const attached = start(R, ['-p', '1', '--no-launch']);
    is('attach succeeds', attached.status, 0);
    const wt = worktreeOf(R, 'phase-1-');
    is('TDD is enabled in the phase commit', T.tdd(wt), true);
    is('the checkout is clean afterward', gitOut(wt, ['status', '--short', '--', '.planning']), '');
    ok('the base config remains absent', !exists(path.join(R, '.planning', 'config.json')));
  });

  it('repairs a legacy TDD value on resume and refuses a dirty disable', () => {
    const R = project(path.join(W, 'tdd-resume'), '', { '.planning/config.json': '{"workflow":{"tdd_mode":"false","deep_verify":false}}\n' });
    is('prepare an existing phase worktree', gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R }).status, 0);
    const wt = worktreeOf(R, 'phase-1-');
    const resume = () => start(R, ['-p', '1', '--no-launch']);
    is('resume repairs config', resume().status, 0);
    is('phase committed TDD on', T.tdd(wt), true);
    is('phase retains deep verify setting', T.deepVerify(wt), false);
    is('base keeps original value', T.tdd(R), 'false');
    const file = path.join(wt, '.planning', 'config.json');
    const local = '{"workflow":{"tdd_mode":false},"local":true}\n';
    write(file, local);
    const refused = fails('resume refuses with TDD disabled in a dirty config', resume());
    hasnt('there is no session command to run', refused.out, 'Next:');
    is('local edits are preserved', read(file), local);
  });

  it('in the phase worktree, one commit of config.json on the phase branch; the base is not touched', () => {
    const R = path.join(W, 'tdd-attach');
    project(R, '', { '.planning/config.json': '{\n  "workflow": {\n    "research": true\n  }\n}\n' });
    const mainHead = gitOut(R, ['rev-parse', 'HEAD']).trim();
    const r = start(R, ['-p', '1', '--no-launch']);
    is('start -p 1 succeeds', r.status, 0);
    const wt = gitOut(R, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).find((d) => /phase-1-/.test(d)) ?? '';
    ok('the phase worktree exists', wt !== '');
    is('tdd_mode turned on in the phase branch', T.tdd(wt), true);
    is('deep_verify too', T.deepVerify(wt), true);
    has('…and says so', r.out, 'TDD mode on');
    is('the base branch is not touched (attach never commits there)', gitOut(R, ['rev-parse', 'HEAD']).trim(), mainHead);
    is('…and its config keeps no tdd_mode', T.tdd(R), undefined);
    const commits = gitOut(wt, ['rev-list', '--count', `${mainHead}..HEAD`]).trim();
    is('one commit on the phase branch', commits, '1');
    start(R, ['-p', '1', '--no-launch']);
    is('attaching again adds no commit', gitOut(wt, ['rev-list', '--count', `${mainHead}..HEAD`]).trim(), '1');
  });

  it('restores rejected defaults and retries without including other staged files', { skip: WIN }, () => {
    const R = project(path.join(W, 'tdd-attach-retry'), '', { '.planning/config.json': '{"workflow":{}}\n' });
    const hooks = path.join(R, '.git', 'audit-hooks');
    const reject = write(path.join(hooks, 'pre-commit'), '#!/bin/sh\nexit 1\n', 0o755);
    gitOk(R, ['config', 'core.hooksPath', hooks]);
    has('the failed commit restores the config', fails('a rejected TDD commit blocks start', start(R, ['-p', '1', '--no-launch'])).stderr, 'restored its original contents');
    const wt = worktreeOf(R, 'phase-1-');
    const gitDir = gitOut(wt, ['rev-parse', '--absolute-git-dir']);
    is('config is clean after rollback', gitOut(wt, ['status', '--short', '--', '.planning/config.json']), '');
    rmSync(reject);
    write(path.join(wt, 'unrelated.txt'), 'other staged work');
    gitOk(wt, ['add', '--', 'unrelated.txt']);
    const before = gitOut(wt, ['rev-parse', 'HEAD']);
    const mergeHead = path.join(gitDir, 'MERGE_HEAD');
    write(mergeHead, `${before}\n`);
    has('a pending merge defers retry', start(R, ['-p', '1', '--no-launch']).stderr, 'a Git operation is in progress');
    is('the merge was not committed', gitOut(wt, ['rev-parse', 'HEAD']), before);
    is('config still clean during merge', gitOut(wt, ['status', '--short', '--', '.planning/config.json']), '');
    rmSync(mergeHead);
    is('retry succeeds once Git is ready', start(R, ['-p', '1', '--no-launch']).status, 0);
    is('retry commits only config', gitOut(wt, ['show', '--name-only', '--format=', 'HEAD']), '.planning/config.json');
    is('unrelated file remains staged', gitOut(wt, ['diff', '--cached', '--name-only']), 'unrelated.txt');
    is('TDD is set', T.tdd(wt), true);
  });

  it('preserves config edits made by a rejecting commit hook', { skip: WIN }, () => {
    const R = project(path.join(W, 'tdd-attach-hook-edit'), '', { '.planning/config.json': '{"workflow":{}}\n' });
    const hooks = path.join(R, '.git', 'audit-hooks');
    const reject = write(path.join(hooks, 'pre-commit'), `#!/bin/sh\nprintf '{"workflow":{"tdd_mode":false}}\\n' > .planning/config.json\nexit 1\n`, 0o755);
    gitOk(R, ['config', 'core.hooksPath', hooks]);
    const first = start(R, ['-p', '1', '--no-launch']);
    has('failed commit leaves the changes for the user', first.stderr, 'could not commit .planning/config.json safely');
    const wt = worktreeOf(R, 'phase-1-');
    const cfg = path.join(wt, '.planning', 'config.json');
    is('hook edit was preserved', read(cfg), '{"workflow":{"tdd_mode":false}}\n');
    rmSync(reject);
    gitOk(wt, ['add', '--', '.planning/config.json']);
    const retry = start(R, ['-p', '1', '--no-launch']);
    has('retry warns configuration is still uncommitted', retry.stderr, 'workflow defaults are missing from the phase commit');
    is('config remains staged', gitOut(wt, ['diff', '--cached', '--name-only']), '.planning/config.json');
    is('config was not committed', T.tdd(wt), undefined);
  });

  it('does not commit manual changes made after rollback', { skip: WIN }, () => {
    const R = project(path.join(W, 'tdd-attach-manual'), '', { '.planning/config.json': '{"workflow":{}}\n' });
    const hooks = path.join(R, '.git', 'audit-hooks');
    const reject = write(path.join(hooks, 'pre-commit'), '#!/bin/sh\nexit 1\n', 0o755);
    gitOk(R, ['config', 'core.hooksPath', hooks]);
    has('initial rejection restores config', start(R, ['-p', '1', '--no-launch']).stderr, 'restored its original contents');
    const wt = worktreeOf(R, 'phase-1-');
    const cfg = path.join(wt, '.planning', 'config.json');
    const local = '{"workflow":{"tdd_mode":false},"manual":true}\n';
    write(cfg, local);
    rmSync(reject);
    const retry = start(R, ['-p', '1', '--no-launch']);
    has('retry explains the uncommitted workflow defaults', retry.stderr, 'workflow defaults are missing from the phase commit');
    is('retry keeps the edit', read(cfg), local);
    is('retry does not silently commit the edit', T.tdd(wt), undefined);
  });
});

describe('migration of tracked generated state', () => {
  it('preserves local bytes and staged work in the selected worktree', () => {
    const R = project(path.join(W, 'tracked-state'), '', { '.planning/state.json': '{"generated":1}\n' });
    const state = '.planning/state.json';
    is('make the phase worktree', gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R }).status, 0);
    const wt = worktreeOf(R, 'phase-1-');
    const file = path.join(wt, state);
    write(file, '{"generated":2}\n');
    const dirtyState = fails('finish blocks a tracked state change', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    has('finish suggests the state-only migration', dirtyState.stderr, 'gsdt-migrate --untrack-generated-state');
    gitOk(wt, ['add', '--', state]);
    fails('refuses a staged state edit', gsdt('gsdt-migrate', ['--untrack-generated-state', '--repo', wt], { cwd: R }));
    is('state edit stays staged', gitOut(wt, ['diff', '--cached', '--name-status']), `M\t${state}`);
    gitOk(wt, ['reset', '-q', 'HEAD', '--', state]);
    write(path.join(wt, 'unrelated.txt'), 'user work');
    gitOk(wt, ['add', '--', 'unrelated.txt']);
    is('migration stages the generated state deletion', gsdt('gsdt-migrate', ['--untrack-generated-state', '--repo', wt], { cwd: R }).status, 0);
    is('exact staged paths', gitOut(wt, ['diff', '--cached', '--name-status']), `D\t${state}\nA\tunrelated.txt`);
    is('local file bytes survive', read(file), '{"generated":2}\n');
    is('base still tracks its file', gitOut(R, ['ls-files', '--', state]), state);
    is('the surviving file is ignored', git(wt, ['check-ignore', '-q', '--', state]).status, 0);
    is('rerunning leaves the index alone', gsdt('gsdt-migrate', ['--untrack-generated-state'], { cwd: wt }).status, 0);
    const dirtyWork = fails('ordinary dirty worktree checks still apply', gsdt('gsdt-wt-finish', ['1'], { cwd: R }));
    hasnt('the staged deletion and other edits need no state migration hint', dirtyWork.stderr, 'gsdt-migrate --untrack-generated-state');
  });

  it('refuses when repository ignore rules expose the local copy', () => {
    const R = project(path.join(W, 'tracked-state-negated'), '', {
      '.planning/state.json': '{"generated":1}\n',
      '.gitignore': '!/.planning/state.json\n',
    });
    const r = fails('the repository ignore rule wins', gsdt('gsdt-migrate', ['--untrack-generated-state'], { cwd: R }));
    has('the error identifies the ignore rules', r.stderr, 'update your Git ignore rules');
    is('the file is still tracked', gitOut(R, ['ls-files', '--', '.planning/state.json']), '.planning/state.json');
    is('no removal is staged', gitOut(R, ['diff', '--cached', '--name-status']), '');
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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

  describe('gsdt-init — the ticket link is gone (0.23.0)', () => {
    it('--tracker and --tracker-command are refused, nothing is written; no question, no tracker line', () => {
      const R = plain('notracker', { 'a.txt': 'x\n' });
      const gone = '--tracker was removed: phases no longer link to tickets — drop the option';
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--tracker', 'clickup', '--no-launch'], { cwd: R });
      fails('gsdt-init --tracker clickup is refused', r);
      has('…with the removed line', r.out, gone);
      is('…nothing written', exists(path.join(R, '.gsd.conf')), false);
      r = gsdt('gsdt-bootstrap-repo', ['--agent', 'claude', '--tracker', 'clickup'], { cwd: R });
      fails('gsdt-bootstrap-repo --tracker clickup is refused', r);
      has('…with the removed line', r.out, gone);
      fails('gsdt-bootstrap-repo --tracker-command is refused', gsdt('gsdt-bootstrap-repo', ['--agent', 'claude', '--tracker-command', 'scripts/t.sh'], { cwd: R }));
      r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: R, input: '3\nscripts/t.sh\n', env: { GSD_TRACKER_ASK: 'always', GSD_TRACKER_LOGIN_ASK: 'always' } });
      is('a plain init: exit 0', r.status, 0);
      hasnt('…no tracker question', r.out, 'Where do this project');
      hasnt('…no tracker line', r.out, /ticket|tracker =|gsdt-tracker|ClickUp/);
      is('…no tracker key', confGet(R, 'tracker'), '');
    });
  });

  describe('gsdt-init — asks whether the project has screens', () => {
    const env = { GSD_UI_ASK: 'always' };
    it('no → ui_gates = off; yes → ui_gates = warn; neither is asked again', () => {
      const N = plain('ui-no', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: N, input: '2\n', env });
      has('the question is asked', r.out, 'Does this project have screens');
      is('no → ui_gates = off', confGet(N, 'ui_gates'), 'off');
      has('…so only Foundation is reserved', r.out, 'the roadmap starts with phase 1 "Foundation"\n');
      const Y = plain('ui-yes', { 'a.txt': 'x\n' });
      r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: Y, input: '\n', env });
      is('Enter = yes → ui_gates = warn', confGet(Y, 'ui_gates'), 'warn');
      has('…both phases are reserved', r.out, 'the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"');
      is('…committed with the bootstrap', gitOut(Y, ['status', '--porcelain', '--', '.gsd.conf']), '');
      r = gsdt('gsdt-init', ['--provider', 'claude', '--no-launch'], { cwd: Y, input: '', env });
      hasnt('a set ui_gates is not asked again', r.out, 'Does this project have screens');
    });
    it('--ui / --no-ui answer it; both together are refused; --ui keeps a strict', () => {
      const R = plain('ui-flag', { 'a.txt': 'x\n' });
      let r = gsdt('gsdt-init', ['--provider', 'claude', '--no-ui', '--no-launch'], { cwd: R, input: '', env });
      hasnt('--no-ui: no question', r.out, 'Does this project have screens');
      is('--no-ui → off', confGet(R, 'ui_gates'), 'off');
      gsdt('gsdt-init', ['--provider', 'claude', '--ui', '--no-launch'], { cwd: R });
      is('--ui turns an off back on', confGet(R, 'ui_gates'), 'warn');
      writeFileSync(path.join(R, '.gsd.conf'), read(path.join(R, '.gsd.conf')).replace('ui_gates = warn', 'ui_gates = strict'));
      gsdt('gsdt-init', ['--provider', 'claude', '--ui', '--no-launch', '--no-commit'], { cwd: R });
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
    const base = ['--provider', 'claude', '--no-ui', '--no-launch'];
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
      const r = inTty(`cd '${R}' && COMMIT=1 SEED=report gsdt-init --provider claude --no-ui --study; echo rc=$?`);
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
      const r = inTty(`cd '${R}' && COMMIT=1 SEED=land gsdt-init --provider claude --no-ui --study; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      has('seeded', r.out, '✔ knowledge base seeded: each phase studies its field first');
      has('the report, in the main checkout', r.out, `• the seed's report (missing, wrong, better): ${R}/.planning/domain/SEED-REPORT.md`);
      hasnt('no warning line', r.out, '⚠ no knowledge base');
    });
    it('the seed cannot start (.planning/ not committed): its reason, "later", exit 0; no report line', { skip: NO_PTY }, () => {
      seedAgent();
      const R = plain('seed-refused', { 'package.json': '{}\n' });
      const r = inTty(`cd '${R}' && SEED=report gsdt-init --provider claude --no-ui --study; echo rc=$?`);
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
      let r = inTty(`cd '${R}' && COMMIT=1 SEED=report gsdt-init --provider claude --no-ui --study --no-launch; echo rc=$?`);
      has('exit 0', r.out, 'rc=0');
      is('no seed', seedOf(R), '');
      has('the line', r.out, '⚠ no knowledge base: phases skip the business steps');
      const N = plain('seed-nostudy', { 'package.json': '{}\n' });
      r = inTty(`cd '${N}' && COMMIT=1 SEED=report gsdt-init --provider claude --no-ui --no-study; echo rc=$?`);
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
      const r = inTty(`cd '${R}' && PLAN=1 gsdt-init --provider claude --no-study --ui`);
      is('in a terminal it runs the session, and the plan is there → exit 0', r.status, 0);
      has('…the session got /gsd-new-project', read(initArgs), 'gsd-new-project');
      has('…it says what the roadmap starts with', r.out, 'the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"');
      has('…it says the plan is ready', r.out, 'plan ready: 4 phase');
      has('…and names the first phase', r.out, 'gsdt-start -p 1');
      has('…a new project whose stack is not approved: one line', r.out, '⚠ the tech stack is not approved by the owner yet (.planning/STACK-CHOICE.md is missing) — the Foundation phase asks first (its stack step)');
      // the session filled and approved the stack: no line
      const S = plain('plan-stack', { 'a.txt': 'x\n' });
      const s2 = inTty(`cd '${S}' && PLAN=1 STACK=1 gsdt-init --provider claude --no-study --ui; echo rc=$?`);
      has('…approved in the session: exit 0', s2.out, 'rc=0');
      has('…plan ready', s2.out, 'plan ready: 4 phase');
      hasnt('…and no stack line', s2.out, 'the tech stack is not approved');
    });
    it('a roadmap without the reserved phases → a warning with the fix, not "plan ready"', { skip: NO_PTY }, () => {
      agent();
      const R = plain('unreserved', { 'a.txt': 'x\n' });
      let r = inTty(`cd '${R}' && PLAN=2 gsdt-init --provider claude --no-study --ui; echo rc=$?`);
      has('an empty repo with screens: both phases are missed', r.out, 'phase 1 should be "Foundation" — it is "catalog"');
      has('…the second too', r.out, 'phase 2 should be "Design system" — it is "cart"');
      has('…with what to tell the agent', r.out, 'make phase 1 "Foundation" and phase 2 "Design system" in the roadmap');
      hasnt('…and no "plan ready"', r.out, 'plan ready');
      hasnt('…nor the line that starts the wrong phase 1', r.out, 'gsdt-start -p');
      has('…a warning: exit 0', r.out, 'rc=0');
      // a repo that has a project and no screens reserves nothing: the same roadmap is ready
      const C = plain('unreserved-code', { 'package.json': '{}\n' });
      r = inTty(`cd '${C}' && PLAN=2 gsdt-init --provider claude --no-study --no-ui`);
      hasnt('code and no screens: nothing reserved', r.out, 'the roadmap starts with');
      has('…so the plan is ready', r.out, 'plan ready: 2 phase');
      hasnt('…and a repo with code gets no stack line', r.out, 'the tech stack is not approved');
    });
    it('a session closed with no ROADMAP → exit 1; --no-launch only prints', { skip: NO_PTY }, () => {
      agent();
      const R = plain('quit', { 'a.txt': 'x\n' });
      let r = inTty(`cd '${R}' && gsdt-init --provider claude --no-study --ui; echo rc=$?`);
      has('a session closed with no ROADMAP → exit 1', r.out, 'rc=1');
      has('…saying to run gsdt-init again', r.out, 'Run gsdt-init again');
      rmSync(initArgs, { force: true });
      r = inTty(`cd '${R}' && gsdt-init --provider claude --no-study --ui --no-launch`);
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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

  // a /gsd-pr-branch helper: the base (maybe newer than the phase's fork) + the phase's code, no .planning/
  const withHelper = (name: string): { R: string; wt: string; hwt: string } => {
    const R = path.join(W, name);
    const wt = path.join(W, `${name}-wt`);
    const hwt = path.join(W, `${name}-hwt`);
    project(R);
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog', wt]);
    write(path.join(wt, 'f.txt'), 'feature\n');
    write(path.join(wt, '.planning', 'phases', '01-catalog', '01-01-PLAN.md'), '# plan\n');
    commit(wt, 'feature');
    write(path.join(R, 'g.txt'), 'the base moved on\n');
    commit(R, 'base change');
    gitOk(R, ['worktree', 'add', '-qb', 'phase-1-catalog-pr', hwt, 'main']);
    write(path.join(hwt, 'f.txt'), 'feature\n');
    commit(hwt, 'feature');
    gitOk(R, ['worktree', 'remove', hwt]);
    return { R, wt, hwt };
  };
  const remoteHas = (R: string, br: string): boolean => git(W, ['--git-dir', `${R}.git`, 'rev-parse', '-q', '--verify', `refs/heads/${br}`]).status === 0;

  it('a -pr helper that holds the phase\'s code (outside .planning/, on a newer base): the PR is opened from it', () => {
    const { R } = withHelper('prh-same');
    writeFileSync(GH_LOG, '');
    const r = gsdt('gsdt-finish', ['1', '--pr'], { cwd: R });
    is('--pr succeeds', r.status, 0);
    has('…head is the helper', read(GH_LOG), '--head phase-1-catalog-pr');
    ok('…the helper pushed', remoteHas(R, 'phase-1-catalog-pr'));
  });

  it('a -pr helper older than a fix on the phase branch: refused before any push', () => {
    const { R, wt } = withHelper('prh-stale');
    write(path.join(wt, 'f.txt'), 'feature, fixed\n');
    commit(wt, 'the fix');
    writeFileSync(GH_LOG, '');
    const r = gsdt('gsdt-finish', ['1', '--pr'], { cwd: R });
    is('--pr refused: exit 1', r.status, 1);
    has('…says the helper is older', r.out, "the PR-helper branch 'phase-1-catalog-pr' is older than the phase branch 'phase-1-catalog'");
    has('…and the way out', r.out, "run /gsd-pr-branch again in the phase worktree, or delete 'phase-1-catalog-pr' to open the PR from 'phase-1-catalog'");
    ok('…nothing pushed', !remoteHas(R, 'phase-1-catalog-pr') && !remoteHas(R, 'phase-1-catalog'));
    is('…no PR', read(GH_LOG), '');
    // a later .planning/-only commit on the phase branch is not a difference
    const { R: R2, wt: wt2 } = withHelper('prh-planning');
    write(path.join(wt2, '.planning', 'phases', '01-catalog', '01-01-SUMMARY.md'), '# done\n');
    commit(wt2, 'summary');
    is('a .planning/-only commit after the helper: --pr succeeds', gsdt('gsdt-finish', ['1', '--pr'], { cwd: R2 }).status, 0);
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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
  it('a Codex-only main does not propagate legacy settings into a stale phase checkout', () => {
    const R = project(path.join(W, 'codex-legacy-settings'), 'providers = claude\n', {
      '.gitignore': '.claude/settings.local.json\n',
    });
    gitOk(R, ['branch', 'phase-1-catalog']);
    const conf = path.join(R, '.gsd.conf');
    write(conf, read(conf).replace('providers = claude', 'providers = codex'));
    commit(R, 'switch to Codex');
    const legacy = path.join(R, '.claude', 'settings.local.json');
    write(legacy, '{"worktree":{"baseRef":"head"}}\n');
    is('reattach the existing phase', gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R }).status, 0);
    const wt = worktreeOf(R, 'phase-1-');
    ok('phase still has an old Claude config', read(path.join(wt, '.gsd.conf')).includes('providers = claude'));
    ok('no Claude settings file was copied or created', !exists(path.join(wt, '.claude', 'settings.local.json')));
    is('reuse the phase', gsdt('gsdt-wt-new', ['--phase', '1'], { cwd: R }).status, 0);
    ok('no Claude settings file was copied on reuse', !exists(path.join(wt, '.claude', 'settings.local.json')));
    is('legacy settings are preserved on disk', baseref(R), 'head');
    hasnt('Doctor skips T034 in the Codex-only project', gsdt('gsdt-doctor', ['--json'], { cwd: R }).stdout, 'T034');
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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
  it('a TERM right after the session opened, while the launcher still writes the lock, reaches it too', { skip: process.platform === 'win32' }, async () => {
    for (const n of ['s-up', 's-sig']) rmSync(f(n), { force: true });
    const js = `import {runSession} from ${JSON.stringify(path.join(PKG, 'src/stdio.ts'))};import {existsSync} from 'node:fs';
await runSession('sh', ['-c', 'trap "echo term > ${f('s-sig')}; exit 0" TERM; echo up > ${f('s-up')}; for i in $(seq 100); do sleep 0.05; done'], '/', () => {
  for (const end = Date.now() + 10000; !existsSync('${f('s-up')}') && Date.now() < end; );
  process.kill(process.pid, 'SIGTERM'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
});`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', js], { encoding: 'utf8', timeout: 20_000 });
    is('the session got it', cat('s-sig'), 'term');
    is('and the launcher waited for its end', `${r.signal}:${r.status}`, 'null:0');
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
    write(path.join(wt, '.planning', 'phases', '01-catalog', '.gitkeep'), '');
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

describe('lint — every file of src/ loads as the first one', () => {
  // files that import each other in a circle work only as long as the right one comes first
  it('no file needs another one loaded before it', async () => {
    const files = ['src', 'src/commands', 'src/tracker'].flatMap((d) => readdirSync(path.join(PKG, d)).filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f}`));
    ok('the files were found', files.length > 100);
    const bad: string[] = [], todo = [...files];
    const one = (f: string): Promise<void> => new Promise((done) => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(path.join(PKG, f)).href)})`], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      p.stderr.on('data', (x) => (err += String(x)));
      p.on('close', (code) => {
        if (code !== 0) bad.push(`${f}: ${/^\w*Error.*$/m.exec(err)?.[0] ?? `exit ${code}`}`);
        done();
      });
    });
    await Promise.all(Array.from({ length: 6 }, async () => { for (let f = todo.pop(); f !== undefined; f = todo.pop()) await one(f); }));
    is('files that do not load alone', bad.join('\n'), '');
  });
});

describe('lint — gsd-* is gsd-core\'s prefix (0.10.0)', () => {
  // Our commands are gsdt-*: a gsd-* one could clash with a gsd-core skill.
  const OLD_RE = /(^|[^/A-Za-z0-9_.-])gsd-(init|start|list|finish|doctor|update|bootstrap-repo|planning-repair|ui|codex-wait|batch|batch-report|wt-new|wt-finish|worktree-guard|flow-next|planning-merge|derive-port|rules|migrate)([^A-Za-z0-9-]|$)/;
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

/** the flow skill and its steps file, which `gsdt-rules step` prints a part of */
const flowAll = (): string => `${read(path.join(PKG, 'skills/gsdt-flow/SKILL.md'))}\n${read(path.join(PKG, 'skills/gsdt-flow/steps.md'))}`;
/** a skill split into SKILL.md and parts.md (gsdt-domain, gsdt-ux): both, as `gsdt-rules skill <name> --part` prints them */
const skillAll = (name: string): string => `${read(path.join(PKG, `skills/${name}/SKILL.md`))}\n${read(path.join(PKG, `skills/${name}/parts.md`))}`;

describe('the gsdt-idea skill — the step before gsdt-start', () => {
  const SK = path.join(PKG, 'skills/gsdt-idea/SKILL.md');
  const FLOW = path.join(PKG, 'skills/gsdt-flow/steps.md');
  it('a UI-SPEC is written by page, and the builders read it by heading', () => {
    const part = (n: string): string => (read(FLOW).split(/^## /m).find((x) => x.startsWith(n)) ?? '').replace(/\s+/g, ' ');
    const spec = part('`ui-phase`'), build = part('`verifier` / `execute`');
    has('one heading for each page of the layout', spec, 'one `## Page: /path` for each page of `pages:` in `<P>-LAYOUT.md`');
    has('what holds for every page above them', spec, 'Above them, under `## Shared`, all that holds for every page');
    has('nothing of one page in the shared part', spec, 'nothing of one page stands there');
    has('the table our planner and gsd-core look for by its name', spec, '`## UI Considerations` keeps a heading of its own');
    has('why', spec, 'a helper then reads only the shared parts and its page');
    has('an agreed spec stays', spec, 'Never rewrite a spec the user agreed only to give it these headings');
    has('the builders read by heading', build, 'When `<P>-UI-SPEC.md` has `## Page:` headings, tell each builder to read it by heading');
    has('and another page before they change it', build, 'before it changes something on another page, that heading first');
  });
  it('says what it never does, and hands over a command', () => {
    ok('skills/gsdt-idea/SKILL.md exists', existsSync(SK));
    const sk = read(SK);
    has('its name', sk, /^name: gsdt-idea$/);
    has('it takes plain words', sk, 'Takes plain words.');
    has('it never claims: gsdt-start is printed, not run', sk, 'Never run `gsdt-start`');
    has('…and says so again at the hand-over', sk, 'Print the command; do not run it.');
    has('it writes nothing to the repo', sk, '**It writes nothing to the repo.**');
    has('it does not run gsd-explore (that one commits in the checkout)', sk, 'Do not run `gsd-explore`');
    has('the brief needs a yes to the exact text', sk, 'ask for a yes to this exact text');
    has('it never invents product intent', sk, '**Never invent product intent.**');
    has('the hand-over uses the full flow and the agreed brief, saved outside the repo', sk, 'print `gsdt-start --flow -n "<Title>" --brief <that file>`');
    has('…the brief file never in the checkout', sk, 'to a file OUTSIDE the repo');
    has('…pasting stays as the fallback', sk, 'the brief in a block to paste as the first message of the phase session');
    hasnt('no ticket tracker (removed in 0.23.0)', sk, /tracker|ticket/i);
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
  });
  it('the flow reads a saved ticket (from before 0.23.0) before discuss; the rules name the skill', () => {
    has('flow skill: discuss starts from <P>-BRIEF.md', read(FLOW), 'First read `<P>-BRIEF.md`');
    has('…or a saved <P>-TICKET.md', read(FLOW), 'in a phase from before, `<P>-TICKET.md`');
    hasnt('flow skill: no ticket step', read(FLOW), '## `ticket`');
    has('the toolkit rules send a rough idea to the skill before a phase claim', rulesText('off'), /rough idea[^.]*`gsdt-idea`[^.]*before claiming a phase/i);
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
    has('the flow skill has the stack row', read(path.join(PKG, 'skills/gsdt-flow/steps.md')), '## `stack`');
    has('the doctor skill knows T093', read(path.join(PKG, 'skills/gsdt-doctor/SKILL.md')), 'T093');
  });
});

describe('gsdt-film and gsdt-personas — a video of each phase: the skill matches the commands', () => {
  it('every form, flag, exit word and env name the skill names is in --help', () => {
    const sk = read(path.join(PKG, 'skills/gsdt-film/SKILL.md'));
    has('its name', sk, /^name: gsdt-film$/m);
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
    ok('the skill is under 12 KiB', Buffer.byteLength(sk) < 12 * 1024);
    const hf = gsdt('gsdt-film', ['--help']).stdout;
    const hp = gsdt('gsdt-personas', ['--help']).stdout;
    const forms = ['gsdt-film init [<N>]', 'gsdt-film check [<N>]', 'gsdt-film run [<N>] [--part main|other] [--scene <id>] [--version <name>]', 'gsdt-film status [<N>] [--json]', 'gsdt-film init [<N>] --version <name>', 'gsdt-film journey [<name>] [--version <name>] [--list]'];
    for (const c of forms) has(`the skill names ${c}`, sk, c);
    for (const c of forms) has(`--help names ${c}`, hf, c);
    for (const c of ['no-journeys', 'GSDT_FILM_VERSION', 'FILM-JOURNEYS.md', 'versions:', 'locale=', 'scheme=dark', 'do:', '«…»', '(AR).mp4']) { has(`the skill names ${c}`, sk, c); has(`--help names ${c}`, hf, c); }
    hasnt('no "later: journeys / other languages" line', sk, 'Later, not built');
    for (const c of ['gsdt-personas init', 'gsdt-personas status [--json]']) { has(`the skill names ${c}`, sk, c); has(`gsdt-personas --help names ${c}`, hp, c); }
    for (const w of ['no-film', 'no-personas', 'no-url', 'remote', 'no-ffmpeg', 'env', 'no-playwright', 'seed', 'ffmpeg', 'crash', 'no-runner', 'no-journeys']) { has(`the skill names reason ${w}`, sk, w); has(`--help names reason ${w}`, hf, w); }
    for (const e of ['GSDT_FILM_URL', 'GSDT_FILM_PART', 'GSDT_FILM_SCENE']) has(`the skill names ${e}`, sk, e);
    for (const f of ['--part', '--scene', '--json', '--repo', 'film_dir', '{env:NAME}', 'fresh: yes', 'allow:', 'never say:', 'PERSONAS.md', '-FILM.md']) has(`the skill names ${f}`, sk, f);
    for (const f of ['--part', '--scene', '--json', '--repo', 'film_dir']) has(`--help names ${f}`, hf + hp, f);
    for (const k of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']) has(`the skill names ${k}`, sk, k);
    for (const k of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']) has(`--help names ${k}`, hf, k);
    has('never "approved"', sk, 'clean (runner-checked)');
    has('the worktrees skill lists gsdt-film', read(path.join(PKG, 'skills/gsdt-worktrees/SKILL.md')), '| `gsdt-film` |');
    has('the worktrees skill lists gsdt-personas', read(path.join(PKG, 'skills/gsdt-worktrees/SKILL.md')), '| `gsdt-personas` |');
  });
});

describe('gsdt-accept — the owner test: the skills match the command', () => {
  it('every form the skills name is in --help', () => {
    const sk = skillAll('gsdt-domain');
    const h = gsdt('gsdt-accept', ['--help']).stdout;
    const forms = ['gsdt-accept run', '--print-brief', '--from <file> --reviewer', '--fresh', 'gsdt-accept overrule', '--by "<who>: <why>"', 'gsdt-accept status', 'gsdt-accept audit --phase <N>', '--reqs <reqs-file>', '--remote', '--out', 'reason=no-requirements', 'reason=remote', 'reason=incomplete', 'reason=no-wall'];
    for (const c of forms) has(`the skill names ${c}`, sk, c);
    for (const c of forms.map((x) => x.replace('reason=', ''))) has(`--help names ${c}`, h, c);
    has('the six uses', sk, 'Six uses.');
    has('never overrule before the yes', sk, 'never runs `gsdt-accept overrule`');
    has('the flow skill has the acceptance row', read(path.join(PKG, 'skills/gsdt-flow/steps.md')), '## `acceptance`');
    has('the worktrees skill lists the command', read(path.join(PKG, 'skills/gsdt-worktrees/SKILL.md')), '| `gsdt-accept` |');
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
  });
});

describe('the layout step takes its user from the personas: one wording in the rules block, the guard, the flow skill', () => {
  it('none of them says to agree with the user who uses the screens', async () => {
    const { RULES_SCREENS } = await import('../../src/rules-text.ts');
    const rules = RULES_SCREENS.replace(/\s+/g, ' ');
    has('the rules block', rules, 'each phase with screens takes its user from the personas and agrees with the user the 1–3 jobs');
    hasnt('…not the old words', rules, 'agrees with the user who uses');
    const steps = read(path.join(PKG, 'skills/gsdt-flow/steps.md')).replace(/\s+/g, ' ');
    has('the flow skill\'s layout part', steps, 'take `user:` from `.planning/PERSONAS.md` (`gsdt-personas show`; never ask who)');
    hasnt('…not the old words', steps, 'agree with the user who');
  });
});

describe('the layout step takes its user from the personas (docs/plan-film.md §5): the skill matches gsdt-personas --help', () => {
  it('the design part runs gsdt-personas status and show; --help has both forms; the jobs are still agreed', () => {
    const design = gsdt('gsdt-rules', ['skill', 'gsdt-ux', '--part', 'design']).stdout;
    const flat = design.replace(/\s+/g, ' ');
    const hp = gsdt('gsdt-personas', ['--help']).stdout;
    for (const c of ['gsdt-personas status', 'gsdt-personas show', 'gsdt-personas init']) { has(`the design part names ${c}`, flat, c); has(`gsdt-personas --help names ${c}`, hp, c); }
    has('--help: the show form', hp, 'gsdt-personas show [<Name>] [--json]');
    has('the user is not asked', flat, 'Do not ask the user who it is');
    has('…the tasks still are', flat, 'the tasks are agreed with the user');
    has('…ask once only with no basis', flat, 'Ask the user, once, only when nothing the project knows says who uses these screens');
    has('the example user line names a person', design, /^ {3}user: Mona, front-desk lead, /m);
    hasnt('no old "Ask who" step', design, '**Ask who**');
    has('the skill\'s never-list', read(path.join(PKG, 'skills/gsdt-ux/SKILL.md')), 'It never decides the jobs alone (the user is from the personas)');
    has('the owner test carries the personas', skillAll('gsdt-domain').replace(/\s+/g, ' '), 'the personas when the project has them (`.planning/PERSONAS.md`');
  });
});

describe('gsdt-ui agree and screens — the flow skill matches --help', () => {
  it('every form the flow skill names is in --help', () => {
    const sk = read(path.join(PKG, 'skills/gsdt-flow/steps.md'));
    const h = gsdt('gsdt-ui', ['--help']).stdout;
    for (const c of ['gsdt-ui agree <N> --by "<who: their words>"', 'gsdt-ui screens <N> yes|no --by "<who: their words, or where it is written>"']) has(`the skill names ${c}`, sk, c);
    for (const c of ['gsdt-ui agree [<N>] --by "<who: their words>"', 'gsdt-ui screens [<N>] yes|no [--by "<who: their words, or where it is written>"]']) has(`--help names ${c}`, h, c);
    has('the flow skill has the ui-agree part', sk, '## `ui-agree`');
    has('the replan row shows the findings first', sk, /## `replan`\n\nBefore the replan the user sees the findings/);
  });
});

describe('gsdt-domain and gsdt-reqs — the knowledge base, a phase\'s requirements, one skill', () => {
  it('are commands: package.json bin, the launchers, --help', () => {
    const pkg = JSON.parse(read(path.join(PKG, 'package.json'))) as { bin: Record<string, string> };
    is('39 commands', Object.keys(pkg.bin).length, 39);
    const lock = JSON.parse(read(path.join(PKG, 'package-lock.json'))) as { packages: Record<string, { bin?: Record<string, string> }> };
    for (const [c, sub] of [['gsdt-domain', 'domain'], ['gsdt-reqs', 'reqs'], ['gsdt-sheet', 'sheet'], ['gsdt-stack', 'stack'], ['gsdt-accept', 'accept'], ['gsdt-compact', 'compact'], ['gsdt-memory', 'memory'], ['gsdt-personas', 'personas'], ['gsdt-film', 'film'], ['gsdt-plan', 'plan'], ['gsdt-foreman', 'foreman']] as const) {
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
    for (const c of ['gsdt-reqs review [<N>]', '--print-brief', '--from <file> --reviewer', '--from <file> --second --reviewer', '--no-second', 'gsdt-reqs approve [<N>]', '--as-written "<why>"', '--repo', 'reason=usage-limit']) has(`gsdt-reqs --help names ${c}`, r.stdout, c);
    for (const sk of ['gsdt-domain', 'gsdt-flow']) has(`the ${sk} skill names approve --as-written`, (sk === 'gsdt-flow' ? flowAll() : skillAll(sk)), 'gsdt-reqs approve <N> --as-written "<why>"');
    hasnt('gsdt-reqs --help: no knowledge-base subcommand', r.stdout, /gsdt-reqs (seed|status|sources|facts|fold|resolve)/);
    is('gsdt-reqs -h: exit 0', gsdt('gsdt-reqs', ['-h']).status, 0);
    is('gsdt-reqs: no subcommand: exit 64', gsdt('gsdt-reqs', []).status, 64);
    const u = gsdt('gsdt-reqs', ['seed']);
    is('gsdt-reqs: an unknown subcommand: exit 64', u.status, 64);
    has('lists the requirements commands', u.stderr, 'unknown subcommand: seed (review, sheet-review, approve, examples)');
    is('gsdt-reqs: an unknown option: exit 64', gsdt('gsdt-reqs', ['review', '--json']).status, 64);
  });
  it('the skill matches the commands', () => {
    const sk = skillAll('gsdt-domain');
    has('its name', sk, /^name: gsdt-domain$/);
    hasnt('provider-neutral: no literal Skill() calls', sk, 'Skill(');
    for (const c of ['gsdt-reqs review <N> --print-brief', 'gsdt-reqs review <N> --from <file>', '--second --reviewer', 'gsdt-reqs review <N> --no-second', 'gsdt-reqs approve <N>', 'gsdt-domain facts --base', 'gsdt-domain resolve <key> --keep <n>', 'gsdt-domain status', 'gsdt-domain sources']) {
      has(`the skill names ${c}`, sk, c);
    }
    for (const c of ['gsdt-domain review', 'gsdt-domain approve']) hasnt(`the skill no longer names ${c}`, sk, c);
    hasnt('the flow skill no longer names gsdt-domain review|approve', flowAll(), /gsdt-domain (review|approve)/);
    has('the draft is never named SPEC', sk, 'never name it <P>-SPEC.md');
  });
});

describe('a fresh helper: one answer (gsdt-rules helper), and the builder never judges in its place', () => {
  const FN = read(path.join(PKG, 'src/commands/flow-next.ts'));
  const UX = skillAll('gsdt-ux');
  const DOM = skillAll('gsdt-domain');
  const FLOW = flowAll();
  const flat = (s: string): string => s.replace(/\s+/g, ' ');
  it('every flow note that needs a helper names gsdt-rules helper', () => {
    for (const [what, re] of [
      ['the gap-review fallback', /a fresh helper reviews at once \(how to start one: gsdt-rules helper\)/],
      ['the second gap review', /a second review by a fresh helper \(how to start one: gsdt-rules helper\)/],
      ['the sketch try (stop=)', /"Try the hardest job first"; how to start one: gsdt-rules helper\)/],
      ['the sketch try (no winner)', /\(the gsdt-ux skill, "Try the hardest job first"; how to start one: gsdt-rules helper\)/],
      ['E1 of the look', /E1 comes from a fresh helper .*how to start one: gsdt-rules helper\), never from you/],
      ['the owner test fallback', /takes the room \(how to start one: gsdt-rules helper\)/],
    ] as const) has(what, FN, re);
  });
  it('the skills point at gsdt-rules helper', () => {
    has('gsdt-ux: the sketch try', flat(UX), 'start a fresh helper (`gsdt-rules helper` says how in your agent)');
    has('gsdt-ux: E1', flat(UX), 'Start it as `gsdt-rules helper` says. If no helper can run, tell the user and stop: never answer E1 yourself.');
    has('gsdt-domain: the review fallback', flat(DOM), 'Start a fresh helper (`gsdt-rules helper` says how in your agent)');
    has('gsdt-domain: the second review', flat(DOM), 'Start a fresh helper (`gsdt-rules helper`) that has not seen you make the draft');
    has('gsdt-domain: the owner test fallback', flat(DOM), "(`gsdt-rules helper` says how to start one in your agent)");
    has('gsdt-flow: the general rule', flat(FLOW), 'start it as `gsdt-rules helper` says for your agent');
  });
  it('no skill and no flow note lets the builder do E1, the second review or the owner test itself', () => {
    const texts: Array<[string, string]> = [['src/commands/flow-next.ts', FN], ['src/commands/ui.ts', read(path.join(PKG, 'src/commands/ui.ts'))]];
    for (const d of readdirSync(path.join(PKG, 'skills'))) {
      for (const n of ['SKILL.md', 'parts.md', 'steps.md']) {
        const f = path.join(PKG, 'skills', d, n);
        if (existsSync(f)) texts.push([`skills/${d}/${n}`, read(f)]);
      }
    }
    for (const [name, t] of texts) {
      for (const re of [/no helpers in this agent/i, /do it yourself from (the|its) pictures/i, /a new read-only session of the agent/i, /answer E1 when a fresh helper is available/i]) {
        hasnt(`${name}: ${re.source}`, flat(t), re);
      }
    }
  });
});

describe('the flow skill stays small: each step\'s text comes from gsdt-rules step', () => {
  const SK = read(path.join(PKG, 'skills/gsdt-flow/SKILL.md'));
  const FN = read(path.join(PKG, 'src/commands/flow-next.ts'));
  const steps = [...new Set([...FN.matchAll(/emit\('([a-z-]+)'/g)].map((m) => m[1] as string))];
  it('SKILL.md is under 12 KiB (Claude loads it whole at every /gsdt-flow) and sends each step to gsdt-rules step', () => {
    ok(`SKILL.md is ${Buffer.byteLength(SK)} bytes`, Buffer.byteLength(SK) < 12 * 1024);
    has('it names gsdt-rules step', SK, 'gsdt-rules step <step>');
  });
  it('every step gsdt-flow-next names has its own part', () => {
    ok('the step list was found', steps.length > 20);
    for (const s of steps) {
      const r = gsdt('gsdt-rules', ['step', s]);
      is(`gsdt-rules step ${s}: exit`, r.status, 0);
      has(`gsdt-rules step ${s}: its heading`, r.stdout, new RegExp(`^## .*\`${s}\``, 'm'));
    }
  });
  it('a step prints only its own part', () => {
    const d = gsdt('gsdt-rules', ['step', 'discuss']).stdout;
    has('discuss: the brief first', d, 'First read `<P>-BRIEF.md`');
    hasnt('discuss: not the review part', d, 'gsdt-codex-wait');
  });
  describe('plan waves', () => {
    const outputs = new Map<string, string>();
    const guidance = (step: string): string => {
      const cached = outputs.get(step);
      if (cached !== undefined) return cached;
      const result = gsdt('gsdt-rules', ['step', step]);
      is(step + ' rules exit', result.status, 0);
      const text = result.stdout.replace(/\s+/g, ' ');
      outputs.set(step, text);
      return text;
    };
    it('asks for a concrete reason for each dependency in the plans', () => {
      for (const step of ['plan', 'replan', 'gaps', 'review']) {
        const rules = guidance(step);
        has(step + ' preserves Core IDs', rules, /`depends_on`.*full plan ID/);
        has(step + ' explains the wait', rules, /plan body.*functional.*shared infrastructure.*file conflict.*test conflict/);
        has(step + ' rejects artificial ordering', rules, 'Plan numbering alone');
      }
    });
    it('groups independent plans while protecting downstream plans and shared resources', () => {
      for (const step of ['plan', 'replan', 'gaps']) {
        const rules = guidance(step);
        has(step + ' groups independent plans', rules, /independent plans.*earliest safe.*`wave`.*downstream/);
        has(step + ' checks the graph', rules, 'missing, forward or cyclic references');
        has(step + ' checks edits and deletes', rules, /files_modified.*files_deleted/);
        has(step + ' checks beyond files', rules, /shared mutable.*test isolation.*uncertain.*apart/);
        has(step + ' preserves constraints', rules, /completed plans.*verification gates.*execution settings/);
      }
    });
    it('checks the waves Core actually derives from dependencies after saving', () => {
      for (const step of ['plan', 'replan', 'gaps']) {
        const rules = guidance(step);
        has(step + ' orders conflicts explicitly', rules, /required ordering.*`depends_on`/);
        has(step + ' checks the real schedule', rules, /gsd_run query phase-plan-index <N>.*warnings.*waves/);
      }
    });
    it('keeps the owner review report out of planning and gap execution', () => {
      for (const step of ['plan', 'gaps']) {
        hasnt(step + ' has no new review stop', guidance(step), 'At the existing owner stop');
      }
    });
    it('uses the existing independent review and keeps the owner decision', () => {
      const review = guidance('review');
      has('both directions', review, /unnecessary waits.*unsafe overlap/);
      has('single review', review, 'no extra review round');
      has('reports actual grouping', review, /plan IDs by wave.*before and after/);
      has('owner still sees findings', review, 'before the replan');
      has('replan honors decisions', guidance('replan'), 'accepted changes');
    });
    it('keeps the wave instructions out of startup, execution and unrelated steps', () => {
      const heading = '## Plan dependencies and waves';
      has('present when planning', guidance('plan'), heading);
      for (const step of ['discuss', 'execute', 'verifier', 'verify-work']) {
        hasnt(step, guidance(step), heading);
      }
      hasnt('startup', rulesText('on', true), heading);
    });
  });
  it('focused verification keeps required gates in the shared and delegated rules', () => {
    for (const domain of [false, true]) {
      const rules = rulesText('off', domain).replace(/\s+/g, ' ');
      has('focused iteration', rules, /quick and delegated fixes.*focused test.*before coding/);
      has('no waiver for broad checks', rules, 'Keep all required checks on schedule');
    }
  });
  it('focused verification reaches every kind of batch item', () => {
    const batch = read(path.join(PKG, 'skills/gsdt-batch/SKILL.md')).replace(/\s+/g, ' ');
    has('quick and fast executors', batch, /quick, batch or fast executor.*focused test.*required checks/);
  });
  it('focused verification separates task commands from broader checks during planning', () => {
    for (const step of ['plan', 'replan', 'review', 'gaps']) {
      const rules = gsdt('gsdt-rules', ['step', step]).stdout.replace(/\s+/g, ' ');
      has(step + ' names a runnable test', rules, 'focused test command');
      has(step + ' preserves the validation schedule', rules, /full suite.*validation schedule/);
    }
  });
  it('focused verification reaches executors and gap fixes through the gsdt-quality build part', () => {
    for (const step of ['execute', 'gaps']) {
      const rules = gsdt('gsdt-rules', ['step', step]).stdout.replace(/\s+/g, ' ');
      has(step + ' names the build part', rules, '`gsdt-rules skill gsdt-quality --part build`');
      has(step + ' delegates, also for gap fixes', rules, /to each executor, including for gap fixes/);
    }
    const build = gsdt('gsdt-rules', ['skill', 'gsdt-quality', '--part', 'build']).stdout.replace(/\s+/g, ' ');
    has('build delegates', build, 'Pass these rules to each executor, including for gap fixes.');
    has('build requires real failures', build, /intended reason.*shared prerequisite/);
    has('build reruns after a fix', build, 'rerun affected checks');
    has('build preserves required checks', build, 'every required gate');
    has('build keeps isolation and timeouts', build, 'Keep project isolation and timeout settings intact');
    for (const step of ['discuss', 'plan', 'verifier']) {
      const text = gsdt('gsdt-rules', ['step', step]).stdout;
      hasnt(step + ' omits executor notes', text, 'to each executor, including for gap fixes');
      hasnt(step + ' omits the build part', text, 'gsdt-quality --part build');
    }
  });
  it('focused verification delegates required reads and limits optional context', () => {
    const rules = gsdt('gsdt-rules', ['step', 'execute']).stdout.replace(/\s+/g, ' ');
    has('executor reading scope', rules, /required full reads.*relevant sections/);
  });
  it('focused verification records timings alongside concise evidence', () => {
    const build = gsdt('gsdt-rules', ['skill', 'gsdt-quality', '--part', 'build']).stdout.replace(/\s+/g, ' ');
    has('build records observed costs', build, /SUMMARY.*elapsed time.*exit status/);
    has('build keeps evidence concise', build, 'failure excerpts');
    has('build never reruns for timing', build, /never rerun only to collect timing/i);
  });
  it('the plan steps load the gsdt-quality plan part and the review flags an unexplained serial run', () => {
    for (const step of ['plan', 'replan', 'review', 'gaps']) {
      const rules = gsdt('gsdt-rules', ['step', step]).stdout.replace(/\s+/g, ' ');
      has(step + ' names the plan part', rules, '`gsdt-rules skill gsdt-quality --part plan`');
      has(step + ' flags a serial run with no reason', rules, /plan review flags a serial or one-worker (test )?command .*no (named )?reason/);
    }
    for (const step of ['validate', 'verify-work']) {
      has(step + ' names the run part', gsdt('gsdt-rules', ['step', step]).stdout, '`gsdt-rules skill gsdt-quality --part run`');
    }
  });
  it('session rules and idea briefs leave routine defaults to the agent', () => {
    for (const domain of [false, true]) {
      const rules = rulesText('off', domain);
      has('resolve defaults', rules, /routine engineering and UX choices.*without asking/);
      has('retain policy questions', rules, 'money, legal duties, privacy or permissions');
    }
    has('idea filters open questions', read(path.join(PKG, 'skills/gsdt-idea/SKILL.md')), 'Keep routine engineering and UX choices out of the brief');
  });
  it('discussion resolves routine defaults even when the result is visible', () => {
    const discuss = gsdt('gsdt-rules', ['step', 'discuss']).stdout;
    has('local actions', discuss, /offline.*language switching.*account menu/i);
    has('failed action', discuss, /sign-out fails/);
    has('policy boundary', discuss, /who may approve refunds/);
    has('no artificial stop', discuss, 'without inventing a question');
    hasnt('no retry poll', SK, 'Should a failed upload retry once?');
    hasnt('no blanket ban on defaults', SK, 'Never auto-answer discuss questions');
  });
  it('requirements and reviews exclude routine defaults from owner questions', () => {
    for (const p of ['study', 'draft', 'review', 'sheet', 'accept', 'audit']) {
      const text = gsdt('gsdt-rules', ['skill', 'gsdt-domain', '--part', p]).stdout;
      has(p + ' separates defaults from policy', text, /routine engineering and UX choices.*without asking/);
      has(p + ' excludes defaults from the sheet', text, /out of owner guesses and decisions/);
    }
  });
  it('product questions use the evidence check without loading the approval sheet', () => {
    for (const step of ['discuss', 'replan', 'verify-work']) {
      const result = gsdt('gsdt-rules', ['step', step]);
      is(step + ' exit', result.status, 0);
      hasnt(step + ' avoids approval material', result.stdout, 'gsdt-domain --part sheet');
      for (const rule of ['source link', 'trade-off', 'adjacent feature', 'owner knows']) {
        has(step + ' preserves ' + rule, result.stdout, rule);
      }
    }
    has('scoped loads finish the lookup', SK, 'For an unsplit skill');
  });
  it('an unknown step exits 64 and lists the steps', () => {
    const r = gsdt('gsdt-rules', ['step', 'nope']);
    is('exit', r.status, 64);
    has('lists them', r.stderr, /no step named nope; the steps are .*discuss/);
  });
  it('big documents are read by part, not whole', () => {
    has('the flow skill says so', SK, 'never `cat` a whole long document');
  });
  it('scopes project references to the current task while honoring full-read requirements', () => {
    has('selection unit', SK, 'current task or decision');
    has('required inputs', SK, 'required full reads');
    has('incomplete evidence', SK, 'missing or conflicting evidence');
  });
  it('hands decision-scoped evidence and completion checks to live discussion', () => {
    const d = gsdt('gsdt-rules', ['step', 'discuss']).stdout;
    for (const marker of ['next unanswered question', 'checkpoint', 'heading, row, or item', 'project-wide constraints', 'remaining questions', 'required evidence', 'record the deciding source', 'unresolved conflict']) {
      has('discuss includes ' + marker, d, marker);
    }
  });
  it('lets new briefs attach a precise source to each open question before approval', () => {
    const idea = read(path.join(PKG, 'skills/gsdt-idea/SKILL.md'));
    has('brief source pointers', idea, 'heading, row, or item');
    ok('source pointers are part of the proposed brief', idea.indexOf('heading, row, or item') < idea.indexOf('Show it and ask for a yes to this exact text'));
  });
});

describe('screens and design names', () => {
  it('gsdt-screens has its own help and delegates to gsdt-ui', () => {
    const help = gsdt('gsdt-screens', ['--help']);
    is('screens help exits 0', help.status, 0);
    for (const sub of ['check', 'validate', 'audit', 'findings']) has(`screens help names ${sub}`, help.stdout, `gsdt-screens ${sub}`);
    const old = gsdt('gsdt-ui', ['status']);
    const alias = gsdt('gsdt-screens', ['status']);
    is('same status code', alias.status, old.status);
    is('same status output', alias.stdout, old.stdout);
  });
  it('gsdt-design loads the same parts as gsdt-ux, with layout named design before', () => {
    for (const [name, old] of [['style', 'style'], ['layout', 'design'], ['validate', 'validate'], ['review', 'review'], ['audit', 'audit']]) {
      const result = gsdt('gsdt-rules', ['skill', 'gsdt-design', '--part', name]);
      const legacy = gsdt('gsdt-rules', ['skill', 'gsdt-ux', '--part', old]);
      is(`${name}: exit`, result.status, 0);
      is(`${old}: existing exit`, legacy.status, 0);
      is(`${name}: shares the selected content`, result.stdout.slice(result.stdout.indexOf('\n## `')), legacy.stdout.slice(legacy.stdout.indexOf('\n## `')));
    }
    const invalid = gsdt('gsdt-rules', ['skill', 'gsdt-design', '--part', 'nope']);
    is('unknown part', invalid.status, 64);
    has('lists public names', invalid.stderr, 'style, layout, validate, review, audit');
  });
});

describe('the gsdt-quality skill — checks that prove the work, fast', () => {
  const SKQ = path.join(PKG, 'skills/gsdt-quality');
  const part = (p: string): string => gsdt('gsdt-rules', ['skill', 'gsdt-quality', '--part', p]).stdout.replace(/\s+/g, ' ');
  const HEAD: Record<string, string> = {
    plan: '## `plan` — choose how each behavior is proven',
    build: '## `build` — the test loop while building',
    flaky: '## `flaky` — a failure that comes and goes',
    run: '## `run` — the required runs at a gate',
  };
  it('has its name, a description, both provider forms and no literal Skill() call', () => {
    const sk = read(path.join(SKQ, 'SKILL.md'));
    has('its name', sk, /^name: gsdt-quality$/m);
    has('when to use it', sk, 'Use when gsdt-flow names it');
    has('Claude form', sk, '/gsdt-quality');
    has('Codex form', sk, '$gsdt-quality');
    hasnt('no Skill() call', sk, 'Skill(');
    has('it teaches, gates stay in code', sk.replace(/\s+/g, ' '), /enforces nothing/);
  });
  it('each part prints the shared rules, its own heading and no other part', () => {
    for (const [p, heading] of Object.entries(HEAD)) {
      const r = gsdt('gsdt-rules', ['skill', 'gsdt-quality', '--part', p]);
      is(`${p}: exit`, r.status, 0);
      has(`${p}: the shared never list`, r.stdout, '## What it never does');
      has(`${p}: no automatic retry (shared)`, r.stdout.replace(/\s+/g, ' '), 'never adds an automatic retry to make a failure pass');
      has(`${p}: its heading`, r.stdout, heading);
      for (const [q, other] of Object.entries(HEAD)) if (q !== p) hasnt(`${p}: not ${q}`, r.stdout, other);
    }
    is('an unknown part exits 64', gsdt('gsdt-rules', ['skill', 'gsdt-quality', '--part', 'nope']).status, 64);
  });
  it('after review: replacement evidence, prescribed stages, failure sorting, conditional data rules', () => {
    const shared = read(path.join(SKQ, 'SKILL.md')).replace(/\s+/g, ' ');
    has('e2e: passing replacement', shared, /never removes or narrows an end-to-end test until each of its assertions has a passing replacement/);
    has('e2e: the connection stays covered', shared, /parts really connected.*still covered/);
    has('e2e: required review or approval', shared, /review or approval the project requires/);
    hasnt('e2e: mapping alone is gone', shared, 'before its assertions are mapped');
    const plan = part('plan');
    has('plan: prescribed commands keep their stage', plan, /every command the project or the plan prescribes stays at its prescribed stage/);
    has('plan: never later', plan, 'never moves a required check to a later gate');
    has('plan: pagination is conditional', plan, /When the behavior depends on finding a record in a list that pages/);
    has('plan: isolate what the project uses', plan, /own copy of each mutable resource the project uses/);
    const run = part('run');
    hasnt('run: no "only the first"', run, 'Only the first is fixed in the product');
    has('run: three records', run, /the cause, the result on the baseline, and what it means for the gate/);
    has('run: age is not blocking', run, /tells its age, not whether it blocks/);
    has('run: unmet stays open', run, /stays open until it is fixed or deferred through the project's authorized process/);
    has('run: reset data per trial', run, /independently reset data/);
    has('run: count each execution', run, /count each execution once, including separate executions of an identical command/i);
    const build = part('build');
    has('build: then the dependents', build, 'Once the prerequisite passes, run all affected dependent cases.');
    hasnt('build: not circular', build, 'say what changed');
    has('build: reread as needed', build, /keep the result and reread it as needed/i);
    hasnt('build: not "read once"', build, 'Read the result once');
    for (const step of ['review', 'replan']) {
      has(step + ': fixed prompt serial fallback', gsdt('gsdt-rules', ['step', step]).stdout.replace(/\s+/g, ' '), /reviewer prompt is fixed, check both when assessing the findings, and flag yourself a serial or one-worker test command with no named reason\. Prescribed commands survive the review unchanged/);
    }
  });
  it('names no test tool: a project\'s tools stay in the project', () => {
    for (const n of ['SKILL.md', 'parts.md']) hasnt(n, read(path.join(SKQ, n)), /vitest|playwright|jest|pytest|cypress|docker/i);
  });
  it('each part carries its key rule', () => {
    has('plan: a serial run needs a named reason', part('plan'), /One-worker or serial runs need a named reason/);
    has('plan: "to be safe" is no reason', part('plan'), '"To be safe" is not a reason.');
    has('plan: the review flags it', part('plan'), /plan review flags a serial or one-worker command/);
    has('build: shared prerequisite first', part('build'), /shared prerequisite.*one representative case first/);
    has('build: never from a launch acknowledgement', part('build'), 'never from a launch acknowledgement');
    has('build: no full run to watch a failure', part('build'), /Never use a full run to reproduce or watch a failure.*FULL_RUN_WHY.*third needs the owner's typed yes/);
    has('flaky: no automatic retry', part('flaky'), /Never add an automatic retry, a longer sleep or a skip/);
    has('flaky: reproduce narrow, under made load', part('flaky'), /never with a full run.*under made load/);
    hasnt('flaky: the load is not a full run', part('flaky'), /under the load it failed in/);
    has('run: one full run to confirm', part('run'), /narrow first.*then ONE full run to confirm/);
    has('run: same-revision comparison', part('run'), /compare both ways on the same revision, the same test ids and the same fixture/);
    has('run: serial pass clears nothing', part('run'), 'a serial pass does not clear a parallel failure');
  });
});

describe('the domain and ux skills stay small: each part comes from gsdt-rules skill --part', () => {
  const KIB = 1024;
  // the part each skill's SKILL.md table names, with one sentence only that part (or a shared part of it) holds
  const PARTS: Record<string, Record<string, string>> = {
    'gsdt-domain': {
      seed: 'Hold the roadmap against what you learned.',
      study: 'Write how the job is done today',
      draft: 'Use gsd-core\'s spec format',
      review: 'Back with the writer.',
      sheet: 'It is the only thing the owner reads',
      keep: 'Nothing to keep is written down too',
      accept: 'When you are the reviewer (a fallback helper)',
      audit: 'Nothing reads an audit',
    },
    'gsdt-ux': {
      style: 'One sample screen, three times.',
      design: 'Try the hardest job first.',
      validate: 'Never let the designer sign their own review.',
      review: 'E1 is not yours to answer.',
      audit: 'Write a walk file',
    },
    'gsdt-quality': {
      plan: 'Choose the level for each behavior.',
      build: 'Prove a shared prerequisite first.',
      flaky: 'Reproduce before changing anything',
      run: 'Sort every failure before acting',
    },
  };
  const LIMITS: Record<string, { skill: number; part: number }> = { 'gsdt-domain': { skill: 10 * KIB, part: 15 * KIB }, 'gsdt-ux': { skill: 7 * KIB, part: 13 * KIB }, 'gsdt-quality': { skill: 5 * KIB, part: 9 * KIB } };
  const FIRST: Record<string, [string, string]> = { 'gsdt-domain': ['study', 'Say where every fact comes from'], 'gsdt-ux': ['style', 'A screen exists for a job'], 'gsdt-quality': ['plan', 'A failure that comes and goes is a finding'] };
  for (const [name, parts] of Object.entries(PARTS)) {
    const SK = read(path.join(PKG, `skills/${name}/SKILL.md`));
    it(`${name}: SKILL.md is small and its table names every part`, () => {
      ok(`${name} SKILL.md is ${Buffer.byteLength(SK)} bytes`, Buffer.byteLength(SK) < (LIMITS[name]?.skill ?? 0));
      ok(`${name}: the description is short (${/^description: (.*)$/m.exec(SK)?.[1]?.length} chars)`, (/^description: (.*)$/m.exec(SK)?.[1]?.length ?? 9999) <= 650);
      for (const p of Object.keys(parts)) has(`${name}: the table names part ${p}`, SK, `\`gsdt-rules skill ${name} --part ${p}\``);
      has(`${name}: a direct call picks the part`, SK, 'pick the part');
    });
    it(`${name}: every part prints with exit 0, its own sentence and under the limit`, () => {
      for (const [p, marker] of Object.entries(parts)) {
        const r = gsdt('gsdt-rules', ['skill', name, '--part', p]);
        is(`${name} --part ${p}: exit`, r.status, 0);
        has(`${name} --part ${p}: its sentence`, r.stdout, marker);
        hasnt(`${name} --part ${p}: no frontmatter`, r.stdout, /^description:/m);
        ok(`${name} --part ${p} is ${Buffer.byteLength(r.stdout)} bytes`, Buffer.byteLength(r.stdout) < (LIMITS[name]?.part ?? 0));
        for (const [q, other] of Object.entries(parts)) if (q !== p && !['review', 'accept', 'audit'].includes(q)) hasnt(`${name} --part ${p}: not part ${q}`, r.stdout, other);
      }
    });
    it(`${name}: a selected part omits navigation and keeps the shared rules`, () => {
      const [part, shared] = FIRST[name] as [string, string];
      const result = gsdt('gsdt-rules', ['skill', name, '--part', part]);
      is('part lookup succeeds', result.status, 0);
      hasnt('no table for choosing other parts', result.stdout, '| part | what | flow step | run |');
      has('common quality rules', result.stdout, shared);
    });
    it(`${name}: an unknown part exits 64 and lists the parts`, () => {
      const r = gsdt('gsdt-rules', ['skill', name, '--part', 'nope']);
      is('exit', r.status, 64);
      has('lists them', r.stderr, new RegExp(`no part named nope; the parts are ${Object.keys(parts).join(', ')}`));
    });
  }
  it('the shared parts go with the parts they apply to', () => {
    const part = (n: string, p: string): string => gsdt('gsdt-rules', ['skill', n, '--part', p]).stdout;
    for (const p of ['study', 'draft', 'review', 'sheet', 'accept', 'audit']) has(`domain ${p}: the product behavior check`, part('gsdt-domain', p), 'Before asking the owner about product behavior');
    hasnt('domain keep: no product behavior check', part('gsdt-domain', 'keep'), 'Before asking the owner about product behavior');
    for (const p of ['seed', 'study', 'keep']) has(`domain ${p}: the fact line`, part('gsdt-domain', p), 'A fact is one line');
    for (const p of ['review', 'audit']) has(`ux ${p}: the ease rules`, part('gsdt-ux', p), '| E1 | A first-time user finds each next action without help');
    for (const p of ['design', 'review', 'audit']) has(`ux ${p}: pick the pattern`, part('gsdt-ux', p), 'Most "popup or page?" questions have a known answer.');
    hasnt('ux style: not the pattern table', part('gsdt-ux', 'style'), 'Most "popup or page?" questions');
  });
  it('a late fix keeps what was agreed: every step that fixes a built screen or its code prints the rule', () => {
    const step = (s: string): string => gsdt('gsdt-rules', ['step', s]).stdout.replace(/\s+/g, ' ');
    const HEAD = '## A late fix keeps what was agreed';
    for (const s of ['ui-check', 'ui-look', 'ux-audit', 'acceptance', 'verify-work', 'code-review', 'ui-review', 'secure']) {
      const t = step(s);
      has(`${s}: the rule`, t, HEAD);
      has(`${s}: read the agreement first`, t, 'Before the fix, read what `<P>-UI-SPEC.md`, `<P>-SPEC.md` and `<P>-CONTEXT.md` say about what you touch');
      has(`${s}: the tests stay as they are`, t, 'run those tests unchanged');
      has(`${s}: a changed test is a warning`, t, 'Never add a wait, loosen an expectation or drop a case to make a fix pass');
      has(`${s}: what a test proves stays`, t, 'never in what it proves');
      has(`${s}: a wrong test may be corrected`, t, 'A test that was already wrong before the fix is corrected on its own');
      has(`${s}: severity is no excuse`, t, 'A low severity does not excuse it');
    }
    for (const s of ['plan', 'execute', 'film']) hasnt(`${s}: not the rule`, step(s), HEAD);
  });
  it('the look and the live audit on one build: one shared part for audit (docs/plan-phase-speed.md §4)', () => {
    const flat = (s: string): string => s.replace(/\s+/g, ' ');
    const part = (n: string, p: string): string => flat(gsdt('gsdt-rules', ['skill', n, '--part', p]).stdout);
    const HEAD = '## The look and the live audit on one build';
    const shared = skillParts(read(path.join(PKG, 'skills/gsdt-ux/parts.md'))).filter((x) => x.text.startsWith(`${HEAD}\n`));
    is('one shared part', shared.length, 1);
    is('it applies to audit only', (shared[0]?.applies ?? []).join(','), 'audit');
    const t = flat(shared[0]?.text ?? '');
    for (const rule of [
      'ready for repair planning, still failing the gate',
      'freeze build and capture',
      'its own browser session and test data',
      'two separate reports',
      'commit changes one at a time',
      "neither reviewer sees the other's findings",
      'Two records stay two',
      'cross-references look lines and audit ids',
      'every verdict, severity, state, evidence and owner decision stays as written',
      'both judged on original inputs (stale rules)',
    ]) has(`the shared part: ${rule}`, t, rule);
    // when an audit must be a full one: the same words in the part, the ux-audit step and the docs
    const FULL = "The early audit (the look's build, pre-repair) is extra; it never replaces the audit after the repairs. After the combined repairs: the prescribed check, the look completed, every fixed finding retested, and a fresh reviewer's full independent audit of that build, where the audit sits today. Repairs after it keep the audit's rule: retest every fixed finding and what the fix touched on the new build, keep prior findings, record results before changing fingerprints; no further full audit is required (the reviewer may widen). A complete audit stands only while all its inputs are current.";
    for (const s of ['is extra; it never replaces the audit after the repairs', "a fresh reviewer's full independent audit of that build, where the audit sits today", "what the fix touched on the new build", 'no further full audit is required (the reviewer may widen)', 'A complete audit stands only while all its inputs are current.']) has(`the full-audit rule: ${s}`, FULL, s);
    has('the shared part: the full-audit rule', t, FULL);
    has('ux-audit step: the full-audit rule', flat(gsdt('gsdt-rules', ['step', 'ux-audit']).stdout), FULL);
    has('docs/design-review.md: the full-audit rule', flat(read(path.join(PKG, 'docs/design-review.md'))), FULL);
    for (const [n, p] of [['gsdt-ux', 'audit'], ['gsdt-design', 'audit']] as const) has(`${n} ${p}: the shared part`, part(n, p), HEAD);
    for (const p of ['style', 'design', 'validate', 'review']) hasnt(`ux ${p}: not the shared part`, part('gsdt-ux', p), HEAD);
    const pointer = 'With a required live audit not yet current, first record the bad line, finish both reports, then repair (`gsdt-rules skill gsdt-design --part audit`, "The look and the live audit on one build").';
    for (const n of ['gsdt-ux', 'gsdt-design']) has(`${n} review: the pointer line`, part(n, 'review'), pointer);
    const look = flat(gsdt('gsdt-rules', ['step', 'ui-look']).stdout);
    has('ui-look: record, finish both reports, then repair', look, 'record the bad line, finish both reports, then repair');
    has('ui-look: without an audit, today’s instruction', look, 'fix the page, run `gsdt-ui check <N>` again, then `gsdt-ui look <N>`');
  });

  it('a skill with no parts.md exits 64; skill <name> and --version are unchanged', () => {
    const r = gsdt('gsdt-rules', ['skill', 'gsdt-stack', '--part', 'x']);
    is('exit', r.status, 64);
    has('says it has no parts', r.stderr, 'gsdt-stack has no parts');
    is('skill <name>: the path', gsdt('gsdt-rules', ['skill', 'gsdt-domain']).stdout, `${path.join(PKG, 'skills/gsdt-domain/SKILL.md')}\n`);
    has('skill <name> --version: a sha256', gsdt('gsdt-rules', ['skill', 'gsdt-ux', '--version']).stdout, /^[0-9a-f]{64}\n$/);
    has('--help names --part', gsdt('gsdt-rules', ['--help']).stdout, 'gsdt-rules skill <name> --part <part>');
  });
  it('each flow step that names one of these skills has its part', () => {
    const FN = read(path.join(PKG, 'src/commands/flow-next.ts'));
    const calls = [...FN.matchAll(/(dLoad|uxLoad)\('([a-z-]+)'\)/g)].map((m) => [m[1] === 'dLoad' ? 'gsdt-domain' : 'gsdt-ux', m[2] as string] as const);
    ok('the loads were found', calls.length >= 9);
    for (const [n, p] of calls) is(`${n} --part ${p}: exit`, gsdt('gsdt-rules', ['skill', n, '--part', p]).status, 0);
    hasnt('flow-next: no whole-file load of these skills', FN, /skillLoadText\('gsdt-(domain|ux)'\)/);
  });
});

describe('gsdt-rules builder: a builder gets the long text about checkpoints only when its plan has one', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gsdt-builder-')), refs = path.join(root, 'claude/gsd-core/references'), file = path.join(refs, 'checkpoints.md');
  const FULL = '<overview>\nPlans execute autonomously.\n</overview>\n';
  mkdirSync(refs, { recursive: true });
  writeFileSync(file, FULL);
  after(() => rmSync(root, { recursive: true, force: true }));
  const plan = (top: string, task = '<task type="auto" tdd="true">'): string => `---\nphase: 5\nplan: "02"\n${top}\n---\n\n<tasks>\n${task}\n  <name>Task 1</name>\n</task>\n</tasks>\n`;
  const ask = (text: string | null, name = '05-02-PLAN.md') => {
    const f = path.join(root, name);
    rmSync(f, { force: true });
    if (text !== null) writeFileSync(f, text);
    return spawnSync(process.execPath, [path.join(PKG, 'src/launch.mjs'), 'rules', 'builder', f], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(root, 'claude'), GSD_SESSION_PROVIDER: 'claude' } });
  };
  it('no checkpoint and no tracer in an autonomous plan: one line says why it is not there, and where it is', () => {
    const r = ask(plan('autonomous: true'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^## checkpoints\.md\n\nLeft out on purpose, nothing is missing: 05-02-PLAN\.md is autonomous and has no checkpoint and no tracer task\./);
    assert.ok(r.stdout.includes(file), 'the path, for a login or a decision that comes up after all');
    assert.ok(!r.stdout.includes('Plans execute autonomously'));
    assert.ok(ask(plan('autonomous: true     # no person needed').replace(/\n/g, '\r\n')).stdout.includes('Left out'), 'a note behind the word, and Windows line ends');
  });
  it('in every other case the path of the text, to be read in full before the start', () => {
    for (const [what, text] of [
      ['a person is needed', plan('autonomous: false')], ['it does not say', plan('wave: 1')], ['a checkpoint', plan('autonomous: true', '<task type="checkpoint:human-verify" gate="blocking">')],
      ['a tracer', plan('autonomous: true', '<task type="tracer" tdd="true">')], ['other quotes', plan('autonomous: true', "<task tdd='true' type='tracer'>")], ['a gate', plan('autonomous: true', '<task type="auto" gate="blocking-human">')],
      ['no task to be seen', plan('autonomous: true', 'soon')], ['no top', 'autonomous: true\n<task type="auto">\n</task>\n'], ['empty', ''], ['no such file', null],
    ] as const) {
      const r = ask(text);
      assert.equal(r.status, 0, what + r.stderr);
      assert.equal(r.stdout, `## checkpoints.md\n\nRead ${file} in full before you start. If you cannot, stop and report it.\n`, what);
    }
  });
  it('the text is empty or cannot be read: the same as when it is not there', { skip: WIN || process.getuid?.() === 0 }, () => {
    for (const spoil of [() => writeFileSync(file, ''), () => { writeFileSync(file, FULL); chmodSync(file, 0o000); }]) {
      spoil();
      const r = [ask(plan('autonomous: false')), ask(plan('autonomous: true'))];
      chmodSync(file, 0o644);
      writeFileSync(file, FULL);
      for (const x of r) assert.deepEqual([x.status, x.stdout, /checkpoints\.md.*cannot be read/.test(x.stderr)], [1, '', true], x.stderr);
    }
  });
  it('a plan that is locked gets the path, and the path is absolute whatever the setting says', { skip: WIN || process.getuid?.() === 0 }, () => {
    const f = path.join(root, 'locked-PLAN.md');
    writeFileSync(f, plan('autonomous: true'));
    chmodSync(f, 0o000);
    const r = spawnSync(process.execPath, [path.join(PKG, 'src/launch.mjs'), 'rules', 'builder', f], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: 'claude', GSD_SESSION_PROVIDER: 'claude' } });
    chmodSync(f, 0o644);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^## checkpoints\.md\n\nRead \/.*\/claude\/gsd-core\/references\/checkpoints\.md in full before you start\./);
  });
  it('gsd-core has no such text: it says so, and prints nothing to embed', () => {
    renameSync(file, `${file}.x`);
    const r = ask(plan('autonomous: true'));
    renameSync(`${file}.x`, file);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /checkpoints\.md/);
    assert.equal(spawnSync(process.execPath, [path.join(PKG, 'src/launch.mjs'), 'rules', 'builder'], { encoding: 'utf8' }).status, 64);
  });
  it('the execute step tells the session to use it', () => {
    assert.match(spawnSync(process.execPath, [path.join(PKG, 'src/launch.mjs'), 'rules', 'step', 'execute'], { encoding: 'utf8' }).stdout, /`gsdt-rules builder <plan file>`/);
  });
});
