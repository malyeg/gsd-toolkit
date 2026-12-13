// gsdt-list: the TypeScript command behind bin/gsdt-list. Each run's stdout, stderr and exit
// code are checked against the saved goldens in tests/golden/p5-list/ (the command is read-only,
// so every case runs on its fixture repo as it is). Regenerate with UPDATE_GOLDEN=1 (from the
// current code); review the golden diff by hand.
// Run: node --test tests/ts/p5-list.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { golden, goldenSkip, test } from './golden.ts';
import { PKG, repo, sh, tmp, write, LOCALE_ENV, subst } from './helpers.ts';
import { renderList } from '../../src/commands/list.ts';
import { pendingTodos } from '../../src/common.ts';

const NEW_BIN = path.join(PKG, 'bin', 'gsdt-list');

const root = tmp();

const home = path.join(root, 'home');
mkdirSync(home, { recursive: true });
const baseEnv = (extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv => {
  const e: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: path.join(home, '.config'),
    CLAUDE_CONFIG_DIR: path.join(home, '.claude'),
    CODEX_HOME: path.join(home, '.codex'),
    GSD_NO_UPDATE_CHECK: '1',
    TERM: 'xterm-256color', // tput cols answers by TERM; the goldens were made with this one
    ...LOCALE_ENV,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  delete e.COLUMNS;
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete e[k];
    else e[k] = v;
  }
  return e;
};

type R = { out: string; err: string; rc: number };
const go = (bin: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): R => {
  const r = spawnSync(bin, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { out: r.stdout, err: r.stderr, rc: r.status ?? -1 };
};
const text = (label: string, r: R): string => `${label}\nrc=${r.rc}\n--- stdout\n${r.out}--- stderr\n${r.err}`;
const both = (label: string, args: string[], cwd: string, extraEnv: Record<string, string | undefined> = {}, opts: { sortErr?: boolean; rc?: number; out?: RegExp; err?: RegExp; noGolden?: boolean } = {}): R => {
  const env = baseEnv(extraEnv);
  const n = go(NEW_BIN, args, cwd, env);
  // (the installed gsd-core's version is the machine's own)
  n.err = subst(n.err, PKG, '<PKG>').replace(/(GSD [0-9.]+ is out \(you have )[0-9.]+/g, '$1<V>');
  const norm = (s: string): string => (opts.sortErr ? s.split('\n').sort().join('\n') : s);
  if (opts.noGolden) goldenSkip();
  else golden(text(label, { ...n, err: norm(n.err) }));
  if (opts.rc !== undefined) assert.equal(n.rc, opts.rc, `${label}: expected rc`);
  if (opts.out) assert.match(n.out, opts.out, label);
  if (opts.err) assert.match(n.err, opts.err, label);
  return n;
};
const git = (cwd: string, ...a: string[]): string => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
const commit = (r: string): void => {
  git(r, 'add', '-A');
  git(r, 'commit', '-qm', 'x', '--allow-empty');
};

// the fixture of tests/test-list.sh, plus odd cases
function mainFixture(): { R: string; WT7: string } {
  const R = path.join(tmp(), 'repo');
  const P = `${R}/.planning/phases`;
  repo(R);
  write(`${R}/.planning/ROADMAP.md`, [
    '# Roadmap',
    '### Phase 1: nothing yet',
    '### Phase 2: spec only',
    '### Phase 3: discussed',
    '### Phase 4: has screens',
    '### Phase 5: half executed',
    '### Phase 6: finished work',
    '### Phase 7: in flight in its worktree with a very long description that must wrap across several lines',
    '### Phase 10: two digit',
    '### Phase 10.1: decimal hotfix',
    '',
  ].join('\n'));
  for (const d of ['02-s', '03-d', '04-u', '05-h', '06-f', '10-t', '10.1-h']) mkdirSync(`${P}/${d}`, { recursive: true });
  for (const f of ['02-s/02-SPEC.md', '03-d/03-CONTEXT.md', '04-u/04-UI-SPEC.md', '05-h/05-01-PLAN.md', '05-h/05-02-PLAN.md', '05-h/05-01-SUMMARY.md', '06-f/06-01-PLAN.md', '06-f/06-01-SUMMARY.md', '10-t/10-CONTEXT.md', '10.1-h/10.1-01-PLAN.md']) write(`${P}/${f}`, '');
  commit(R);
  const WT7 = path.join(tmp(), 'wt7');
  git(R, 'worktree', 'add', '-qb', 'phase-7-wt', WT7);
  write(`${WT7}/.planning/phases/07-w/07-01-PLAN.md`, '');
  git(R, 'branch', 'phase-6-f-pr');
  return { R, WT7 };
}

test('the test-list.sh fixture: widths, compact and wrapped, every COLUMNS', () => {
  const { R } = mainFixture();
  for (const cols of ['20', '40', '50', '70', '71', '80', '100', '120', '200', '1000', '0', '', ' 90', '-5', '60.9', '1e2']) {
    for (const flags of [[], ['--compact'], ['-c'], ['--full'], ['-c', '--full']]) {
      both(`COLUMNS=${cols} ${flags.join(' ')}`, ['--repo', R, ...flags], R, { COLUMNS: cols });
    }
  }
  // A COLUMNS that is not a number: the table is still drawn, with nothing on stderr
  for (const cols of ['abc', '70abc']) {
    const env = baseEnv({ COLUMNS: cols });
    const n = go(NEW_BIN, ['--repo', R], R, env);
    golden(text(`COLUMNS=${cols}`, n));
    assert.equal(n.err, '');
  }
  both('no COLUMNS (tput)', ['--repo', R], R, {}, { out: /┌/ });
  // (no TERM, no tput: POSIX falls back to 120; Windows has no tput and answers 80 whatever TERM is)
  if (process.platform === 'win32') goldenSkip();
  else both('no COLUMNS, TERM unset', ['--repo', R, '-c'], R, { TERM: undefined });
  both('TERM=dumb', ['--repo', R], R, { TERM: 'dumb' });
});

test('how the repo is found', () => {
  const { R, WT7 } = mainFixture();
  const plain = tmp();
  both('from the main checkout', [], R, { COLUMNS: '90' }, { rc: 0 });
  both('from a subfolder', [], (() => { mkdirSync(`${R}/.planning/phases/02-s/sub`, { recursive: true }); return `${R}/.planning/phases/02-s/sub`; })(), { COLUMNS: '90' }, { rc: 0 });
  both('from inside the phase worktree', [], WT7, { COLUMNS: '90' }, { rc: 0 });
  both('--repo given a worktree path', ['--repo', WT7], plain, { COLUMNS: '90' });
  both('--repo given a subfolder', ['--repo', `${R}/.planning`], plain, { COLUMNS: '90' }, { rc: 0 });
  both('--repo relative', ['--repo', path.basename(R)], path.dirname(R), { COLUMNS: '90' }, { rc: 0 });
  both('--repo empty value = derive from cwd', ['--repo', ''], R, { COLUMNS: '90' }, { rc: 0 });
  both('--repo twice, last wins', ['--repo', plain, '--repo', R], plain, { COLUMNS: '90' }, { rc: 0 });
  both('outside any repo', [], plain, {}, { rc: 1, err: /not inside a git repo/ });
  both('--repo not a git checkout', ['--repo', plain], plain, {}, { rc: 1, err: /--repo is not a git checkout/ });
  both('--repo missing folder', ['--repo', path.join(plain, 'nope')], plain, {}, { rc: 1 });
  const bare = repo(path.join(tmp(), 'noplan'));
  both('a repo without ROADMAP.md', ['--repo', bare], bare, {}, { rc: 1, err: /ROADMAP\.md not found/ });
  both('a repo path with a space', ['--repo', bare], bare, {});
  const sp = path.join(tmp(), 'my repo');
  repo(sp);
  write(`${sp}/.planning/ROADMAP.md`, '### Phase 1: spaced\n');
  both('repo path with a space', [], sp, { COLUMNS: '80' }, { rc: 0 });
});

test('arguments: help, order, errors', () => {
  const { R } = mainFixture();
  const plain = tmp();
  for (const args of [['-h'], ['--help'], ['--help', '--bogus'], ['--bogus', '--help'], ['--compact', '-h'], ['--repo', R, '-h'], ['--repo'], ['--repo', R, '--repo'], ['-x'], ['extra'], ['--repo', R, 'extra'], [''], ['--compact', '--bogus'], ['-c', '-c'], ['--Compact']]) {
    both(`args ${JSON.stringify(args)}`, args, plain, { COLUMNS: '80' });
  }
  both('--help text', ['--help'], plain, {}, { rc: 0, out: /^gsdt-list — list GSD phases/ });
  both('--repo needs a value', ['--repo'], plain, {}, { rc: 1, err: /✖ --repo needs a value/ });
  both('unknown argument', ['--bogus'], plain, {}, { rc: 1, err: /unknown argument: --bogus \(see gsdt-list --help\)/ });
});

test('roadmaps and phase folders in odd shapes', () => {
  const mk = (roadmap: string, files: string[] = [], dirs: string[] = []): string => {
    const R = path.join(tmp(), 'r');
    repo(R);
    write(`${R}/.planning/ROADMAP.md`, roadmap);
    for (const d of dirs) mkdirSync(`${R}/.planning/phases/${d}`, { recursive: true });
    for (const f of files) write(`${R}/.planning/phases/${f}`, '');
    commit(R);
    return R;
  };
  const cases: Array<[string, string, string[], string[]?]> = [
    ['no phases', '# Roadmap\n\nnothing\n', []],
    ['empty roadmap', '', []],
    ['zero-padded numbers', '### Phase 08: padded\n### Phase 8.1: dot\n### Phase 02.1: two dot one\n### Phase 2: two\n### Phase 02: padded two\n', ['08-x/08-01-PLAN.md', '08.1-y/08.1-CONTEXT.md', '02.1-z/02.1-SPEC.md', '02-w/02-UI-SPEC.md']],
    ['stage ladder', '### Phase 1: a\n### Phase 2: b\n### Phase 3: c\n### Phase 4: d\n### Phase 5: e\n### Phase 6: f\n### Phase 7: g\n### Phase 8: h\n### Phase 9: i\n', ['01-a/01-SPEC.md', '01-a/01-RESEARCH.md', '02-b/02-PATTERNS.md', '03-c/03-PLAN-OUTLINE.md', '04-d/04-UI-SPEC.md', '04-d/04-SPEC.md', '05-e/05-DISCUSSION-LOG.md', '06-f/06-TICKET.md', '07-g/07-STORY.md', '08-h/08-DISCUSS-CHECKPOINT.json', '09-i/09-context.md', '09-i/09-01-plan.md', '09-i/09-01-summary.md', '09-i/09-02-Plan.md']],
    ['CRLF roadmap', '### Phase 1: crlf title\r\n### Phase 2: another\r\n', ['01-a/01-01-PLAN.md']],
    ['odd heading shapes', '### Phase 1:no space\n### Phase 2:   many spaces   \n### Phase 3:\n### Phase 4:  \n### Phase 5: tab\there\n###  Phase 6: two spaces\n## Phase 7: h2\n### Phase 8 : space before colon\n### Phase 9: ok\n    ### Phase 10: indented\n### Phase 11: trailing \t \n### Phase x: not a number\n### Phase 12.: dot\n### Phase 13.5.1: two dots\n', []],
    ['unicode titles', '### Phase 1: Zürich — café ☕ 日本語のとても長い説明文がここにあります and more words to wrap around the screen\n### Phase 2: 🚀 emoji launch pad with a rather long description for wrapping purposes ok\n### Phase 3: é\n', ['01-z/01-SPEC.md']],
    ['a very long word', '### Phase 1: ' + 'x'.repeat(200) + '\n### Phase 2: short ' + 'y'.repeat(90) + ' tail\n', []],
    ['many phases', Array.from({ length: 120 }, (_, i) => `### Phase ${i + 1}: phase number ${i + 1}`).join('\n') + '\n', ['100-x/100-01-PLAN.md', '99-x/99-01-PLAN.md']],
    ['duplicate phase numbers', '### Phase 1: first\n### Phase 1: second\n', ['01-a/01-01-PLAN.md']],
    ['phase dir collisions and junk', '### Phase 3: three\n### Phase 4: four\n', ['03-a/03-SPEC.md', '.hidden/x', 'README.md', '04-b/04-PLAN.md', '04-b/nested/05-PLAN.md']],
    ['dir without a dash', '### Phase 3: three\n', ['3/3-SPEC.md']],
    ['no trailing newline', '### Phase 1: end', []],
    ['phase heading only (no list)', '# Roadmap\n- [ ] **Phase 1: a**\n', []],
  ];
  for (const [label, roadmap, files, dirs] of cases) {
    const R = mk(roadmap, files, dirs ?? []);
    for (const cols of ['50', '80', '140']) for (const flags of [[], ['--compact']]) both(`${label} COLUMNS=${cols} ${flags.join('')}`, ['--repo', R, ...flags], R, { COLUMNS: cols });
  }
});

test('branches: -pr slugs, padding, batches, detached, non-ASCII', () => {
  const R = path.join(tmp(), 'repo');
  repo(R);
  write(`${R}/.planning/ROADMAP.md`, '### Phase 1: one\n### Phase 08: eight\n### Phase 2: two\n### Phase 02.1: two one\n### Phase 3: three with a slug that is a pr\n### Phase 4: four a quite long branch slug here\n### Phase 5: five\n### Phase 9: nine\n');
  write(`${R}/.planning/phases/08-e/08-01-PLAN.md`, '');
  write(`${R}/.planning/phases/03-t/03-01-PLAN.md`, '');
  commit(R);
  const wts = tmp();
  for (const b of ['phase-1-one', 'phase-8-eight-pr', 'phase-8-eight', 'phase-08-padded', 'phase-2-two-pr', 'phase-02.1-x', 'phase-3-do-the-pr', 'phase-3-do-the-pr-pr', 'phase-4-a-very-long-branch-slug-that-goes-on-and-on-and-on-forever-and-ever', 'phase-10-other', 'phase-5']) git(R, 'branch', b);
  git(R, 'worktree', 'add', '-q', `${wts}/w1`, 'phase-1-one');
  git(R, 'worktree', 'add', '-q', `${wts}/w8`, 'phase-8-eight');
  write(`${wts}/w8/.planning/phases/08-e/08-01-SUMMARY.md`, '');
  git(R, 'worktree', 'add', '-q', `${wts}/w3`, 'phase-3-do-the-pr');
  git(R, 'worktree', 'add', '-q', `${wts}/w4`, 'phase-4-a-very-long-branch-slug-that-goes-on-and-on-and-on-forever-and-ever');
  git(R, 'worktree', 'add', '-q', '--detach', `${wts}/det`);
  for (const cols of ['50', '70', '90', '160']) for (const flags of [[], ['--compact']]) both(`branches COLUMNS=${cols} ${flags.join('')}`, ['--repo', R, ...flags], R, { COLUMNS: cols }, { out: cols === '160' ? /phase-1-one ●/ : /┌/ });
  // batches
  for (const b of ['batch-20261101-fix-things', 'batch-20261102-other-with-a-long-slug']) git(R, 'branch', b);
  git(R, 'worktree', 'add', '-q', `${wts}/b1`, 'batch-20261102-other-with-a-long-slug');
  both('batches listed', ['--repo', R], R, { COLUMNS: '90' }, { out: /batches \(gsdt-batch; land with gsdt-finish <branch>\):\n    {3}batch-20261101-fix-things\n    ● batch-20261102/ });
  both('batches, compact', ['--repo', R, '-c'], R, { COLUMNS: '60' });
  both('from a batch worktree', [], `${wts}/b1`, { COLUMNS: '90' });
  // a branch whose name is not ASCII (Perl saw it as bytes)
  git(R, 'branch', 'phase-9-é-ü');
  git(R, 'worktree', 'add', '-q', `${wts}/w9`, 'phase-9-é-ü');
  both('non-ASCII branch', ['--repo', R], R, { COLUMNS: '90' });
  both('non-ASCII branch compact', ['--repo', R, '-c'], R, { COLUMNS: '50' });
  git(R, 'branch', 'batch-é-1');
  both('non-ASCII batch', ['--repo', R], R, { COLUMNS: '90' });
  // a branch name with a slash
  git(R, 'branch', 'phase-5/sub-x');
  both('slash in a branch', ['--repo', R], R, { COLUMNS: '90' });
  // a missing worktree folder (pruned later): the branch is still attached in git's eyes
  const gone = path.join(wts, 'gone');
  git(R, 'worktree', 'add', '-q', '-b', 'phase-11-gone', gone);
  sh(wts, 'rm', ['-rf', gone]);
  write(`${R}/.planning/ROADMAP.md`, `### Phase 11: gone\n`);
  both('worktree folder deleted', ['--repo', R], R, { COLUMNS: '90' });
});

test('notices on stderr: stale hooks and a newer release', () => {
  const { R } = mainFixture();
  const d = tmp();
  const stale = (n: string): string => JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ command: `node /gone/${n}/gsd-x.js` }, { command: `node /gone/${n}/gsd-y.js` }] }] } });
  write(`${d}/claude.json`, stale('c'));
  write(`${d}/codex.json`, stale('x'));
  const quiet = both('no notice without a terminal', ['--repo', R], R, { COLUMNS: '90', GSD_CLAUDE_SETTINGS: `${d}/claude.json` });
  assert.equal(quiet.err, '');
  const one = both('stale hooks, one file', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always', GSD_CLAUDE_SETTINGS: `${d}/claude.json` });
  assert.equal(one.err, `⚠ 2 GSD hook(s) in ${d}/claude.json run a file that is gone, so they fail silently — run gsdt-doctor\n`);
  both('stale hooks, two files', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always', GSD_CLAUDE_SETTINGS: `${d}/claude.json`, GSD_CODEX_HOOKS: `${d}/codex.json` }, { sortErr: true, err: /codex\.json/ });
  both('stale hooks, repo hooks are not listed', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always' });
  write(`${R}/.claude/settings.json`, stale('repo'));
  both('repo settings file is ignored by the notice', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always' });
  both('error paths print the notice first', ['--bogus'], R, { GSD_UPDATE_NOTICE: 'always', GSD_CLAUDE_SETTINGS: `${d}/claude.json` });
  both('help prints no notice', ['--help'], R, { GSD_UPDATE_NOTICE: 'always', GSD_CLAUDE_SETTINGS: `${d}/claude.json` });
  both('a bad repo prints the notice, then dies', ['--repo', d], R, { GSD_UPDATE_NOTICE: 'always', GSD_CLAUDE_SETTINGS: `${d}/claude.json` }, { rc: 1 });
  // a newer release known from the cache (fresh files: nothing is fetched)
  const cache = path.join(d, 'xdg', 'gsd-toolkit');
  write(`${cache}/latest-version`, '99.0.0\n');
  write(`${cache}/latest-gsd-core-version`, '99.0.0\n');
  const installed = path.join(d, 'gsd-core', 'bin', 'gsd_run');
  write(installed, '#!/bin/sh\n');
  write(path.join(d, 'gsd-core', 'VERSION'), '1.18.0\n');
  const rel = both('a newer release', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always', GSD_NO_UPDATE_CHECK: undefined, GSD_CLI: installed, XDG_CACHE_HOME: `${d}/xdg`, GSD_CLAUDE_SETTINGS: `${d}/claude.json` }, { err: /gsd-toolkit 99\.0\.0 is out/, noGolden: process.platform === 'win32' }); // (the golden carries the machine's own gsd-core notice, which a Windows runner's HOME layout does not give)
  assert.match(rel.err, /⚠ 2 GSD hook/);
  both('release check off', ['--repo', R], R, { COLUMNS: '90', GSD_UPDATE_NOTICE: 'always', GSD_NO_UPDATE_CHECK: '1', XDG_CACHE_HOME: `${d}/xdg` });
});

test('renderList: odd widths in-process (no repo needed)', () => {
  const mkP = (n: number): string => Array.from({ length: n }, (_, i) => `### Phase ${i + 1}: title ${'w'.repeat(i * 7)}`).join('\n');
  for (const termcols of [0, 5, 30, 60, 100]) {
    for (const full of [true, false]) {
      const o = renderList({ roadmap: '/r', text: mkP(6), wt: new Map([['phase-1-a', '/x']]), branches: ['phase-1-a', 'phase-2-b-' + 'z'.repeat(60)], batches: [], phasesRoot: '/nonexistent', termcols, full });
      assert.match(o, /^┌/);
      assert.ok(o.endsWith('● worktree attached\n'));
    }
  }
});

test('a phase ticked [x] in the checklist with no plan files is done', () => {
  const text = [
    '- [x] **Phase 0: Baseline** - built before GSD',
    '- [X] **Phase 01: Gating** - done by hand',
    '- [ ] **Phase 2: Tests** - not done',
    '- [x] **Phase 10: Ten**',
    '### Phase 0: Baseline',
    '### Phase 1: Gating',
    '### Phase 2: Tests',
    '### Phase 3: Not in the checklist',
    '### Phase 1.1: Hotfix',
  ].join('\n');
  const o = renderList({ roadmap: '/r', text, wt: new Map(), branches: [], batches: [], phasesRoot: '/nonexistent', termcols: 100, full: false });
  const stage = (n: string): string | undefined => o.split('\n').find((l) => new RegExp(`^│ +${n.replace('.', '\\.')} │`).test(l))?.split('│')[4]?.trim();
  assert.equal(stage('0'), 'done');
  assert.equal(stage('1'), 'done', 'zero-padded checklist number matches');
  assert.equal(stage('2'), '—');
  assert.equal(stage('3'), '—');
  assert.equal(stage('1.1'), '—', 'Phase 1 ticked does not tick 1.1');
});

test('todos waiting in .planning/todos/pending: counted and shown under the table', () => {
  const R = tmp();
  const pend = path.join(R, '.planning', 'todos', 'pending');
  mkdirSync(pend, { recursive: true });
  assert.deepEqual(pendingTodos(R), { files: 0, boxes: 0 });
  assert.deepEqual(pendingTodos(path.join(R, 'none')), { files: 0, boxes: 0 }, 'no folder: nothing');
  writeFileSync(path.join(pend, 'a.md'), '# A\n- [ ] one\n- [x] done\n  - [ ] nested\n* [ ] star\n');
  writeFileSync(path.join(pend, 'b.md'), 'no checkboxes, still a todo\n');
  writeFileSync(path.join(pend, 'notes.txt'), '- [ ] not a todo file\n');
  mkdirSync(path.join(pend, 'dir.md'));
  const t = pendingTodos(R);
  assert.deepEqual(t, { files: 2, boxes: 3 });
  const base = { roadmap: '/r', text: '### Phase 1: One', wt: new Map(), branches: [], batches: [], phasesRoot: '/nonexistent', termcols: 100, full: false };
  assert.ok(!renderList(base).includes('todos waiting'), 'no todos: no line');
  assert.ok(!renderList({ ...base, todos: { files: 0, boxes: 0 } }).includes('todos waiting'));
  assert.match(renderList({ ...base, todos: t }), /\n {2}todos waiting: 2 in \.planning\/todos\/pending \(3 open checkboxes\) — \/gsd-capture --list;\n {2}a phase-sized one → \/gsd-capture --backlog, then \/gsd-review-backlog\n$/);
  assert.match(renderList({ ...base, todos: { files: 1, boxes: 1 } }), /todos waiting: 1 in \.planning\/todos\/pending \(1 open checkbox\) —/);
  assert.match(renderList({ ...base, todos: { files: 1, boxes: 0 } }), /todos waiting: 1 in \.planning\/todos\/pending — /);
});

test('symlinked launcher still finds the package', () => {
  const { R } = mainFixture();
  const bin = path.join(tmp(), 'bin');
  mkdirSync(bin);
  symlinkSync(NEW_BIN, path.join(bin, 'gsdt-list'));
  const env = baseEnv({ COLUMNS: '90' });
  const viaLink = go(path.join(bin, 'gsdt-list'), ['--repo', R], R, env);
  const direct = go(NEW_BIN, ['--repo', R], R, env);
  assert.deepEqual(viaLink, direct);
  assert.equal(viaLink.rc, 0);
  writeFileSync(path.join(bin, 'x'), '');
});

test('archived milestones: --milestones lists them, --milestone <v> shows one', () => {
  const R = repo(path.join(tmp(), 'ms'));
  const M = `${R}/.planning/milestones`;
  write(`${R}/.planning/ROADMAP.md`, '# Roadmap\n\n### Phase 12: Now\n');
  // gsd-core copies the whole ROADMAP into the archive: v1.1 and the backlog must stay out
  write(`${M}/v1.0-ROADMAP.md`, ['# Roadmap', '- [x] **Phase 1: One**', '## Phases', '## v1.0', '### Phase 1: One', '### Phase 01.1: Hotfix', '## v1.1', '### Phase 3: Later', '## Backlog', '### Phase 999.1: Some day', ''].join('\n'));
  write(`${M}/v1.0-phases/01-one/01-01-PLAN.md`, 'x');
  write(`${M}/v1.0-phases/01-one/01-01-SUMMARY.md`, 'x');
  write(`${M}/v1.10-ROADMAP.md`, '### Phase 20: No sections\n### Phase 21: Both kept\n');
  write(`${M}/v1.9-ROADMAP.md`, '### Phase 9: Nine\n');
  write(`${R}/.planning/MILESTONES.md`, '# Milestones\n\n## v1.10 Ten (Shipped: 2026-12-01)\n\n## v1.0 First release (Shipped: 2026-11-25)\n');
  git(R, 'branch', 'phase-1-one'); // a branch left from v1.0 is not an archived phase's worktree
  const env = baseEnv({ COLUMNS: '100' });

  const l = go(NEW_BIN, ['--milestones'], R, env);
  assert.equal(l.rc, 0, l.err);
  const rows = l.out.split('\n').filter((x) => /^ {2}v/.test(x)).map((x) => x.trim().split(/\s{2,}/));
  assert.deepEqual(rows, [
    ['v1.0', 'First release', '2', '2026-11-25'],
    ['v1.9', '—', '1', '—'],
    ['v1.10', 'Ten', '2', '2026-12-01'],
  ], 'oldest first, v1.10 after v1.9; name and date from MILESTONES.md');

  for (const v of ['v1.0', '1.0']) {
    const o = go(NEW_BIN, ['--milestone', v, '--compact'], R, env);
    assert.equal(o.rc, 0, o.err);
    const ns = o.out.split('\n').map((x) => /^│ +([0-9.]+) │/.exec(x)?.[1]).filter(Boolean);
    assert.deepEqual(ns, ['1', '01.1'], `${v}: only the phases under ## v1.0`);
    assert.match(o.out, /│ +1 │ One +│ +✔ │ done +│ — +│/, 'plans read from <v>-phases/, no worktree');
    assert.match(o.out, /milestone v1\.0 \(archived\)/);
    assert.doesNotMatch(o.out, /new phase:/);
  }
  assert.match(go(NEW_BIN, ['--milestone', 'v1.0'], R, env).out, /│ +1 │ One/, 'wrapped view too');

  const bad = go(NEW_BIN, ['--milestone', 'v2'], R, env);
  assert.equal(bad.rc, 1);
  assert.match(bad.err, /no archived milestone v2 .*\(there: v1\.0, v1\.9, v1\.10\)/);
  assert.equal(go(NEW_BIN, ['--milestone'], R, env).rc, 1);
  assert.match(go(NEW_BIN, ['--milestones', '--milestone', 'v1.0'], R, env).err, /not both/);

  const none = repo(path.join(tmp(), 'ms-none'));
  write(`${none}/.planning/ROADMAP.md`, '### Phase 1: A\n');
  const n = go(NEW_BIN, ['--milestones'], none, env);
  assert.equal(n.rc, 0);
  assert.match(n.out, /^no archived milestones in .*\/\.planning\/milestones/);
  assert.match(go(NEW_BIN, ['--milestone', 'v1.0'], none, env).err, /none archived yet/);
});

test('the current milestone: last row of --milestones, --milestone <it> is the usual table', () => {
  const R = repo(path.join(tmp(), 'ms-cur'));
  const P = `${R}/.planning`;
  write(`${P}/ROADMAP.md`, ['# Roadmap', '## Milestones', '- ✅ **v1.0 First** — Phases 1–2', '- 🚧 **v1.1 Second try** — Phases 3 and up', '<details>', '- [x] Phase 1: One (1/1 plans)', '</details>', '### Phase 3: Three', '### Phase 4: Four', ''].join('\n'));
  write(`${P}/STATE.md`, '---\ngsd_state_version: "1.0"\nmilestone: "v1.1"\nmilestone_name: whatever\n---\n\nmilestone: v9 (body, not frontmatter)\n');
  write(`${P}/milestones/v1.0-ROADMAP.md`, '### Phase 1: One\n### Phase 2: Two\n');
  const env = baseEnv({ COLUMNS: '100' });
  const rows = (o: string): string[][] => o.split('\n').filter((x) => /^ {2}v/.test(x)).map((x) => x.trim().split(/\s{2,}/));

  const l = go(NEW_BIN, ['--milestones'], R, env);
  assert.equal(l.rc, 0, l.err);
  assert.deepEqual(rows(l.out), [['v1.0', '—', '2', '—'], ['v1.1', 'Second try', '2', 'current']]);
  const t = go(NEW_BIN, ['--milestone', '1.1', '--compact'], R, env);
  assert.equal(t.rc, 0, t.err);
  assert.match(t.out, /│ +3 │ Three/);
  assert.match(t.out, /new phase:/, 'the usual table, not an archived one');

  // closed and archived but STATE.md not moved on: no second v1.0 row
  write(`${P}/STATE.md`, '---\nmilestone: v1.0\n---\n');
  assert.deepEqual(rows(go(NEW_BIN, ['--milestones'], R, env).out), [['v1.0', '—', '2', '—']]);

  // nothing archived yet: the current row and a note
  const N = repo(path.join(tmp(), 'ms-cur-none'));
  write(`${N}/.planning/ROADMAP.md`, '### Phase 1: A\n');
  write(`${N}/.planning/STATE.md`, '---\nmilestone: v1.0\n---\n');
  const n = go(NEW_BIN, ['--milestones'], N, env);
  assert.deepEqual(rows(n.out), [['v1.0', '—', '1', 'current']]);
  assert.match(n.out, /\(none archived yet: \/gsd-complete-milestone archives a shipped one\)/);
});
