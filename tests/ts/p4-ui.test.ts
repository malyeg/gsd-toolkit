// P4 (src/ui.ts): every ui function on fixture repos; outputs (and rc where it means
// something) are checked against saved goldens in tests/golden/p4-ui/.
// Run: node --test tests/ts/p4-ui.test.ts
// Regenerate with UPDATE_GOLDEN=1 (from the new code only); review a regenerated golden by diff.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { golden, test } from './golden.ts';
import * as U from '../../src/ui.ts';
import { splitLook } from '../../src/look-split.ts';
import { cutSpec, isCut, joinCut, pageFiles, uiPagesProblem } from '../../src/ui-pages.ts';
import type { PageCut } from '../../src/ui-pages.ts';
import { domainHash } from '../../src/domain.ts';
import { finishGates } from '../../src/common.ts';
import { repo, sh, tmp, withEnv, write } from './helpers.ts';

type Env = Record<string, string | undefined>;

// the temp dir spelled one way (macOS: /var/folders vs /private/var/folders), so goldenNorm sees it
const fix = (t: string): string => t.split(realpathSync(tmpdir())).join(tmpdir());
const gold = (text: string): void => golden(fix(text));
/** The TS function's stdout against its golden. */
function same(label: string, ts: () => string, env: Env = {}): void {
  const to = withEnv(env, ts);
  gold(`# ${label}\n${to}`);
}
/** A predicate's answer. */
function sameRc(label: string, ts: () => boolean, env: Env = {}): void {
  const to = withEnv(env, ts);
  gold(`# ${label}\n${to}`);
}

const git = (cwd: string, ...a: string[]): string => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
const commitAll = (r: string, msg = 'c'): void => {
  git(r, 'add', '-A');
  git(r, 'commit', '-q', '-m', msg);
};

/** a project with phase 05-x; `conf` goes to .gsd.conf */
function proj(conf = ''): { r: string; pd: string } {
  const r = repo(path.join(tmp(), 'proj'), conf);
  const pd = path.join(r, '.planning/phases/05-x');
  mkdirSync(pd, { recursive: true });
  return { r, pd };
}

// the fixture files (tests/ui-fixture.sh, same text)
function fixCheck(pd: string, p: string, status = 'passed', capture = 'cap1', code = ''): void {
  write(
    `${pd}/${p}-UI-CHECK.md`,
    `---\nstatus: ${status}\ncapture: ${capture}\ntaken: 2026-01-01T00:00:00Z\ncode: ${code}\n` +
      `url: http://localhost:3005\nfailures: ${status === 'failed' ? 2 : 0}\nwaived: 0\nquestions: 1\nunchecked: 0\n---\n\n` +
      '## Failures\n\nNone.\n\n## Questions\n\n- Q1 | /cart | 375 | C2 | possible clipped text in 1 element(s): div.box "long"\n\n' +
      '## Shots\n\n- / | 375 | home-375-aaaaaa.png\n- /cart | 375 | cart-375-bbbbbb.png\n',
  );
}
function fixLook(pd: string, p: string, capture = 'cap1', verdict = 'ok', rules = 'R1 R2 R3 R4 R5 R6 R7 R8 R9 R10'): void {
  let t = `---\ncapture: ${capture}\n---\n\n# look\n\n## / at 375px\n\n`;
  for (const r of rules.split(' ')) t += `- ${r}: ${verdict} — ${r} seen in the picture\n`;
  t += '\n## /cart at 375px\n\n';
  for (const r of rules.split(' ')) t += `- ${r}: ok — ${r} seen in the picture\n`;
  t += '- Q1: n/a — the box scrolls\n';
  write(`${pd}/${p}-UI-LOOK.md`, t);
}
function fixApproval(pd: string, p: string, capture = 'cap1'): void {
  write(`${pd}/${p}-UI-APPROVAL.md`, `---\nstatus: approved\ncapture: ${capture}\nby: t\napproved: 2026-01-01T00:00:00Z\n---\n`);
}

// ── design, fields, layout, shots, screens ──────────────────────────────────

test('uiGates / design file + state', () => {
  for (const conf of ['', 'ui_gates = strict\n', 'ui_gates = off\n', 'ui_gates = warn\n', 'ui_gates = bogus\n']) {
    const { r } = proj(conf);
    same(`gates ${conf}`, () => U.uiGates(r));
    same('design_file', () => U.uiDesignFile(r));
  }
  // a worktree sees the main checkout's conf
  const { r } = proj('ui_gates = strict\n');
  write(`${r}/f`, '1');
  commitAll(r);
  const wt = path.join(tmp(), 'wt');
  git(r, 'worktree', 'add', '-q', '-b', 'phase-5-x', wt);
  same('gates from a linked worktree', () => U.uiGates(wt));
  // states
  const { r: r2 } = proj();
  same('design missing', () => U.uiDesignState(r2));
  assert.equal(U.uiDesignState(r2), 'missing');
  U.uiScaffoldDesign(r2);
  same('design stub', () => U.uiDesignState(r2));
  assert.equal(U.uiDesignState(r2), 'nostyle', 'the new stub: no style chosen yet (tests/ts/p16-style.test.ts walks every state)');
  writeFileSync(`${r2}/.planning/design/DESIGN.md`, '# Design\n\nfilled\n');
  same('design ok', () => U.uiDesignState(r2));
  assert.equal(U.uiDesignState(r2), 'ok');
  writeFileSync(`${r2}/.planning/design/DESIGN.md`, 'x\n<!-- gsd:design-stub more -->\n');
  assert.equal(U.uiDesignState(r2), 'stub');
  same('design stub inline', () => U.uiDesignState(r2));
});

test('uiField / uiFields / uiFm', () => {
  const d = tmp();
  const cases: string[] = [
    'sketch: a\npages: /\n',
    'sketch:\nsketch: second\n',
    'sketch:   \t \nsketch: later\n',
    'sketch:   value with   spaces   \r\n',
    '  sketch: indented\n',
    'sketch:x\nsketchy: no\n',
    'sketch: no final newline',
    '',
    '---\nstatus: passed\ncode: abc+def\n---\nstatus: body\n',
    'status: before\n---\nstatus: inside\n---\nstatus: after\n---\nstatus: second range\n---\n',
    '---\nstatus: unterminated\n',
    '---\nstatus:   \n---\n',
    'a: 1\na: 2\na:   \na: 3  \n',
  ];
  cases.forEach((c, i) => {
    const f = write(`${d}/f${i}.md`, c);
    for (const key of ['sketch', 'status', 'code', 'a']) {
      same(`field ${i} ${key}`, () => U.uiField(f, key));
      same(`fm ${i} ${key}`, () => U.uiFm(f, key));
      same(`fields ${i} ${key}`, () => U.uiFields(f, key).join('\n'));
    }
  });
  same('field missing file', () => U.uiField(`${d}/none`, 'a'));
  same('fm missing file', () => U.uiFm(`${d}/none`, 'a'));
  same('fields missing file', () => U.uiFields(`${d}/none`, 'a').join('\n'));
});

test('uiWinner / uiLayoutState — every state', () => {
  const { r, pd } = proj();
  const lay = `${pd}/05-LAYOUT.md`;
  const st = (label: string): string => {
    same(label, () => U.uiLayoutState(r, pd, '05'));
    return U.uiLayoutState(r, pd, '05');
  };
  assert.equal(st('missing'), 'missing');
  // the user and the jobs come before the sketch (docs/plan-ux.md)
  write(lay, 'sketch:\npages: /\n');
  assert.equal(st('nouser'), 'nouser');
  write(lay, 'user:\nsketch:\npages: /\n## Tasks\n### T1: Buy\n');
  assert.equal(st('empty user'), 'nouser');
  write(lay, 'user: a shopper\nsketch:\npages: /\n');
  assert.equal(st('notasks'), 'notasks');
  write(lay, 'user: a shopper\nsketch:\npages: /\n## Tasks\n\n<!--\n### T1: only an example\n-->\n');
  assert.equal(st('a task inside a comment is no task'), 'notasks');
  write(lay, 'user: a shopper\ntasks: none\nsketch:\n');
  assert.equal(st('tasks: none without a reason'), 'notasks');
  write(lay, 'user: a shopper\nsketch:\npages: /\n## Tasks\n### T1: Buy a thing\n- click: Buy\n');
  assert.equal(st('a drafted task is enough before the sketch'), 'nosketch');
  // U = the user and "no job", so the lines below test the sketch states alone
  const U_ = 'user: a shopper\ntasks: none a page to read\n';
  write(lay, `${U_}sketch:\npages: /\n`);
  assert.equal(st('nosketch'), 'nosketch');
  // skip drops only the sketch: before the UI-SPEC the user, the jobs and the pages are still asked for
  write(lay, 'sketch: skip\n');
  assert.equal(st('skip alone, before the UI-SPEC → nouser'), 'nouser');
  write(lay, 'user: a shopper\nsketch: skip because small\n');
  assert.equal(st('skip with a user, no job → notasks'), 'notasks');
  write(lay, `${U_}sketch: skip because small\n`);
  assert.equal(st('skip with the user and no job, no pages → nopages'), 'nopages');
  write(lay, 'user: a shopper\nsketch: skip because small\npages: /\n## Tasks\n### T1: Buy a thing\n- click: Buy\n');
  assert.equal(st('skip with a drafted job → badtasks'), 'badtasks');
  write(lay, `${U_}sketch: skip because small\npages: /\n`);
  assert.equal(st('skip with the user, a job answer and pages → skip'), 'skip');
  // an old skip file past the layout step is judged as it always was
  write(lay, 'sketch: skip\n');
  write(`${pd}/05-UI-SPEC.md`, '# spec\n');
  assert.equal(st('skip alone with a UI-SPEC → skip'), 'skip');
  write(lay, 'sketch: skip because small\n');
  assert.equal(st('skip reason with a UI-SPEC → skip'), 'skip');
  rmSync(`${pd}/05-UI-SPEC.md`);
  write(`${pd}/05-01-PLAN.md`, '# plan\n');
  assert.equal(st('skip reason with a plan → skip'), 'skip');
  rmSync(`${pd}/05-01-PLAN.md`);
  write(lay, `${U_}sketch: skipper\n`);
  assert.equal(st('skipper is a path'), 'badsketch');
  write(lay, `${U_}sketch: .planning/sketches/001-a\npages: /\n`);
  assert.equal(st('badsketch'), 'badsketch');
  const sk = `${r}/.planning/sketches/001-a`;
  mkdirSync(sk, { recursive: true });
  assert.equal(st('no README → nowinner'), 'nowinner');
  const winners: Array<[string, string]> = [
    ['---\nwinner: v2\n---\n', 'ok'],
    ['---\nwinner: "v2"\n---\n', 'ok'],
    ['---\nwinner: null\n---\n', 'nowinner'],
    ['---\nwinner: ~\n---\n', 'nowinner'],
    ['---\nwinner: none\n---\n', 'nowinner'],
    ['---\nwinner:\n---\n', 'nowinner'],
    ['winner: v2\n', 'nowinner'],
    ['---\ntitle: x\n---\nwinner: v2\n', 'nowinner'],
    ["---\nwinner: 'a b'\n---\n", 'ok'],
  ];
  for (const [readme, want] of winners) {
    write(`${sk}/README.md`, readme);
    same(`winner ${JSON.stringify(readme)}`, () => U.uiWinner(sk));
    assert.equal(st(`readme ${JSON.stringify(readme)}`), want === 'ok' ? 'ok' : want);
  }
  write(`${sk}/README.md`, '---\nwinner: v2\n---\n');
  write(lay, `${U_}sketch: .planning/sketches/001-a\npages:\n`);
  assert.equal(st('nopages'), 'nopages');
  write(lay, `${U_}sketch: .planning/sketches/001-a\npages: /, /cart\n`);
  assert.equal(st('ok'), 'ok');
  // after the winner the tasks must be exact
  const T = 'user: a shopper\nsketch: .planning/sketches/001-a\npages: /\n## Tasks\n### T1: Buy a thing\n';
  write(lay, `${T}- click: Buy\n`);
  assert.equal(st('badtasks: no start, no budget'), 'badtasks');
  write(lay, `${T}start: /\nbudget: 1\n- click: Buy\n- see: Bought\n`);
  assert.equal(st('ok with a task'), 'ok');
  write(lay, `${T}start: /\nbudget: 1\n- see: Bought\n`);
  assert.equal(st('badtasks: no action'), 'badtasks');
  assert.equal(U.uiWinner(`${r}/nodir`), '');
  // shots
  const sh1 = (): void => same('shots', () => U.uiShotsState(pd, '05'));
  sh1();
  write(`${pd}/05-SHOTS.md`, 'taken: x\n');
  sh1();
  assert.equal(U.uiShotsState(pd, '05'), 'ok');
  write(`${pd}/05-SHOTS.md`, 'skipped: no app\n');
  sh1();
  assert.equal(U.uiShotsState(pd, '05'), 'skip');
  write(`${pd}/05-SHOTS.md`, 'skipped:\n');
  sh1();
});

test('uiHasScreens / uiPhaseScreens', () => {
  const { r, pd } = proj();
  sameRc('none', () => U.uiHasScreens(r));
  sameRc('phase none', () => U.uiPhaseScreens(pd, '05'));
  write(`${pd}/05-LAYOUT.md`, 'x');
  sameRc('layout', () => U.uiHasScreens(r));
  sameRc('phase layout', () => U.uiPhaseScreens(pd, '05'));
  assert.equal(U.uiHasScreens(r), true);
  const { r: r2, pd: pd2 } = proj();
  write(`${pd2}/05-UI-SPEC.md`, 'x');
  sameRc('spec', () => U.uiHasScreens(r2));
  sameRc('phase spec', () => U.uiPhaseScreens(pd2, '05'));
  // a recorded "screens: yes" (<P>-SCREENS.md) counts; a "no" never makes a phase with a spec screenless
  const { pd: pd5 } = proj();
  write(`${pd5}/05-SCREENS.md`, 'screens: yes\nby: the user\n');
  assert.equal(U.uiPhaseScreens(pd5, '05'), true, 'SCREENS yes, no spec, no layout');
  write(`${pd5}/05-SCREENS.md`, 'screens: no\nby: the user\n');
  assert.equal(U.uiPhaseScreens(pd5, '05'), false, 'SCREENS no, nothing else');
  write(`${pd2}/05-SCREENS.md`, 'screens: no\n');
  assert.equal(U.uiPhaseScreens(pd2, '05'), true, 'SCREENS no with a UI-SPEC: still screens');
  const { r: r3, pd: pd3 } = proj();
  write(`${pd3}/05-REVIEW.md`, 'x');
  sameRc('other files', () => U.uiHasScreens(r3));
  assert.equal(U.uiHasScreens(r3), false);
  const { r: r4 } = proj();
  write(`${r4}/.planning/phases/.hidden/x-LAYOUT.md`, 'x');
  sameRc('hidden dir ignored', () => U.uiHasScreens(r4));
  assert.equal(U.uiHasScreens(r4), false);
});

// ── playwright ──────────────────────────────────────────────────────────────

test('uiPlaywright / uiGlobalRoot / uiPlaywrightInstalled', { skip: process.platform === 'win32' && 'needs a non-executable file (no exec bit on Windows)' }, () => {
  const emptyPath = tmp();
  const pin: Env = { PATH: `${emptyPath}:/usr/bin:/bin`, GSD_NPM_GLOBAL_ROOT: '' };
  const { r } = proj();
  // none
  same('playwright none', () => U.uiPlaywright(r, ''), pin);
  assert.equal(withEnv(pin, () => U.uiPlaywright(r, '')), '');
  // env override
  same('playwright GSD_PLAYWRIGHT', () => U.uiPlaywright(r, ''), { ...pin, GSD_PLAYWRIGHT: '/x/pw' });
  // project, app, apps/*, packages/*
  const bin = (d: string, mode = 0o755): void => {
    write(`${d}/node_modules/.bin/playwright`, '#!/bin/sh\n', mode);
  };
  bin(`${r}/packages/ui`);
  same('playwright packages/ui', () => U.uiPlaywright(r, ''), pin);
  assert.equal(withEnv(pin, () => U.uiPlaywright(r, '')), `${r}/packages/ui/node_modules/.bin/playwright`);
  bin(`${r}/apps/b`);
  bin(`${r}/apps/a`, 0o644); // not executable: skipped
  same('playwright apps/b before packages', () => U.uiPlaywright(r, ''), pin);
  bin(`${r}/web`);
  same('playwright app: web first', () => U.uiPlaywright(r, 'web'), pin);
  same('playwright app: missing → rest', () => U.uiPlaywright(r, 'nope'), pin);
  bin(r);
  same('playwright root wins over apps', () => U.uiPlaywright(r, ''), pin);
  // on PATH
  const { r: r2 } = proj();
  const pbin = tmp();
  write(`${pbin}/playwright`, '#!/bin/sh\n', 0o755);
  const onPath: Env = { PATH: `${pbin}:/usr/bin:/bin`, GSD_NPM_GLOBAL_ROOT: '' };
  same('playwright on PATH', () => U.uiPlaywright(r2, ''), onPath);
  assert.equal(withEnv(onPath, () => U.uiPlaywright(r2, '')), `${pbin}/playwright`);

  // global root
  for (const root of [undefined, '', '/some/where', tmp()]) {
    same(`global_root ${root}`, () => U.uiGlobalRoot(), { GSD_NPM_GLOBAL_ROOT: root, PATH: pin.PATH });
  }
  // npm root -g through a stub npm
  const nbin = tmp();
  const groot = tmp();
  write(`${nbin}/npm`, `#!/bin/sh\necho ${groot}\n`, 0o755);
  const npmEnv: Env = { PATH: `${nbin}:/usr/bin:/bin`, GSD_NPM_GLOBAL_ROOT: undefined };
  same('global_root via npm', () => U.uiGlobalRoot(), npmEnv);
  assert.equal(withEnv(npmEnv, () => U.uiGlobalRoot()), groot);
  write(`${nbin}/npm`, '#!/bin/sh\necho /no/such/dir\n', 0o755);
  same('global_root via npm, no dir', () => U.uiGlobalRoot(), npmEnv);
  write(`${nbin}/npm`, '#!/bin/sh\nexit 1\n', 0o755);
  same('global_root via failing npm', () => U.uiGlobalRoot(), npmEnv);

  // installed: none / project (root, apps, packages, @playwright/test, GSD_PLAYWRIGHT_ROOT) / global
  const { r: r3 } = proj();
  const inst = (label: string, env: Env, want: string): void => {
    const to = withEnv(env, () => U.uiPlaywrightInstalled(r3));
    gold(`# ${label}\n${to === null ? '' : to}|rc=${to === null ? 1 : 0}`);
    assert.equal(to ?? 'none', want, `${label} value`);
  };
  const noGlobal: Env = { GSD_NPM_GLOBAL_ROOT: '', GSD_PLAYWRIGHT_ROOT: undefined };
  inst('none', noGlobal, 'none');
  const g2 = tmp();
  write(`${g2}/playwright/package.json`, '{}');
  inst('global', { ...noGlobal, GSD_NPM_GLOBAL_ROOT: g2 }, 'global');
  const g3 = tmp();
  write(`${g3}/@playwright/test/package.json`, '{}');
  inst('global @playwright/test', { ...noGlobal, GSD_NPM_GLOBAL_ROOT: g3 }, 'global');
  inst('global folder empty', { ...noGlobal, GSD_NPM_GLOBAL_ROOT: tmp() }, 'none');
  const pr = tmp();
  write(`${pr}/node_modules/playwright/package.json`, '{}');
  inst('GSD_PLAYWRIGHT_ROOT', { ...noGlobal, GSD_PLAYWRIGHT_ROOT: pr }, 'project');
  inst('GSD_PLAYWRIGHT_ROOT beats global', { GSD_NPM_GLOBAL_ROOT: g2, GSD_PLAYWRIGHT_ROOT: pr }, 'project');
  write(`${r3}/apps/web/node_modules/@playwright/test/package.json`, '{}');
  inst('apps/web', { ...noGlobal, GSD_NPM_GLOBAL_ROOT: g2 }, 'project');
  const { r: r4 } = proj();
  write(`${r4}/packages/p/node_modules/playwright/package.json`, '{}');
  assert.equal(withEnv(noGlobal, () => U.uiPlaywrightInstalled(r4)), 'project');
  gold('# packages/p\nproject');
  const { r: r5 } = proj();
  write(`${r5}/node_modules/playwright/package.json`, '{}');
  assert.equal(withEnv(noGlobal, () => U.uiPlaywrightInstalled(r5)), 'project');
  gold('# root node_modules\nproject');
});

// ── rules, page hash, min font ──────────────────────────────────────────────

test('uiRules default / DESIGN.md R-lines', () => {
  const { r } = proj();
  same('no DESIGN.md', () => U.uiRules(r).join('\n'));
  assert.equal(U.uiRules(r).length, 10);
  U.uiScaffoldDesign(r);
  same('scaffolded', () => U.uiRules(r).join('\n'));
  const designs = [
    '# D\n- R1: Only one thing\n- R2:   spaced   \n',
    '- R1: a\n- R3:\n- R4:   \n- R5: x\r\n- R6 : no\n  - R7: indented\n-R8: no\n- R9: tail  \t\n',
    '- R10: ünï\n- R2: a | b\n',
    'no rules here\n',
    '',
    '- r1: lower\n- R1x: bad\n',
  ];
  for (const d of designs) {
    writeFileSync(`${r}/.planning/design/DESIGN.md`, d);
    same(`design ${JSON.stringify(d)}`, () => U.uiRules(r).join('\n'));
  }
  assert.deepEqual(U.uiRules(`${r}/nowhere`), U.UI_RULES.split('\n'));
});

test('uiPageHash', () => {
  for (const p of ['/', '/cart', '/a/b', '/a-b', '', '/ü/ñ', '/x y', '/q?a=1&b=2', 'a\nb']) {
    same(`page_hash ${JSON.stringify(p)}`, () => U.uiPageHash(p));
  }
  assert.notEqual(U.uiPageHash('/a/b'), U.uiPageHash('/a-b'));
});

test('uiMinFont — clamping, main conf first', () => {
  for (const v of ['', 'ui_min_font = 14', 'ui_min_font = 8', 'ui_min_font = 32', 'ui_min_font = 7', 'ui_min_font = 33', 'ui_min_font = 014', 'ui_min_font = 08', 'ui_min_font = 0', 'ui_min_font = abc', 'ui_min_font = 1.5', 'ui_min_font = -9', 'ui_min_font = 99999999999999999999', 'ui_min_font = 12px', 'ui_min_font = 18  # big']) {
    const { r } = proj(v === '' ? '' : `${v}\n`);
    same(`min_font ${v}`, () => String(U.uiMinFont(r)));
  }
  const { r } = proj('ui_min_font = 20\n');
  write(`${r}/f`, '1');
  commitAll(r);
  const wt = path.join(tmp(), 'wt');
  git(r, 'worktree', 'add', '-q', '-b', 'phase-5-x', wt);
  write(`${wt}/.gsd.conf`, 'ui_min_font = 9\n');
  same('min_font worktree → main wins', () => String(U.uiMinFont(wt)));
  assert.equal(U.uiMinFont(wt), 20);
  same('min_font non-repo', () => String(U.uiMinFont(tmp())));
});

// ── code state, inputs state ────────────────────────────────────────────────

test('uiCodeState / uiInputsState — new file, edit, .planning-only, worktree, non-repo', () => {
  const { r, pd } = proj();
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
  write(`${r}/app.js`, 'one\n');
  const cs = (label: string, dir = r): string => {
    same(label, () => U.uiCodeState(dir));
    return U.uiCodeState(dir);
  };
  const is = (label: string, dir = r): string => {
    same(label, () => U.uiInputsState(dir, pd, '05'));
    return U.uiInputsState(dir, pd, '05');
  };
  const h0 = cs('initial');
  assert.match(h0, /^[0-9a-f]{40}$/);
  const i0 = is('inputs initial');
  assert.match(i0, /^[0-9a-f]{40}\+[0-9a-f]{40}$/);
  commitAll(r);
  assert.equal(cs('after commit'), h0, 'a commit of the same content keeps the hash');
  assert.equal(is('inputs after commit'), i0);
  write(`${r}/.planning/phases/05-x/05-PLAN.md`, 'planning only');
  assert.equal(cs('.planning change'), h0);
  write(`${r}/app.js`, 'two\n');
  const h1 = cs('edit');
  assert.notEqual(h1, h0);
  // "Racy git": a same-size edit in the second of the last index write, hashed
  // a second later. A copied index with a fresh mtime made git trust the old
  // stat data and hash the old content (both sides, before the fix).
  commitAll(r);
  write(`${r}/app.js`, 'six\n');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  assert.notEqual(cs('same-size edit, a second later'), h1, 'a same-size edit right after a commit changes the hash');
  write(`${r}/app.js`, 'two\n');
  assert.equal(cs('edit back'), h1);
  write(`${r}/new.js`, 'x\n');
  const h2 = cs('new file');
  assert.notEqual(h2, h1);
  rmFile(`${r}/new.js`);
  assert.equal(cs('new file removed'), h1);
  write(`${r}/.gitignore`, 'ign.txt\n');
  const h3 = cs('gitignore');
  write(`${r}/ign.txt`, 'x');
  assert.equal(cs('ignored file'), h3);
  // LAYOUT edit changes the inputs hash, not the code hash
  const i1 = is('inputs before layout edit');
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\npages: /\n');
  assert.equal(cs('code unchanged by layout edit'), h3);
  assert.notEqual(is('inputs after layout edit'), i1);
  // missing LAYOUT → +none
  rmFile(`${pd}/05-LAYOUT.md`);
  assert.match(is('inputs without layout'), /\+none$/);
  // a staged change, a deletion
  write(`${r}/app.js`, 'three\n');
  git(r, 'add', 'app.js');
  const h4 = cs('staged');
  rmFile(`${r}/app.js`);
  assert.notEqual(cs('deleted'), h4);
  // subdir checkout argument
  mkdirSync(`${r}/sub`, { recursive: true });
  assert.equal(cs('from a subdir', `${r}/sub`), U.uiCodeState(r));
  // linked worktree
  commitAll(r);
  const wt = path.join(tmp(), 'wt');
  git(r, 'worktree', 'add', '-q', '-b', 'phase-5-x', wt);
  cs('linked worktree', wt);
  write(`${wt}/w.js`, 'w');
  cs('linked worktree dirty', wt);
  // not a repo
  const nr = tmp();
  same('non-repo', () => U.uiCodeState(nr));
  assert.equal(U.uiCodeState(nr), '');
  same('inputs non-repo', () => U.uiInputsState(nr, pd, '05'));
  // the checkout's own index and objects are untouched
  const before = sh(r, 'git', ['status', '--porcelain']);
  U.uiCodeState(r);
  assert.equal(sh(r, 'git', ['status', '--porcelain']), before);
});
// ── a newer base that brings only .gsd.conf lines no screen depends on ───────

/** phase 05-x with a passed check, look and yes made on `conf`; `check()` is the state of the check */
function checked(conf: string): { r: string; pd: string; code: string; check: () => string } {
  const { r, pd } = proj(conf);
  write(`${r}/app.js`, 'one\n');
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
  commitAll(r);
  const code = U.uiInputsState(r, pd, '05');
  fixCheck(pd, '05', 'passed', 'cap1', code);
  return { r, pd, code, check: () => U.uiCheckState(r, pd, '05') };
}
const CONF = '# the project\nbase = develop\nui_gates = warn\nui_url = http://localhost:3005\n';

test('.gsd.conf: lines no screen depends on leave the check as it is', () => {
  const { r, pd, code, check } = checked(CONF);
  assert.equal(check(), 'passed');
  for (const [what, conf] of [
    ['a planner', `${CONF}planner = gsdt\n`],
    ['a project\'s own kinds of file', `${CONF}phase_files = NOTES\n`],
    ['what a real merge brought', `${CONF}foreman_model = m-1\nforeman_check = PW="$(npm root -g)/pw" node scripts/check.mjs\n`],
    ['more than one, in the middle', CONF.replace('ui_gates', 'study = on\n  start_mode=discuss # why\ntracker_list = 5\nui_gates')],
    ['no line ending at the end', `${CONF}planner = gsdt`],
  ] as const) {
    write(`${r}/.gsd.conf`, conf);
    assert.equal(check(), 'passed', what);
    assert.equal(U.uiInputsState(r, pd, '05'), code, what);
    commitAll(r);
    assert.equal(check(), 'passed', `${what}, committed`);
  }
  // the merge itself, with the look and the yes
  write(`${r}/.gsd.conf`, CONF);
  commitAll(r);
  fixLook(pd, '05');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: approved\ncapture: cap1\n---\n');
  assert.equal(U.uiGate(r, pd, '05'), '');
  git(r, 'checkout', '-q', '-b', 'newer', 'HEAD~1');
  write(`${r}/.gsd.conf`, `${CONF}foreman_model = m-1\nforeman_check = node scripts/check.mjs\n`);
  write(`${r}/.planning/ROADMAP.md`, '# Roadmap\n');
  git(r, 'add', '.gsd.conf', '.planning/ROADMAP.md');
  git(r, 'commit', '-q', '-m', 'newer base');
  git(r, 'checkout', '-q', 'develop');
  git(r, 'merge', '-q', '--no-edit', '-X', 'theirs', 'newer');
  assert.match(readFileSync(`${r}/.gsd.conf`, 'utf8'), /foreman_check = node/);
  assert.equal(U.uiCheckState(r, pd, '05'), 'passed');
  assert.equal(U.uiLookState(r, pd, '05'), 'complete');
  assert.equal(U.uiGate(r, pd, '05'), '', 'check, look and yes hold after the merge');
});

test('.gsd.conf: every other line opens the check again', () => {
  const { r, check } = checked(`${CONF}planner = gsdt\n`);
  for (const [what, conf] of [
    ['ui_gates', CONF.replace('ui_gates = warn', 'ui_gates = strict')],
    ['ui_url', CONF.replace('3005', '3006')],
    ['ui_min_font', `${CONF}ui_min_font = 14\n`],
    ['acceptance', `${CONF}acceptance = off\n`],
    ['flow', `${CONF}flow = strict\n`],
    ['test', `${CONF}test = npm test\n`],
    ['premerge', `${CONF}premerge = none\n`],
    ['install', `${CONF}install = none\n`],
    ['copy_files', `${CONF}copy_files = none\n`],
    ['base', CONF.replace('develop', 'main')],
    ['wtdir', `${CONF}wtdir = ../w\n`],
    ['film_dir', `${CONF}film_dir = ~/v\n`],
    ['a comment', `${CONF}# a word\n`],
    ['a key that comes some day', `${CONF}foreman_screens = off\n`],
    ['a tracker key that comes some day', `${CONF}tracker_new = 1\n`],
    ['review_provider', `${CONF}review_provider = codex\n`],
    ['a UI key that is gone', CONF.replace('ui_gates = warn\n', '')],
    ['a second line for a key: the first one counts', CONF.replace('ui_gates', 'ui_gates = off\nui_gates')],
    ['a key the toolkit does not know', `${CONF}colour = red\n`],
    ['a known key in other letters', `${CONF}Planner = gsdt\n`],
    ['a key that only starts like one', `${CONF}planner_x = 1\n`],
    ['a line that is no setting', `${CONF}planner\n`],
    ['the marks of a clash', `${CONF}<<<<<<< HEAD\nplanner = gsd\n=======\nplanner = gsdt\n>>>>>>> x\n`],
  ] as const) {
    write(`${r}/.gsd.conf`, conf);
    assert.equal(check(), 'stale', what);
  }
  rmFile(`${r}/.gsd.conf`);
  assert.equal(check(), 'stale', 'the file is gone');
  write(`${r}/.gsd.conf`, `${CONF}planner = gsd\n`);
  assert.equal(check(), 'passed');
  // the short reading is for the project's own file only
  write(`${r}/sub/.gsd.conf`, 'planner = gsd\n');
  assert.equal(check(), 'stale', 'a .gsd.conf in a folder below');
  rmFile(`${r}/sub/.gsd.conf`);
  for (const f of ['app.js', 'style.css', 'text/en.json', 'package.json', 'package-lock.json', 'tests/a.test.js', 'playwright.config.ts', 'README.md', 'DESIGN.md']) {
    const had = existsSync(`${r}/${f}`) ? readFileSync(`${r}/${f}`, 'utf8') : null;
    write(`${r}/${f}`, 'new\n');
    assert.equal(check(), 'stale', f);
    if (had === null) rmFile(`${r}/${f}`);
    else write(`${r}/${f}`, had);
    assert.equal(check(), 'passed', `${f} back`);
  }
});

test('.gsd.conf: a file that cannot be read line by line counts whole', { skip: process.platform === 'win32' }, () => {
  const a = checked('planner = gsd\n');
  rmFile(`${a.r}/.gsd.conf`);
  symlinkSync('planner = gsdt', `${a.r}/.gsd.conf`);
  assert.equal(a.check(), 'stale', 'a link');
  const b = checked('');
  writeFileSync(`${b.r}/.gsd.conf`, Buffer.from([0x70, 0xff, 0x0a]));
  const one = U.uiCodeState(b.r);
  writeFileSync(`${b.r}/.gsd.conf`, Buffer.from([0x70, 0xfe, 0x0a]));
  assert.notEqual(U.uiCodeState(b.r), one, 'two files that are no text are two files');
});

test('.gsd.conf: a line that is no setting makes the whole file count', () => {
  const { r, check } = checked(`${CONF}just words\n`);
  assert.equal(check(), 'passed');
  write(`${r}/.gsd.conf`, `${CONF}just words\nplanner = gsdt\n`);
  assert.equal(check(), 'stale');
});

test('.gsd.conf: a folder of that name, and a file that git rewrites, count whole', () => {
  const a = checked(CONF);
  rmFile(`${a.r}/.gsd.conf`);
  write(`${a.r}/.gsd.conf/a`, 'planner = gsd\n');
  write(`${a.r}/.gsd.conf/b.js`, 'one\n');
  const one = U.uiCodeState(a.r);
  write(`${a.r}/.gsd.conf/b.js`, 'two\n');
  const two = U.uiCodeState(a.r);
  assert.notEqual(two, one, 'code in the folder');
  write(`${a.r}/.gsd.conf/a`, 'planner = gsdt\n');
  assert.notEqual(U.uiCodeState(a.r), two, 'its files are no settings');
  // a filter may store other words than the ones on disk, whatever its name
  for (const name of ['swap', 'unset', 'unspecified']) {
    const b = checked(CONF);
    git(b.r, 'config', `filter.${name}.clean`, 'sed s/^ui_url/planner/');
    git(b.r, 'config', `filter.${name}.smudge`, 'sed s/^planner/ui_url/');
    write(`${b.r}/.gitattributes`, `.gsd.conf filter=${name}\n`);
    const was = U.uiCodeState(b.r);
    write(`${b.r}/.gsd.conf`, CONF.replace('3005', '3006'));
    assert.notEqual(U.uiCodeState(b.r), was, name);
  }
  // `git replace` shows an older text for the new file
  const c = checked(CONF);
  const old = git(c.r, 'rev-parse', 'HEAD:.gsd.conf').trim();
  write(`${c.r}/.gsd.conf`, CONF.replace('3005', '3006'));
  commitAll(c.r);
  git(c.r, 'replace', git(c.r, 'rev-parse', 'HEAD:.gsd.conf').trim(), old);
  assert.equal(c.check(), 'stale');
});

test('.gsd.conf in a merge that clashes: open until it is settled', () => {
  const { r, check } = checked(CONF);
  git(r, 'add', '-A');
  git(r, 'commit', '-q', '-m', 'check');
  git(r, 'checkout', '-q', '-b', 'newer');
  write(`${r}/.gsd.conf`, `${CONF}planner = gsd\n`);
  commitAll(r);
  git(r, 'checkout', '-q', 'develop');
  write(`${r}/.gsd.conf`, `${CONF}planner = gsdt\n`);
  commitAll(r);
  git(r, 'merge', '-q', 'newer');
  assert.match(git(r, 'ls-files', '-u'), /\.gsd\.conf/);
  assert.equal(check(), 'stale');
  write(`${r}/.gsd.conf`, `${CONF}planner = gsdt\n`);
  assert.equal(check(), 'passed');
});

test('.gsd.conf with none of these lines: the hash is the one of 0.47.0', () => {
  const { r, code } = checked(CONF);
  git(r, 'rm', '-r', '-q', '--cached', '.planning');
  assert.equal(git(r, 'write-tree').trim(), code.split('+')[0], 'so an older check also holds when a newer base brings the first of them');
});

test('.gsd.conf with CRLF: the same two sides', () => {
  const crlf = CONF.replace(/\n/g, '\r\n');
  const { r, check } = checked(crlf);
  write(`${r}/.gsd.conf`, `${crlf}planner = gsdt\r\n`);
  assert.equal(check(), 'passed');
  write(`${r}/.gsd.conf`, `${crlf}ui_min_font = 14\r\n`);
  assert.equal(check(), 'stale');
});

test('a check from before the short reading of .gsd.conf still counts while nothing changed', () => {
  const { r, pd, code, check } = checked(`${CONF}planner = gsdt\n`);
  // what 0.47.0 wrote: the tree of every file outside .planning/, the whole .gsd.conf in it
  git(r, 'rm', '-r', '-q', '--cached', '.planning');
  const old = git(r, 'write-tree').trim();
  git(r, 'reset', '-q');
  const lay = code.split('+')[1];
  assert.notEqual(old, code.split('+')[0]);
  for (const was of [`${old}+${lay}`, old]) {
    fixCheck(pd, '05', 'passed', 'cap1', was);
    write(`${r}/app.js`, 'one\n');
    assert.equal(check(), 'passed', was);
    write(`${r}/app.js`, 'two\n');
    assert.equal(check(), 'stale', was);
  }
  write(`${r}/app.js`, 'one\n');
  fixCheck(pd, '05', 'passed', 'cap1', `${old}+${lay}`);
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\npages: /\n');
  assert.equal(check(), 'stale', 'its LAYOUT changed');
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
  assert.equal(check(), 'passed');
  write(`${r}/.gsd.conf`, `${CONF}planner = gsd\n`);
  assert.equal(check(), 'stale', 'it knows only the whole .gsd.conf');
});
function rmFile(p: string): void {
  sh(path.dirname(p), 'rm', ['-f', p]);
}

// ── exempt ──────────────────────────────────────────────────────────────────

test('uiExempt — review on the base branch vs only on the phase branch', () => {
  const { r, pd } = proj();
  write(`${pd}/05-PLAN.md`, 'p');
  commitAll(r);
  const wt = path.join(tmp(), 'wt');
  git(r, 'worktree', 'add', '-q', '-b', 'phase-5-x', wt);
  const wpd = `${wt}/.planning/phases/05-x`;
  const ex = (label: string, dir: string, d: string): boolean => {
    sameRc(label, () => U.uiExempt(dir, d, '05'));
    return U.uiExempt(dir, d, '05');
  };
  assert.equal(ex('no review anywhere', r, pd), false);
  assert.equal(ex('no review, worktree', wt, wpd), false);
  write(`${wpd}/05-UI-REVIEW.md`, 'r');
  commitAll(wt, 'review in the worktree');
  assert.equal(ex('review only on the phase branch', wt, wpd), false);
  assert.equal(ex('…main checkout', r, pd), false);
  // merge it to develop
  git(r, 'merge', '-q', '--no-edit', 'phase-5-x');
  assert.equal(ex('review on the base branch (worktree)', wt, wpd), true);
  assert.equal(ex('review on the base branch (main)', r, pd), true);
  // via origin/<base> only
  const { r: r2, pd: pd2 } = proj();
  write(`${pd2}/05-UI-REVIEW.md`, 'r');
  commitAll(r2);
  const bare = path.join(tmp(), 'bare.git');
  sh(tmp(), 'git', ['init', '-q', '--bare', bare]);
  git(r2, 'remote', 'add', 'origin', bare);
  git(r2, 'push', '-q', 'origin', 'develop');
  git(r2, 'fetch', '-q', 'origin');
  git(r2, 'checkout', '-q', '-b', 'other');
  git(r2, 'branch', '-q', '-f', 'develop', 'HEAD~1');
  assert.equal(ex('review only on origin/develop', r2, pd2), true);
  // another base from .gsd.conf
  const { r: r3, pd: pd3 } = proj('base = trunk\n');
  commitAll(r3); // .gsd.conf stays when we come back to develop
  git(r3, 'checkout', '-q', '-b', 'trunk');
  write(`${pd3}/05-UI-REVIEW.md`, 'r');
  commitAll(r3);
  git(r3, 'checkout', '-q', 'develop');
  assert.equal(ex('base from conf', r3, pd3), true);
  // phase dir outside the checkout
  sameRc('pdir not under the checkout', () => U.uiExempt(r, '/elsewhere/05-x', '05'));
  // non-repo
  const nr = tmp();
  sameRc('non-repo', () => U.uiExempt(nr, `${nr}/p`, '05'));
});

// ── check / look / approval / gate ──────────────────────────────────────────

test('uiCheckState — missing/error/failed/skipped/stale/passed', () => {
  const { r, pd } = proj();
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\npages: /\n');
  const cs = (label: string, nostale = ''): string => {
    const to = U.uiCheckState(r, pd, '05', nostale);
    gold(`# ${label}\n${to}`);
    return to;
  };
  assert.equal(cs('missing'), 'missing');
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: error\nerror: nothing answers\n---\n');
  assert.equal(cs('error'), 'error');
  write(`${pd}/05-UI-CHECK.md`, 'no frontmatter\n');
  assert.equal(cs('no frontmatter'), 'error');
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: skipped\nskipped: vpn\n---\n');
  assert.equal(cs('skipped'), 'skipped');
  fixCheck(pd, '05', 'failed', 'cap1', '');
  assert.equal(cs('failed'), 'failed');
  fixCheck(pd, '05', 'passed', 'cap1', '');
  assert.equal(cs('passed, no code'), 'passed');
  fixCheck(pd, '05', 'passed', 'cap1', '0000000000000000000000000000000000000000');
  assert.equal(cs('stale (code hash only)'), 'stale');
  assert.equal(cs('stale but nostale', 'nostale'), 'passed');
  fixCheck(pd, '05', 'passed', 'cap1', U.uiCodeState(r));
  assert.equal(cs('passed, code hash only'), 'passed');
  fixCheck(pd, '05', 'passed', 'cap1', U.uiInputsState(r, pd, '05'));
  assert.equal(cs('passed, code+layout'), 'passed');
  write(`${pd}/05-LAYOUT.md`, 'sketch: skip\npages: /, /cart\n');
  assert.equal(cs('layout edited → stale'), 'stale');
  fixCheck(pd, '05', 'passed', 'cap1', U.uiInputsState(r, pd, '05'));
  write(`${r}/app.js`, 'x');
  assert.equal(cs('code changed → stale'), 'stale');
  // a repo-less dir: now = '' → not stale
  const nr = tmp();
  const npd = `${nr}/p`;
  fixCheck(mkdirp(npd), '05', 'passed', 'cap1', 'abc+def');
  assert.equal(U.uiCheckState(nr, npd, '05', ''), 'passed');
  gold('# repo-less dir\npassed');
});
function mkdirp(d: string): string {
  mkdirSync(d, { recursive: true });
  return d;
}

test('uiCheckList / uiLookKeys / uiLookAnswers', () => {
  const { r, pd } = proj();
  fixCheck(pd, '05');
  const chk = `${pd}/05-UI-CHECK.md`;
  for (const sec of ['Shots', 'Questions', 'Failures', 'Nope']) {
    same(`check_list ${sec}`, () => U.uiCheckList(chk, sec).join('\n'));
  }
  same('check_list missing file', () => U.uiCheckList(`${pd}/none`, 'Shots').join('\n'));
  same('look_keys', () => U.uiLookKeys(r, pd, '05').join('\n'));
  assert.equal(U.uiLookKeys(r, pd, '05').length, 21);
  // widths that compare numerically, several questions, extra shots, pipes in text
  write(
    chk,
    '---\nstatus: passed\ncapture: c\n---\n\n## Questions\n\n- Q1 | /a | 0375 | C2 | x\n- Q2 | /a | 375 | C3 | y | z\n- Q3 | /b | 768 | C1 | q\n- Q4 | /a\n\n## Shots\n\n- /a | 375 | a.png\n- /b | 768 | b.png\n- /c\n-\n- /a | 375 | dup.png\n\n## Other\n\n- not | a | shot\n',
  );
  same('look_keys messy', () => U.uiLookKeys(r, pd, '05').join('\n'));
  // custom rules
  U.uiScaffoldDesign(r);
  writeFileSync(`${r}/.planning/design/DESIGN.md`, '- R1: a\n- R12: b\n');
  same('look_keys custom rules', () => U.uiLookKeys(r, pd, '05').join('\n'));
  // a walked job is held against the ease rules, once per walk, plus its questions
  write(
    chk,
    '---\nstatus: passed\ncapture: c\n---\n\n## Questions\n\n- Q1 | /a | 375 | C2 | x\n- Q2 | T1 | 375 | C9 | step 1 (click: Go): nothing changed\n- Q3 | T1 | 1440 | C9 | y\n\n## Shots\n\n- /a | 375 | a.png\n\n## Walks\n\n- T1 | 375 | Buy a thing | 2 | 2 | done\n- T1 | 1440 | Buy a thing | 2 | 2 | done\n- T2 | 375 | Other | 1 | - | done\n\n## Walk shots\n\n- T1 | 375 | 0 | start / | task-t1-375-0.png\n',
  );
  same('look_keys with walks (R1, R12 for the page; E1–E9 for each walk)', () => U.uiLookKeys(r, pd, '05').join('\n'));
  assert.equal(U.uiLookKeys(r, pd, '05').length, 2 + 1 + 3 * 9 + 2);
  writeFileSync(`${r}/.planning/design/DESIGN.md`, '- R1: a\n- E1: easy\n- E7: plain\n');
  same('look_keys with the project\'s ease rules', () => U.uiLookKeys(r, pd, '05').join('\n'));
  writeFileSync(`${r}/.planning/design/DESIGN.md`, '- R1: a\n- R12: b\n');
  // answers
  const look = `${pd}/05-UI-LOOK.md`;
  const looks = [
    '## / at 375px\n- R1: ok — seen\n- R2: fixed - did it\n- R3: bad: broken\n- R4: n/a\n- R5: maybe — x\n- Q1: ok -- double dash\n- R6:ok no space\n- R7: ok   \t trailing   \n- R8: ok : colon\n- R9: ok | pipe | in text\n- R10: ok — ünï\n',
    '## /cart at 375px\n- R1: ok — a\n## /cart at 375px extra\n- R2: ok — b\n## /x at 12px\n- R3: ok — c\n## /y at 800PX\n- R4: ok — d\n## /z at 800px\n- Q3: ok — e\n',
    '- R1: ok — before any heading\n## a  at   9px\n- R1: ok — spaces\n',
    '## / at 375px\r\n- R1: ok — crlf\r\n- R2: ok\r\n',
    '## / at 375px\n- R1:\tok\tTAB\n-   R2: ok — x\n- R3 : ok — x\n- RR1: ok — x\n',
    '## T1 at 375px\n\njob: Buy a thing — 2 action(s), agreed 2\npictures, in order:\n  0. start / — 05-SHOTS/task-t1-375-0.png\n\n- E1: ok — the helper went straight to Buy\n- E2: bad — "SKU" is not a word a shopper says\n- Q2: fixed — a message shows now\n- X1: ok — not a line\n',
    '',
  ];
  for (const t of looks) {
    write(look, t);
    if (t.includes('\r\n')) {
      // a CRLF file reads as its LF version
      same(`look_answers CRLF`, () => U.uiLookAnswers(look).join('\n'));
      continue;
    }
    same(`look_answers ${JSON.stringify(t.slice(0, 40))}`, () => U.uiLookAnswers(look).join('\n'));
  }
  same('look_answers missing', () => U.uiLookAnswers(`${pd}/none`).join('\n'));
});

test('uiLookState — missing/stale/open/bad/complete', () => {
  const { r, pd } = proj();
  const ls = (label: string): string => {
    same(label, () => U.uiLookState(r, pd, '05'));
    return U.uiLookState(r, pd, '05');
  };
  assert.equal(ls('missing'), 'missing');
  fixLook(pd, '05');
  assert.equal(ls('no check → stale'), 'stale');
  fixCheck(pd, '05', 'passed', 'cap1');
  assert.equal(ls('complete'), 'complete');
  fixLook(pd, '05', 'cap0');
  assert.equal(ls('older capture → stale'), 'stale');
  fixLook(pd, '05', 'cap1', 'bad');
  assert.equal(ls('bad'), 'bad');
  fixLook(pd, '05', 'cap1', 'ok', 'R1 R2 R3');
  assert.equal(ls('rules deleted → open'), 'open');
  fixLook(pd, '05');
  const t = readFileSync(`${pd}/05-UI-LOOK.md`, 'utf8');
  write(`${pd}/05-UI-LOOK.md`, t.replace('- R4: ok — R4 seen in the picture', '- R4: ok'));
  assert.equal(ls('answer without text → open'), 'open');
  write(`${pd}/05-UI-LOOK.md`, t.replace('- R4: ok — R4 seen in the picture', '- R4: ok ab'));
  assert.equal(ls('2-byte text → open'), 'open');
  write(`${pd}/05-UI-LOOK.md`, t.replace('- R4: ok — R4 seen in the picture', '- R4: ok abc'));
  assert.equal(ls('3-byte text → complete'), 'complete');
  write(`${pd}/05-UI-LOOK.md`, t.replace('- R4: ok — R4 seen in the picture', '- R4: ok —'));
  assert.equal(ls('"—" alone is 3 bytes after stripping? (kept as bash)'), ls('same'));
  write(`${pd}/05-UI-LOOK.md`, t.replace('- R4: ok — R4 seen in the picture', '- R4: ok é'));
  ls('2-char 3-byte text');
  write(`${pd}/05-UI-LOOK.md`, t.replace('- Q1: n/a — the box scrolls\n', ''));
  assert.equal(ls('question unanswered → open'), 'open');
  write(`${pd}/05-UI-LOOK.md`, t + '- R4: bad — later duplicate wins\n');
  ls('duplicate answer');
  // no shots → n == 0 → open
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: passed\ncapture: cap1\n---\n\n## Shots\n');
  assert.equal(ls('no shots → open'), 'open');
  // a page with a | in it shifts the awk fields (kept)
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: passed\ncapture: cap1\n---\n\n## Shots\n\n- /a|b | 375 | x.png\n');
  write(`${pd}/05-UI-LOOK.md`, '---\ncapture: cap1\n---\n\n## /a|b at 375px\n\n' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `- R${i}: ok — fine here\n`).join(''));
  ls('pipe in page');
});

test('uiLookRepeat — one answer on most ok lines keeps the look open', () => {
  const { r, pd } = proj();
  fixCheck(pd, '05', 'passed', 'cap1');
  const look = `${pd}/05-UI-LOOK.md`;
  const lookOf = (texts: string[]): void => {
    let t = '---\ncapture: cap1\n---\n\n## / at 375px\n\n';
    for (let i = 1; i <= 10; i++) t += `- R${i}: ok — ${texts[i - 1]}\n`;
    t += '\n## /cart at 375px\n\n';
    for (let i = 1; i <= 10; i++) t += `- R${i}: ok — ${texts[i + 9]}\n`;
    t += '- Q1: n/a — the box scrolls\n';
    write(look, t);
  };
  // 20 ok lines, one text on 12 of them (60%) → repeated
  lookOf([...Array(12).fill('as expected'), ...Array.from({ length: 8 }, (_, i) => `line ${i} as the picture shows`)]);
  assert.deepEqual(U.uiLookRepeat(look), { text: 'as expected', lines: 12, oks: 20 });
  assert.equal(U.uiLookState(r, pd, '05'), 'repeated');
  assert.match(U.uiGate(r, pd, '05', true), /^ui-look\|repeated\|05-UI-LOOK\.md has the same words on 12 of its 20 ok lines \("as expected"\) — open each picture/);
  // case and blanks do not hide it
  lookOf([...Array(6).fill('As expected'), ...Array(6).fill('  as EXPECTED'), ...Array.from({ length: 8 }, (_, i) => `line ${i}`)]);
  assert.equal(U.uiLookState(r, pd, '05'), 'repeated');
  // 8 of 20 (40%, not more) → complete: short true answers to one rule repeat a little
  lookOf([...Array(8).fill('as expected'), ...Array.from({ length: 12 }, (_, i) => `line ${i} as the picture shows`)]);
  assert.equal(U.uiLookRepeat(look), null);
  assert.equal(U.uiLookState(r, pd, '05'), 'complete');
  // fewer than 10 ok lines: not judged
  write(look, '---\ncapture: cap1\n---\n\n## / at 375px\n\n' + Array.from({ length: 9 }, (_, i) => `- R${i + 1}: ok — fine\n`).join(''));
  assert.equal(U.uiLookRepeat(look), null);
  // n/a and fixed lines are not counted
  lookOf([...Array(8).fill('as expected'), ...Array.from({ length: 12 }, (_, i) => `line ${i}`)]);
  write(look, readFileSync(look, 'utf8').replace(/^- (R[0-9]+): ok — line ([0-9]+)$/gm, '- $1: n/a — as expected'));
  assert.equal(U.uiLookRepeat(look), null, '8 ok lines only');
  // the user approved this capture: an approved look is never reopened
  lookOf(Array(20).fill('as expected'));
  assert.equal(U.uiLookState(r, pd, '05'), 'repeated');
  fixApproval(pd, '05', 'cap1');
  assert.equal(U.uiLookState(r, pd, '05'), 'complete');
  assert.equal(U.uiGate(r, pd, '05', true), '');
  fixApproval(pd, '05', 'cap0');
  assert.equal(U.uiLookState(r, pd, '05'), 'repeated', 'an approval of older pictures does not shield a new look');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: waived\nreason: no time\n---\n');
  assert.equal(U.uiLookState(r, pd, '05'), 'complete', 'a waived approval: not reopened');
});

test('uiApprovalState — missing/stale/ok/waived', () => {
  const { pd } = proj();
  const as = (label: string): string => {
    same(label, () => U.uiApprovalState(pd, '05'));
    return U.uiApprovalState(pd, '05');
  };
  assert.equal(as('missing'), 'missing');
  fixCheck(pd, '05', 'passed', 'cap1');
  fixApproval(pd, '05', 'cap1');
  assert.equal(as('ok'), 'ok');
  fixApproval(pd, '05', 'cap0');
  assert.equal(as('stale'), 'stale');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: approved\n---\n');
  assert.equal(as('approved, no capture → stale'), 'stale');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: waived\nreason: the app needs a VPN\n---\n');
  assert.equal(as('waived'), 'waived');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: waived\nreason:\n---\n');
  assert.equal(as('waived, no reason → missing'), 'missing');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: pending\n---\n');
  assert.equal(as('other status'), 'missing');
  write(`${pd}/05-UI-APPROVAL.md`, 'status: approved\ncapture: cap1\n');
  assert.equal(as('no frontmatter'), 'missing');
  rmFile(`${pd}/05-UI-CHECK.md`);
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: approved\ncapture: cap1\n---\n');
  assert.equal(as('approved, no check'), 'stale');
});

test('uiGate — every branch, and uiStepCmd', () => {
  const { r, pd } = proj();
  const g = (label: string, nostale = ''): string => {
    same(label, () => U.uiGate(r, pd, '05', nostale));
    return U.uiGate(r, pd, '05', nostale);
  };
  assert.match(g('check missing'), /^ui-check\|missing\|/);
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: error\nerror: nothing answers on :3000\n---\n');
  assert.match(g('error'), /^ui-check\|error\|.*nothing answers on :3000$/);
  write(`${pd}/05-UI-CHECK.md`, 'garbage');
  g('error, no message');
  fixCheck(pd, '05', 'failed');
  assert.match(g('failed'), /^ui-check\|failed\|the check found 2 problem\(s\)/);
  fixCheck(pd, '05', 'passed', 'cap1', '0000000000000000000000000000000000000000');
  assert.match(g('stale'), /^ui-check\|stale\|/);
  assert.match(g('stale, nostale → look missing', 'nostale'), /^ui-look\|missing\|/);
  fixCheck(pd, '05', 'passed', 'cap1', '');
  assert.match(g('look missing'), /^ui-look\|missing\|/);
  fixLook(pd, '05', 'cap0');
  assert.match(g('look stale'), /^ui-look\|stale\|/);
  fixLook(pd, '05', 'cap1', 'bad');
  assert.match(g('look bad'), /^ui-look\|bad\|/);
  fixLook(pd, '05', 'cap1', 'ok', 'R1');
  assert.match(g('look open'), /^ui-look\|open\|/);
  fixLook(pd, '05');
  assert.match(g('approval missing'), /^ui-approve\|missing\|/);
  fixApproval(pd, '05', 'cap0');
  assert.match(g('approval stale'), /^ui-approve\|stale\|/);
  fixApproval(pd, '05', 'cap1');
  assert.equal(g('all done'), '');
  write(`${pd}/05-UI-APPROVAL.md`, '---\nstatus: waived\nreason: no app\n---\n');
  assert.equal(g('waived'), '');
  // skipped check goes straight to approval
  write(`${pd}/05-UI-CHECK.md`, '---\nstatus: skipped\nskipped: vpn\n---\n');
  rmFile(`${pd}/05-UI-APPROVAL.md`);
  assert.match(g('skipped check, no approval'), /^ui-approve\|missing\|/);
  fixApproval(pd, '05', 'cap1');
  assert.match(g('skipped check, approval of pictures (no capture in check) → stale'), /^ui-approve\|stale\|/);
  // step_cmd
  for (const step of ['ui-check', 'ui-look', 'ui-approve', 'bogus', '']) {
    same(`step_cmd ${step}`, () => U.uiStepCmd(step, '5'));
  }
});

// ── finish gate ─────────────────────────────────────────────────────────────

test('uiFinishGate — warn / strict / off, skip guard, exempt, no screens', () => {
  const cases: Array<{ label: string; conf: string; setup?: (pd: string, r: string) => void; env?: Env }> = [
    { label: 'no screens', conf: '', setup: () => {} },
    { label: 'screens, nothing done (warn)', conf: '', setup: (pd) => write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n') },
    { label: 'screens, nothing done (strict)', conf: 'ui_gates = strict\n', setup: (pd) => write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n') },
    { label: 'screens, nothing done (off)', conf: 'ui_gates = off\n', setup: (pd) => write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n') },
    { label: 'strict + GSD_SKIP_GUARD', conf: 'ui_gates = strict\n', setup: (pd) => write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n'), env: { GSD_SKIP_GUARD: '1' } },
    { label: 'strict + GSD_SKIP_GUARD=0', conf: 'ui_gates = strict\n', setup: (pd) => write(`${pd}/05-UI-SPEC.md`, 'x'), env: { GSD_SKIP_GUARD: '0' } },
    {
      label: 'strict, all done',
      conf: 'ui_gates = strict\n',
      setup: (pd) => {
        write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
        fixCheck(pd, '05');
        fixLook(pd, '05');
        fixApproval(pd, '05');
      },
    },
    {
      label: 'strict, check failed',
      conf: 'ui_gates = strict\n',
      setup: (pd) => {
        write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
        fixCheck(pd, '05', 'failed');
      },
    },
    {
      label: 'warn, look open',
      conf: '',
      setup: (pd) => {
        write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
        fixCheck(pd, '05');
      },
    },
    {
      label: 'strict, approval open',
      conf: 'ui_gates = strict\n',
      setup: (pd) => {
        write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
        fixCheck(pd, '05');
        fixLook(pd, '05');
      },
    },
    {
      label: 'strict, exempt (review on base)',
      conf: 'ui_gates = strict\n',
      setup: (pd, r) => {
        write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
        write(`${pd}/05-UI-REVIEW.md`, 'r');
        commitAll(r);
      },
    },
  ];
  for (const c of cases) {
    const { r, pd } = proj(c.conf);
    c.setup?.(pd, r);
    const env = c.env ?? {};
    const to = withEnv(env, () => U.uiFinishGate(r, 'phase-5-x', r));
    gold(`# ${c.label}\nok=${to.ok}\nstderr:\n${to.stderr}`);
  }
  // a branch that is not a phase branch, a missing phase dir
  const { r } = proj('ui_gates = strict\n');
  for (const br of ['develop', 'phase-9-nothing', 'phase-5']) {
    const to = U.uiFinishGate(r, br, r);
    gold(`# branch ${br}\nok=${to.ok}\nstderr:\n${to.stderr}`);
  }
});

test('finishGates (common.ts) runs the TS UI gate: strict + open step refuses; warn passes with a note', () => {
  for (const conf of ['ui_gates = strict\n', '']) {
    const { r, pd } = proj(conf);
    write(`${pd}/05-LAYOUT.md`, 'sketch: skip\n');
    write(`${r}/f`, '1');
    commitAll(r);
    git(r, 'branch', 'phase-5-x');
    const g = finishGates(r, 'phase-5-x', r);
    if (conf) {
      assert.equal(g.ok, false);
      assert.match(g.stderr, /ui_gates = strict/);
    } else {
      assert.equal(g.ok, true);
      assert.match(g.stderr, /⚠ phase 5 has screens and its UI steps are open/);
    }
    gold(`# finishGates ui_gates=${JSON.stringify(conf)}\nok=${g.ok}\nstderr:\n${g.stderr}`);
  }
});

// ── stack, add-ons, scaffolding ─────────────────────────────────────────────

test('uiStack', () => {
  const { r } = proj();
  same('empty', () => U.uiStack(r));
  write(`${r}/package.json`, '{"dependencies":{"react":"1"}}');
  same('react', () => U.uiStack(r));
  write(`${r}/apps/web/package.json`, '{"devDependencies":{"tailwindcss":"3"}}');
  same('+tailwind in apps', () => U.uiStack(r));
  write(`${r}/packages/ui/components.json`, '{}');
  same('+shadcn in packages', () => U.uiStack(r));
  assert.equal(U.uiStack(r), 'react shadcn tailwind');
  write(`${r}/package.json`, '{"dependencies":{"react-dom":"1","tailwindcss-animate":"1"}}');
  write(`${r}/apps/web/package.json`, '{}');
  same('substring words do not count', () => U.uiStack(r));
  write(`${r}/components.json`, '{}');
  same('root components.json', () => U.uiStack(r));
});

test('uiAddonPresent', () => {
  const { r } = proj();
  const home = tmp();
  const env: Env = { HOME: home };
  for (const addon of ['impeccable', 'shadcn-mcp', 'other']) {
    sameRc(`none ${addon}`, () => U.uiAddonPresent(r, addon), env);
  }
  mkdirSync(`${home}/.agents/skills/impeccable`, { recursive: true });
  sameRc('impeccable in ~/.agents', () => U.uiAddonPresent(r, 'impeccable'), env);
  assert.equal(withEnv(env, () => U.uiAddonPresent(r, 'impeccable')), true);
  const { r: r2 } = proj();
  mkdirSync(`${r2}/.claude/skills`, { recursive: true });
  symlinkSync('/nonexistent', `${r2}/.claude/skills/impeccable`);
  sameRc('broken symlink', () => U.uiAddonPresent(r2, 'impeccable'), { HOME: tmp() });
  write(`${r2}/.mcp.json`, '{"mcpServers":{"shadcn":{}}}');
  sameRc('shadcn in .mcp.json', () => U.uiAddonPresent(r2, 'shadcn-mcp'), { HOME: tmp() });
  assert.equal(withEnv({ HOME: tmp() }, () => U.uiAddonPresent(r2, 'shadcn-mcp')), true);
  const { r: r3 } = proj();
  const h3 = tmp();
  write(`${h3}/.codex/config.toml`, '[mcp_servers.shadcn]\n');
  sameRc('shadcn in codex config', () => U.uiAddonPresent(r3, 'shadcn-mcp'), { HOME: h3 });
  write(`${h3}/.codex/config.toml`, 'nothing\n');
  sameRc('no shadcn', () => U.uiAddonPresent(r3, 'shadcn-mcp'), { HOME: h3 });
});

test('uiPlaywrightMcp', () => {
  const { r } = proj();
  const home = tmp();
  const pw = (): boolean => withEnv({ HOME: home }, () => U.uiPlaywrightMcp(r, r));
  assert.equal(pw(), false, 'nothing');
  write(`${home}/.claude.json`, JSON.stringify({ projects: { '/elsewhere': { mcpServers: { playwright: {} } } } }));
  assert.equal(pw(), false, "another project's server does not count");
  write(`${home}/.claude.json`, JSON.stringify({ projects: { [r]: { mcpServers: { pw: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] } } } } }));
  assert.equal(pw(), true, "this project's server (found by its package)");
  write(`${home}/.claude.json`, JSON.stringify({ mcpServers: { playwright: {} } }));
  assert.equal(pw(), true, 'a user-wide server');
  write(`${home}/.claude.json`, 'not json');
  assert.equal(pw(), false, 'a broken ~/.claude.json');
  write(`${r}/.mcp.json`, '{"mcpServers":{"playwright":{"command":"npx"}}}');
  assert.equal(pw(), true, "the repo's .mcp.json");
});

test('uiPlaywrightMcp — codex: the server names of $CODEX_HOME/config.toml', () => {
  const { r } = proj();
  const home = tmp();
  const ch = tmp();
  const cx = (env: Record<string, string | undefined>): boolean => withEnv(env, () => U.uiPlaywrightMcp(r, r, 'codex'));
  // Claude's server does not count for Codex
  write(`${r}/.mcp.json`, '{"mcpServers":{"playwright":{"command":"npx"}}}');
  assert.equal(cx({ HOME: home, CODEX_HOME: ch }), false, 'no config.toml');
  write(`${ch}/config.toml`, '[mcp_servers.github]\ncommand = "npx"\nargs = ["@playwright/mcp"]\n');
  assert.equal(cx({ HOME: home, CODEX_HOME: ch }), false, 'only the names are read, not the values');
  write(`${ch}/config.toml`, '[mcp_servers.playwright]\ncommand = "npx"\n');
  assert.equal(cx({ HOME: home, CODEX_HOME: ch }), true, 'a server named playwright');
  write(`${home}/.codex/config.toml`, '[mcp_servers]\nmy-playwright = { command = "npx" }\n');
  assert.equal(cx({ HOME: home, CODEX_HOME: undefined }), true, 'default ~/.codex when CODEX_HOME is unset');
  assert.equal(withEnv({ HOME: home }, () => U.uiPlaywrightMcp(r, r, 'custom')), false, 'another agent: false');
});

test('uiScaffoldDesign / uiLayoutTemplate — the files written, never overwrite', () => {
  // design
  const a = proj().r;
  const c = proj().r;
  U.uiScaffoldDesign(a);
  gold(`# scaffolded DESIGN.md\n${readFileSync(`${a}/.planning/design/DESIGN.md`, 'utf8')}`);
  assert.equal(existsSync(`${a}/.planning/design/refs/.gitkeep`), true);
  assert.equal(readFileSync(`${a}/.planning/design/refs/.gitkeep`, 'utf8'), '');
  // never overwrites (a filled file, a kept .gitkeep)
  writeFileSync(`${a}/.planning/design/DESIGN.md`, 'mine\n');
  writeFileSync(`${a}/.planning/design/refs/.gitkeep`, 'keep\n');
  U.uiScaffoldDesign(a);
  assert.equal(readFileSync(`${a}/.planning/design/DESIGN.md`, 'utf8'), 'mine\n');
  assert.equal(readFileSync(`${a}/.planning/design/refs/.gitkeep`, 'utf8'), 'keep\n');
  // the scaffolded file is a stub (its first open step: no style chosen) and its R-lines are the defaults
  const d = proj().r;
  U.uiScaffoldDesign(d);
  assert.equal(U.uiDesignState(d), 'nostyle');
  assert.ok(readFileSync(`${d}/.planning/design/DESIGN.md`, 'utf8').includes(U.UI_STUB));
  assert.deepEqual(U.uiRules(d), U.UI_RULES.split('\n'));
  assert.deepEqual(U.uxRules(d), U.UX_RULES.split('\n'));
  // layout template
  const t = tmp();
  for (const n of ['5', '07', '7.1']) {
    const fa = `${t}/a-${n}.md`;
    const fb = `${t}/b-${n}.md`;
    U.uiLayoutTemplate(fa, n);
    gold(`# layout template ${n}\n${readFileSync(fa, 'utf8')}`);
  }
  writeFileSync(`${t}/mine.md`, 'mine\n');
  U.uiLayoutTemplate(`${t}/mine.md`, '5');
  assert.equal(readFileSync(`${t}/mine.md`, 'utf8'), 'mine\n');
  // a scaffolded template is read as nosketch by the state machine
  const { r, pd } = proj();
  U.uiLayoutTemplate(`${pd}/05-LAYOUT.md`, '5');
  same('template state', () => U.uiLayoutState(r, pd, '05'));
  assert.equal(U.uiLayoutState(r, pd, '05'), 'nouser');
  // its commented example is no task
  assert.deepEqual(U.uiTasks(`${pd}/05-LAYOUT.md`), { signin: null, tasks: [], none: '', problems: [] });
  chmodSync(`${pd}/05-LAYOUT.md`, 0o644);
});

test('uiTasks — the jobs in a LAYOUT: sign in, tasks, problems', () => {
  const t = tmp();
  const f = `${t}/L.md`;
  const show = (label: string, text: string): U.Tasks => {
    write(f, text);
    same(label, () => JSON.stringify(U.uiTasks(f), null, 1));
    return U.uiTasks(f);
  };
  assert.deepEqual(U.uiTasks(`${t}/none.md`), { signin: null, tasks: [], none: '', problems: [] });
  const full = show(
    'sign in + two tasks',
    'user: x\n\n## Sign in\n\nstart: /login\n- fill: Email = {env:UI_USER}\n- click: Sign in\n- see: Today\n\n## Tasks\n\nfree text is fine\n\n### T1: Book a visit\nstart: /visits\nbudget: 3\nat: 1440, 375\n- click: New visit\n- fill: Patient = Ada = B\n- Click: Save\n- see: Visit booked\n\n### T2: Name missing\nstart: /visits\nbudget: 2\n- click: New visit\n- press: Enter\n\n## Notes\n\n### T9: not a task here\n- click: ignored\n',
  );
  assert.deepEqual(full.problems, []);
  assert.equal(full.tasks.length, 2);
  assert.deepEqual(full.tasks[0]?.at, [375, 1440]);
  assert.deepEqual(full.tasks[1]?.at, U.TASK_WIDTHS);
  assert.equal(U.taskActions(full.tasks[0] as U.TaskDef), 3);
  assert.equal(full.signin?.start, '/login');
  show('CRLF reads the same', 'user: x\r\n## Tasks\r\n### T1: A\r\nstart: /\r\nbudget: 1\r\n- click: Go\r\n');
  const bad = show(
    'every problem',
    '## Sign in\n- see: Today\n## Sign in\n\n## Tasks\n### Book\n### T1: \n### T1: A\n- tap: x\n- fill: nothing\n- click:\nbudget: zero\nat: 500\n### T1: Twice\nstart: visits\nbudget: 0\n- see: only\n### T2: No budget\nstart: /\n- click: Go\n',
  );
  assert.ok(bad.problems.length >= 10);
  assert.equal(show('tasks: none with a reason', 'tasks: none a page to read\n').none, 'a page to read');
  assert.equal(show('tasks: none without one', 'tasks: none\n').problems.length, 1);
  // text around a comment on the same line still counts; a sub-heading inside ## Sign in changes nothing
  const mixed = show('a comment beside a step, a heading inside Sign in', '## Sign in\nstart: /login\n### The form\n- click: Sign in <!-- the green one -->\n\n## Tasks\n### T1: A\nstart: /\nbudget: 2\n- click: Save <!-- note -->\n<!-- one -->- click: Go <!-- two\n- click: still a comment\n-->- see: Done\n');
  assert.deepEqual(mixed.problems, []);
  assert.deepEqual(mixed.signin?.steps, [{ verb: 'click', arg: 'Sign in' }]);
  assert.deepEqual(mixed.tasks[0]?.steps, [{ verb: 'click', arg: 'Save' }, { verb: 'click', arg: 'Go' }, { verb: 'see', arg: 'Done' }]);
  assert.equal(show('inside a comment nothing counts', '<!-- tasks: none x -->\n<!--\n## Tasks\n### T1: A\n-->\n## Tasks\n<!-- ### T2: B -->\n').tasks.length, 0);
});

test('constants', () => {
  gold(`${U.UI_STUB}\n${U.UI_WIDTHS}\n${U.UI_RULES}`);
  gold(`${U.UX_RULES}\n${U.TASK_VERBS.join(' ')}\n${U.TASK_WIDTHS.join(' ')}`);
});

// ── a big look: its ok lines go to <P>-UI-LOOK-ok.md (docs/plan-big-phases.md, "Size guards") ─────────
const RULES10 = 'R1 R2 R3 R4 R5 R6 R7 R8 R9 R10'.split(' ');
/** a complete look of the fixture check, over 1 KiB; `edit` changes it before it is written */
function bigLook(conf = 'planning_max_kib = 1\n', edit: (t: string) => string = (t) => t): { r: string; pd: string; look: string; side: string } {
  const { r, pd } = proj(conf);
  fixCheck(pd, '05');
  let t = '---\ncapture: cap1\n---\n\n# Phase 5 UI look\n';
  for (const [page, shot] of [['/', 'home'], ['/cart', 'cart']]) {
    t += `\n## ${page} at 375px\n\npicture: 05-SHOTS/${shot}.png\n\n`;
    for (const id of RULES10) t += `- ${id}: ok — ${id} of ${page}: the words in the picture stand clear of each other\n`;
  }
  t += '- Q1: n/a — the box scrolls\n  asks (C2): possible clipped text in 1 element(s): div.box "long"\n';
  const look = `${pd}/05-UI-LOOK.md`;
  write(look, edit(t));
  commitAll(r, 'look');
  return { r, pd, look, side: `${pd}/05-UI-LOOK-ok.md` };
}
const said = (r: string, pd: string): unknown => ({
  state: U.uiLookState(r, pd, '05'), gate: U.uiGate(r, pd, '05'), answers: U.uiLookAnswers(`${pd}/05-UI-LOOK.md`).sort(), repeat: U.uiLookRepeat(`${pd}/05-UI-LOOK.md`),
});
const count = (t: string): Map<string, number> => t.split('\n').reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>());

test('a big look: the ok lines move word for word, and every reader answers as before', () => {
  const { r, pd, look, side } = bigLook(undefined, (t) => t.replace('- R2: ok — R2 of /:', '- R2: bad — R2 of /:').replace('- R3: ok — R3 of /:', '- R3: fixed — R3 of /:'));
  const old = readFileSync(look, 'utf8');
  const before = said(r, pd);
  assert.equal(splitLook(r, look).moved, 18);
  assert.deepEqual(said(r, pd), before);
  const main = readFileSync(look, 'utf8'), moved = readFileSync(side, 'utf8');
  assert.match(main, /^ok-file: [0-9a-f]{64}$/m);
  assert.match(main, /^ok-lines: 18$/m);
  assert.match(main, /05-UI-LOOK-ok\.md/);
  assert.equal(/^- [RQE]\d+: ok /m.test(main), false);
  for (const l of [/^- R2: bad /m, /^- R3: fixed /m, /^- Q1: n\/a /m, /^## \/cart at 375px$/m]) assert.match(main, l);
  const now = count(`${main}\n${moved}`);
  for (const [l, n] of count(old)) assert.ok((now.get(l) ?? 0) >= n, `the line is kept: ${l}`);
  // once: a split look is left as it is
  assert.equal(splitLook(r, look).moved, 0);
  assert.equal(readFileSync(look, 'utf8'), main);
  // a line written in the look counts over the moved one
  write(look, main.replace('## /cart at 375px\n', '## /cart at 375px\n\n- R1: bad — the title is cut off\n'));
  assert.equal(U.uiLookState(r, pd, '05'), 'bad');
});

test('a big look: a missing or changed side file is never a pass', () => {
  const { r, pd, look, side } = bigLook();
  splitLook(r, look);
  assert.equal(U.uiLookState(r, pd, '05'), 'complete');
  const kept = readFileSync(side, 'utf8');
  for (const t of [kept.replace('- R1: ok', '- R1: fixed'), null]) {
    if (t === null) rmSync(side);
    else write(side, t);
    assert.equal(U.uiLookState(r, pd, '05'), 'lost');
    const gate = U.uiGate(r, pd, '05');
    assert.match(gate, /^ui-look\|lost\|05-UI-LOOK-ok\.md is missing or was changed/);
    assert.match(gate, /git log -- |gsdt-ui look 5/);
  }
  write(side, kept.replace(/\n/g, '\r\n')); // a checkout on Windows: the same file
  assert.equal(U.uiLookState(r, pd, '05'), 'complete');
});

test('a big look: what stays in it', () => {
  // under the limit, or with size guards off: the file is as it was
  for (const conf of ['', 'planning_max_kib = 1\nplanning_size = off\n']) {
    const { r, look, side } = bigLook(conf);
    const old = readFileSync(look, 'utf8');
    assert.equal(splitLook(r, look).moved, 0);
    assert.equal(readFileSync(look, 'utf8'), old);
    assert.equal(existsSync(side), false);
  }
  // the owner's word on a rule, also as an older answer: no line of that rule moves (the foreman reads the look alone)
  const owned = bigLook(undefined, (t) => t.replace('- R2: ok — R2 of /:', '- R2: bad — R2 of /: cut; owner: Sam: leave it, was:').replace('- R4: ok — R4 of /cart: the words in the picture stand clear of each other\n', '$&  was: bad — cut; owner: Sam: leave it\n'));
  assert.equal(splitLook(owned.r, owned.look).moved, 16);
  assert.equal([...readFileSync(owned.look, 'utf8').matchAll(/^- R[24]: ok /gm)].length, 3);
  // two answers to one line: neither moves, the later one must go on counting
  const twice = bigLook(undefined, (t) => t.replace('- R5: ok — R5 of /:', '- R5: bad — R5 of /: cut\n- R5: ok — R5 of /:'));
  splitLook(twice.r, twice.look);
  assert.match(readFileSync(twice.look, 'utf8'), /^- R5: bad — R5 of \/: cut\n- R5: ok — R5 of \/:/m);
  assert.equal(U.uiLookState(twice.r, twice.pd, '05'), 'complete');
  // a side file that git does not hold as it is: nothing is written over it
  const mine = bigLook();
  write(mine.side, 'my note\n');
  const got = splitLook(mine.r, mine.look);
  assert.equal(got.moved, 0);
  assert.match(got.why, /commit/);
  assert.equal(readFileSync(mine.side, 'utf8'), 'my note\n');
});

test('a big look: nothing is lost when a write, a read or an old field goes wrong', () => {
  // each file is put in place whole: a write that stops half way leaves the old one (a second name of the file shows it)
  const a = bigLook();
  const old = readFileSync(a.look, 'utf8');
  linkSync(a.look, `${a.look}.same`);
  assert.equal(splitLook(a.r, a.look).moved, 20);
  assert.equal(readFileSync(`${a.look}.same`, 'utf8'), old);
  // a side file that is there and cannot be read (here: a folder) is not "none yet"
  const b = bigLook();
  mkdirSync(b.side);
  assert.match(splitLook(b.r, b.look).why, /cannot be read/);
  // a field of the split that is there already, empty: two of them would answer for each other
  const c = bigLook(undefined, (t) => t.replace('capture: cap1\n', 'capture: cap1\nok-file:\n'));
  assert.equal(splitLook(c.r, c.look).moved, 0);
  assert.equal(U.uiLookState(c.r, c.pd, '05'), 'complete');
  // …nor one in a second block of fields, which the reader finds as well
  const e = bigLook(undefined, (t) => t.replace('---\n\n# Phase', '---\n---\nok-file: x\n---\n\n# Phase'));
  const was = said(e.r, e.pd);
  assert.equal(splitLook(e.r, e.look).moved, 0);
  assert.deepEqual(said(e.r, e.pd), was);
  // a changed side file is said first, whatever else its change means
  const d = bigLook(undefined, (t) => t.replace('- Q1: n/a — the box scrolls', '- Q1: ok — the box scrolls'));
  splitLook(d.r, d.look);
  assert.match(readFileSync(d.side, 'utf8'), /^- Q1: ok /m);
  write(d.side, readFileSync(d.side, 'utf8').replace('- Q1: ok — the box scrolls', '- Q1: bad — clipped; owner: Sam: accepted').replace(/^ {2}asks \(C2\).*\n/m, ''));
  assert.equal(U.uiLookState(d.r, d.pd, '05'), 'lost');
});

test('a big look: written again after the split (new pictures), it counts only its own lines, and splits again', () => {
  const { r, pd, look, side } = bigLook();
  const first = readFileSync(look, 'utf8');
  assert.equal(splitLook(r, look).moved, 20);
  commitAll(r, 'split');
  // the next round: a whole new look, one line of it bad; the old side file still lies there
  const next = first.replaceAll('stand clear of each other', 'are easy to read now').replace('- R7: ok — R7 of /cart:', '- R7: bad — R7 of /cart:');
  write(look, next);
  const before = said(r, pd) as { state: string; answers: string[] };
  assert.equal(before.state, 'bad');
  assert.equal(before.answers.length, 21, 'nothing is taken from the old side file');
  assert.equal(splitLook(r, look).moved, 19);
  assert.deepEqual(said(r, pd), before);
  assert.match(readFileSync(look, 'utf8'), /^ok-lines: 19$/m);
  assert.equal(/stand clear of each other/.test(readFileSync(side, 'utf8')), false, 'the side file holds this round only');
  // a line still open is not complete, with the side file of the round before or without
  write(look, first.replace(/^- R1: ok — R1 of \/:.*$/m, '- R1:'));
  assert.equal(U.uiLookState(r, pd, '05'), 'open');
});

test('what a plan changes in the agreed screens: the screen counts, only the number of the task does not', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'changes-'));
  const of = (table: string): string => { writeFileSync(path.join(d, '01-01-PLAN.md'), `---\nui_deviation_from: ${'a'.repeat(64)}\n---\n\n## Changes to the agreed screens\n\n${table}\n`); return U.uiPlanChangesDigest(d, '01'); };
  assert.notEqual(of('| Screen | Agreed | This plan |\n|---|---|---|\n| Profile | at once | asks |'), of('| Screen | Agreed | This plan |\n|---|---|---|\n| Billing | at once | asks |'));
  assert.equal(of('| Task | Agreed | This plan |\n|---|---|---|\n| 1 | at once | asks |'), of('| Task | Agreed | This plan |\n|---|---|---|\n| 2 | at once | asks |'));
  assert.notEqual(of('| Task | Agreed | This plan |\n|---|---|---|\n| Edit Profile | at once | asks |'), of('| Task | Agreed | This plan |\n|---|---|---|\n| Edit Billing | at once | asks |'), 'words there are no number');
  rmSync(d, { recursive: true });
});

// ── one file for each page of the UI-SPEC (src/ui-pages.ts) ─────────────────
const SPEC_PAGES = [
  '---', 'phase: 5', '---', '# UI spec', '', '## Color', '- one accent', '',
  '## Page: /groups/', '### Top to bottom', '```md', '## Not a page', '## Not a heading', '```', 'the list', '',
  '## Spacing', '- 8px', '',
  '## Page: `/rooms/:id` — one room', 'the room', '',
  '# Appendix', 'for all', '## Page: /groups', 'and the empty state',
].join('\n'); // no line end at the end
const cutOf = (s: string): PageCut => { const c = cutSpec(s, '05'); assert.ok(typeof c !== 'string', `${c}`); return c; };
const ROOMS = `page-rooms-id.${domainHash('/rooms/:id').slice(0, 6)}.md`;

test('ui pages: cut and join', () => {
  const cut = cutOf(SPEC_PAGES);
  assert.deepEqual(cut.files.map((f) => f.name), ['shared.md', 'page-groups.md', ROOMS]);
  assert.deepEqual(cut.pages.map((x) => [x.path, x.name]), [['/groups/', 'page-groups.md'], ['/rooms/:id', ROOMS]]);
  const [shared, groups, rooms] = cut.files.map((f) => f.text) as [string, string, string];
  assert.match(shared, /^<!-- gsdt-ui pages: spec [0-9a-f]{64} part [0-9a-f]{64} -->\n/);
  assert.equal(shared.split(' ')[4], domainHash(SPEC_PAGES), 'line 1 holds the spec hash');
  assert.match(shared, /<!-- spec lines 1-8 -->\n---\nphase: 5/);
  assert.match(shared, /<!-- spec lines 17-19 -->\n## Spacing/);
  assert.match(shared, /- page-groups\.md: \/groups\/\n- page-rooms-id\.[0-9a-f]{6}\.md: \/rooms\/:id\n$/, 'shared ends with the other pages');
  assert.ok(groups.includes('<!-- spec lines 9-16 -->\n## Page: /groups/\n### Top to bottom\n```md\n## Not a page'), 'a heading in a code fence is text');
  assert.match(groups, /<!-- spec lines 25-26, the last without a line end -->\n## Page: \/groups\nand the empty state\n$/, 'two headings of one page: one file');
  assert.match(rooms, /the room/);
  assert.ok(!rooms.includes('Appendix'), '# ends a page');
  assert.equal(joinCut(cut.files), SPEC_PAGES);
  const crlf = SPEC_PAGES.replace(/\n/g, '\r\n') + '\r\n';
  assert.equal(joinCut(cutOf(crlf).files), crlf, 'CRLF');
  assert.ok(cutOf(crlf).files[1]!.text.includes('## Page: /groups/\r\n'));
});

test('ui pages: a file name comes from the path of its page alone', () => {
  for (const s of ['', '# s\n## Color\n', '### Page: /a\n']) assert.match(cutSpec(s, '05') as string, /no "## Page: \/path" heading/, s);
  const long = `/${'a'.repeat(70)}`;
  const paths = ['/', '/a', '/a/b', '/ab', '/a-b', '/a.b', '/a//b', '/A/b', '/a-b-662b7b', '/home', '/Home', '/path', '/...', '/é', '/ü', long, `${long}b`, `${long}/`.slice(0, 62), '/stock', '/stock?tab=sale', '/stock#sale'];
  const name = (p: string): string => cutOf(`## Page: ${p}\n`).files[1]!.name;
  const all = paths.map(name);
  assert.equal(new Set(all.map((n) => n.toLowerCase())).size, paths.length, all.join(' '));
  assert.deepEqual(['/', '/a', '/a/b', '/path'].map(name), ['page-home.md', 'page-a.md', 'page-a-b.md', 'page-path.md']);
  for (const p of ['/a-b', '/A/b', '/home', '/a-b-662b7b', long]) assert.match(name(p), /^page-[a-z0-9-]{1,60}\.[0-9a-f]{6}\.md$/, p);
  // another page never renames one
  const some = '## Page: /a/b\none\n## Page: /a-b\ntwo\n## Page: /stock\nthree\n', more = `${some}## Page: /a-b-662b7b\nfour\n`;
  assert.deepEqual(cutOf(more).pages.slice(0, 3), cutOf(some).pages);
  assert.equal(joinCut(cutOf(more).files), more);
});

test('ui pages: a spec with something doubtful in it is not cut, and the reason is one line with its place', () => {
  const page = '## Page: /a\none\n';
  for (const [why, s, line] of [
    ['a page in a comment', `<!-- an example:\n## Page: /demo\n-->\n${page}`, 2],
    ['a page in a fence', `${page}\`\`\`md\n## Page: /demo\n\`\`\`\n`, 4],
    ['a page in a list', `${page}- ## Page: /demo\n`, 3],
    ['a page in a list, under it', `${page}- one\n\n  ## Page: /demo\n`, 5],
    ['a page in a quote', `${page}> ## Page: /demo\n`, 3],
    ['a page in the words of a line', `${page}write \`## Page: /demo\` there\n`, 3],
    ['a page with no path', `${page}## Page: settings\n`, 3],
    ['a fence that a list item opens', `${page}- \`\`\`md\n  x\n  \`\`\`\n`, 3],
    ['a fence of a list that ends with it', `${page}  \`\`\`\n# Appendix\n  \`\`\`\n`, 4],
    ['a fence that ends with other spaces', `${page}\`\`\`\n    \`\`\`\n\`\`\`\n`, 4],
    ['a heading with spaces before it', `${page}   ## Accessibility\nbig buttons\n`, 3],
    ['the same after a line of stars', `## Page: /stock\nx\n\n* * *\n\n  ## Accessibility\nAlways trap focus.\n\n${page}`, 6],
    ['a heading in a comment', `${page}one <!-- x\n## Accessibility\n-->\n`, 4],
    ['a heading that is a line under a text', `${page}Accessibility\n---\nbig buttons\n`, 4],
    ['git\'s marks', `${page}<<<<<<< a\none\n=======\ntwo\n>>>>>>> b\n`, 5],
    ['a fence that is never closed', `${page}\`\`\`\nx\n`, 0],
    ['a comment that is never closed', `${page}<!-- x\n`, 0],
    ['no UTF-8', `${page}\uFFFD\n`, 0],
  ] as [string, string, number][]) {
    const said = cutSpec(s, '05');
    assert.ok(typeof said === 'string', why);
    assert.doesNotMatch(said, /no "## Page: \/path" heading|\n/, why);
    if (line > 0) assert.match(said, new RegExp(`^line ${line}:`), why);
  }
  // no doubt: the front matter, a fence at any depth that ends as it began, one-line comments, arrows, rules between two parts
  const s = `---\nphase: 5\n---\n<!-- one line -->\n${page}- do:\n    \`\`\`sh\n    # a comment\n    \`\`\`\na --> b\n\n---\n\n| a |\n|---|\n\n## Page: /b\ntwo\n<!-- some\nmore -->\n#5 is no heading\n`;
  assert.deepEqual(cutOf(s).pages.map((x) => x.path), ['/a', '/b']);
  assert.equal(joinCut(cutOf(s).files), s);
});

test('ui pages: two pages that would have one file name: no cut', () => {
  // the names hold a part of a hash: look for two paths that meet
  const seen = new Map<string, string>();
  for (let i = 0; ; i++) {
    const p = `/${[...i.toString(2).padStart(17, '0')].map((x) => (x === '0' ? 'a-' : 'a_')).join('')}a`, n = cutOf(`## Page: ${p}\n`).files[1]!.name, was = seen.get(n);
    seen.set(n, p);
    if (was === undefined) continue;
    const said = cutSpec(`## Page: ${was}\n## Page: ${p}\n`, '05');
    assert.ok(typeof said === 'string' && said.includes(was) && said.includes(p));
    break;
  }
});

test('ui pages: a part that a person changed is told from a cut', () => {
  const text = cutOf(SPEC_PAGES).files[1]!.text;
  assert.equal(isCut(text), true);
  assert.equal(isCut(text.replace(/\n/g, '\r\n')), true, 'a CRLF checkout is no change');
  assert.equal(isCut(text + 'mine\n'), false);
  assert.equal(isCut('# mine\n'), false);
});

test('ui pages: when the files are cut again, and which lines of a plan name one that is not there', () => {
  const { pd } = proj(), here = path.basename(pd), at = `@.planning/phases/${here}/05-ui`, kind = (): string => uiPagesProblem(pd, '05')?.kind ?? '';
  const cut = (s: string): void => { for (const f of cutOf(s).files) write(`${pd}/05-ui/${f.name}`, f.text); };
  assert.deepEqual(pageFiles(cutOf(SPEC_PAGES), []), ['shared.md']);
  assert.deepEqual(pageFiles(cutOf(SPEC_PAGES), ['/rooms/:id/', '/groups']), ['shared.md', ROOMS, 'page-groups.md']);
  assert.equal(pageFiles(cutOf(SPEC_PAGES), ['/groups', '/new']), null, 'a page with no heading: only the whole will do');
  assert.equal(kind(), '', 'no spec');
  write(`${pd}/05-UI-SPEC.md`, '## Color\n');
  assert.equal(kind(), '', 'no page heading: nothing changes');
  write(`${pd}/05-LAYOUT.md`, 'pages: /groups, /new\n');
  write(`${pd}/05-UI-SPEC.md`, SPEC_PAGES);
  assert.equal(kind(), 'cut', 'before the plan: they are there for it');
  assert.match(uiPagesProblem(pd, '05')!.why, /shared\.md, page-groups\.md, page-rooms-id/);
  cut(SPEC_PAGES);
  write(`${pd}/05-ui/page-groups.mine.md`, 'words\n');
  assert.equal(kind(), '', 'a page of the layout with no heading stops nothing; the kept words are no page file');
  rmSync(`${pd}/05-ui`, { recursive: true });
  write(`${pd}/05-01-PLAN.md`, `@.planning/phases/${here}/05-UI-SPEC.md\n`);
  assert.equal(kind(), '', 'a plan that reads the whole spec, as one from before this');
  write(`${pd}/05-01-PLAN.md`, 'look at 05-ui/page-groups.md\n');
  assert.equal(kind(), 'cut', 'who reads them gets new ones, however the plan says it');
  cut(SPEC_PAGES);
  write(`${pd}/05-01-PLAN.md`, `${at}/shared.md\n${at}/page-groups.md\nnot 05-ui/page-gone.md, nor /x/05-ui/page-old.md\n`);
  assert.equal(kind(), '', 'words are no line of code');
  for (const x of [`${at}/page-gone.md`, '@.planning/phases/05-typo/05-ui/page-groups.md', `${at}/../05-ui/page-groups.md`]) {
    write(`${pd}/05-01-PLAN.md`, `${at}/shared.md\n${x}\n`);
    assert.equal(kind(), 'plan', x);
    assert.ok(uiPagesProblem(pd, '05')!.why.includes(x.slice(1)));
  }
  // the build: a plan that ran reads nothing any more, one that is left does
  write(`${pd}/05-99-SUMMARY.md`, '');
  write(`${pd}/04-01-PLAN.md`, 'x\n');
  write(`${pd}/04-01-SUMMARY.md`, '');
  assert.equal(kind(), 'plan', 'a summary of no plan, a plan of another phase');
  write(`${pd}/05-UI-SPEC.md`, `${SPEC_PAGES}\nmore`);
  assert.equal(kind(), 'cut');
  write(`${pd}/05-01-SUMMARY.md`, '');
  assert.equal(kind(), '');
  write(`${pd}/05-02-PLAN.md`, `${at}/shared.md\n`);
  assert.equal(kind(), 'cut', 'old files before the next plan is built');
  // the spec is not cut any more: its files go, and the plan that reads them is told
  write(`${pd}/05-UI-SPEC.md`, `${SPEC_PAGES}\n  ## x\n`);
  assert.equal(kind(), 'cut');
  rmSync(`${pd}/05-ui`, { recursive: true });
  assert.equal(kind(), 'plan');
  // a folder with letters of its own
  const pd2 = path.join(path.dirname(pd), '05-überblick');
  write(`${pd2}/05-UI-SPEC.md`, SPEC_PAGES);
  for (const f of cutOf(SPEC_PAGES).files) write(`${pd2}/05-ui/${f.name}`, f.text);
  write(`${pd2}/05-01-PLAN.md`, '@.planning/phases/05-überblick/05-ui/page-groups.md\n');
  assert.equal(uiPagesProblem(pd2, '05'), null);
});
