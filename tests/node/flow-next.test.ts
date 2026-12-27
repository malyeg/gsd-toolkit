// The /gsdt-flow step engine (gsdt-flow-next) walks the agreed order.
// Port of tests/test-flow-next.sh. Run: node --test tests/node/flow-next.test.ts
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { uiCodeState } from '../../src/ui.ts';
import { domainHash } from '../../src/domain.ts';
import {
  PKG, count, env, git, gitAt, gsdt, lf, lines, read, run, tmp, touch, vals, write,
} from './g1-helpers.ts';
import type { Run } from './g1-helpers.ts';
import { uiFixAccept, uiFixApproval, uiFixCheck, uiFixLook } from './ui-fixture.ts';

const REPO = tmp('r');
const PD = path.join(REPO, '.planning', 'phases', '07-thing');
mkdirSync(PD, { recursive: true });
// the phase's requirements: without a SPEC (or a roadmap section) the owner test has nothing to test against
write(path.join(PD, '07-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
git(REPO, 'init', '-q', '-b', 'develop');
git(REPO, 'commit', '-q', '--allow-empty', '-m', 'init');
git(REPO, 'checkout', '-q', '-b', 'phase-7-thing');

const gcommit = (date: string, msg: string): void => {
  git(REPO, 'add', '-A');
  gitAt(REPO, date, 'commit', '-q', '-m', msg, '--allow-empty');
};
const gcommitIn = (repo: string, date: string): void => {
  git(repo, 'add', '-A');
  gitAt(repo, date, 'commit', '-q', '-m', 'step', '--allow-empty');
};
/** GSD_TRACKER for the next runs (the bash suite exports it part-way and unsets it later). */
let TRACKER: string | undefined;
const nx = (phase: string, repo: string, ...args: string[]): Run =>
  gsdt('flow-next', [phase, '--repo', repo, ...args], { env: { GSD_TRACKER: TRACKER } });
const out = (phase: string, repo: string, ...args: string[]): string => nx(phase, repo, ...args).stdout;
const join = (a: string[]): string => a.join('\n');
const step = (...args: string[]): string => join(vals(out('7', REPO, ...args), 'step'));
const fm = (name: string, status: string, extra = ''): void => {
  write(path.join(PD, `07-${name}`), `---\nstatus: ${status}\n${extra}\n---\n`);
};
const rm = (...fs: string[]): void => {
  for (const f of fs) rmSync(f, { force: true });
};
/** `sed -i 's/…/…/'` per line. */
function edit(file: string, fn: (l: string) => string | null): void {
  const t = lf(readFileSync(file, 'utf8'));
  const ls = t.split('\n');
  const trail = ls[ls.length - 1] === '' ? ls.pop() !== undefined : false;
  const o = ls.map(fn).filter((l): l is string => l !== null);
  writeFileSync(file, o.join('\n') + (trail ? '\n' : ''));
}

test('discuss stops only for owner choices and resolves routine defaults in both modes', () => {
  for (const flags of [[], ['--auto']]) {
    const result = JSON.parse(out('7', REPO, '--json', ...flags));
    assert.equal(result.run, '/gsd-discuss-phase 7');
    assert.match(result.stop, /only .*unresolved business or domain/);
    assert.match(result.note, /routine .*without asking/);
    assert.match(result.note, /never auto-answer owner decisions/);
  }
});

test('walks the order as artifacts appear', () => {
  assert.equal(step(), 'discuss', 'an empty folder → discuss');
  assert.equal(count(out('7', REPO), /^then=/), 0, '…and discuss has no then=');
  TRACKER = 'clickup';
  assert.equal(step(), 'discuss', 'GSD_TRACKER set: still no ticket step (removed in 0.23.0)');
  assert.equal(count(out('7', REPO), /^then=/), 0, '…and no ticket then=');
  touch(path.join(PD, '07-TICKET.md'));
  assert.equal(step(), 'discuss', 'a TICKET.md from before changes nothing');
  touch(path.join(PD, '07-CONTEXT.md'));
  assert.equal(step(), 'ui-decision', 'discuss → ui-decision');
  assert.equal(step('--no-ui'), 'plan', 'ui-decision --no-ui → plan');
  assert.equal(step('--ui'), 'design-system', 'ui-decision --ui → design-system');
  assert.equal(count(out('7', REPO), /^then=gsdt-ui screens 7 yes\|no --by /m), 1, 'ui-decision: then= records the answer');
  assert.equal(count(out('7', REPO), /^stop=.*run gsdt-flow-next again \(no --ui or --no-ui needed then\)/m), 1, '…and stop= says so');
  // the answer is kept in <P>-SCREENS.md: a cleared session or a resumed one needs no flag
  assert.equal(gsdt('ui', ['screens', '7', 'no', '--repo', REPO, '--by', 'the user: no screens']).status, 0, 'gsdt-ui screens 7 no');
  assert.match(readFileSync(path.join(PD, '07-SCREENS.md'), 'utf8'), /^screens: no\nby: the user: no screens\ndate: /, '…writes screens:, by:, date:');
  assert.equal(step(), 'plan', 'SCREENS.md no, no flag → plan');
  assert.equal(step('--ui'), 'design-system', '…a flag still wins');
  assert.equal(gsdt('ui', ['screens', '7', 'yes', '--repo', REPO]).status, 0, 'gsdt-ui screens 7 yes (--by optional)');
  assert.equal(step(), 'design-system', 'SCREENS.md yes, no flag → design-system');
  assert.equal(step('--no-ui'), 'plan', '…a flag still wins');
  assert.equal(gsdt('ui', ['screens', '7', '--repo', REPO]).status, 64, 'gsdt-ui screens without yes|no → usage');
  rm(path.join(PD, '07-SCREENS.md'));
  touch(path.join(PD, '07-UI-SPEC.md'));
  assert.equal(step(), 'ui-agree', 'UI-SPEC → ui-agree (no flag needed): the user agrees the screens before the plan');
  assert.equal(count(out('7', REPO), /^stop=show the user the screens 07-UI-SPEC\.md describes .*never take a yes from memory$/m), 1, '…stop= shows the screens, waits for the yes');
  assert.equal(count(out('7', REPO), /^then=gsdt-ui agree 7 --by /m), 1, '…then= gsdt-ui agree');
  assert.equal(gsdt('ui', ['agree', '7', '--repo', REPO]).status, 64, 'gsdt-ui agree without --by → usage');
  assert.equal(gsdt('ui', ['agree', '7', '--repo', REPO, '--by', ' ']).status, 64, 'gsdt-ui agree --by " " → usage');
  assert.equal(gsdt('ui', ['agree', '7', '--repo', REPO, '--by', 'Ada: yes, go']).status, 0, 'gsdt-ui agree 7 --by');
  assert.match(readFileSync(path.join(PD, '07-UI-AGREED.md'), 'utf8'), /^spec: [0-9a-f]{64}\nby: Ada: yes, go\ndate: [0-9-]{10}\n/, '…writes spec:, by:, date:');
  assert.equal(step(), 'plan', 'agreed → plan');
  write(path.join(PD, '07-UI-SPEC.md'), '# changed\n');
  assert.equal(step(), 'ui-agree', 'UI-SPEC changed after the yes → ui-agree again');
  assert.equal(count(out('7', REPO), /^note=07-UI-SPEC\.md changed after the user agreed it: show what changed \(git diff /m), 1, '…the note says what changed');
  write(path.join(REPO, '.gitignore'), '*-UI-AGREED.md\n');
  assert.equal(gsdt('ui', ['agree', '7', '--repo', REPO, '--by', 'Ada: yes']).status, 1, 'a git-ignored record is refused');
  assert.equal(step(), 'ui-agree', '…and an ignored one counts for nothing');
  rm(path.join(REPO, '.gitignore'));
  assert.equal(gsdt('ui', ['agree', '7', '--repo', REPO, '--by', 'Ada: yes, the new one too']).status, 0, 'agree again');
  assert.equal(step(), 'plan', '…→ plan');
  const planrun = (...args: string[]): string => join(vals(out('7', REPO, ...args), 'run'));
  assert.equal(planrun(), '/gsd-plan-phase 7 --skip-research', 'plan: missing research and config defaults to lightweight planning');
  const cfg = path.join(REPO, '.planning', 'config.json');
  write(cfg, '{"workflow":{"research":false}}');
  assert.equal(planrun(), '/gsd-plan-phase 7 --skip-research', 'plan: workflow.research false → --skip-research');
  assert.equal(planrun('--research'), '/gsd-plan-phase 7 --skip-research', 'plan: research request respects disabled project setting');
  write(cfg, '{"workflow":{"research":true}}');
  assert.equal(planrun(), '/gsd-plan-phase 7 --skip-research', 'plan: workflow.research true still defaults to lightweight planning');
  assert.equal(planrun('--research'), '/gsd-plan-phase 7 --research', 'plan: research can be requested for the phase');
  write(cfg, 'not json');
  assert.equal(planrun(), '/gsd-plan-phase 7 --skip-research', 'plan: broken config defaults to lightweight planning');
  rm(cfg);
  write(path.join(PD, '07-RESEARCH.md'), '# Technical Research\n\nThe existing app can reuse its cart service.\n');
  assert.equal(planrun(), '/gsd-plan-phase 7', 'plan: completed research is reused by default');
  rm(path.join(PD, '07-RESEARCH.md'));
  assert.equal(count(out('7', REPO), /--auto/), 0, 'plan: never --auto (it would skip the review gate)');
  touch(path.join(PD, '07-01-PLAN.md'));
  touch(path.join(PD, '07-02-PLAN.md'));
  assert.equal(step(), 'review', 'plans → review');
  rm(path.join(PD, '07-UI-AGREED.md'));
  assert.equal(step(), 'review', 'a phase with plans is never held to ui-agree');
  assert.equal(count(out('7', REPO, '--all'), /^step=ui-agree/m), 0, '…not even in --all');
  assert.equal(count(out('7', REPO), /gsdt-codex-wait --wait-only/), 1, 'review note (codex): gsdt-codex-wait on a usage limit');
  write(path.join(PD, '07-REVIEWS.md'), '## Codex Review\n\nYou’ve hit your usage limit. Try again at Oct 11th, 2026 1:22 AM.\n');
  assert.equal(step(), 'review', 'REVIEWS whose Codex hit the limit → review again');
  assert.equal(count(out('7', REPO), /not a usable review \(Codex Review — usage limit hit\)/), 1, '…and the note says why');
  assert.equal(count(out('7', REPO, '--all'), /^step=replan/), 0, '…also with --all (no replan after it)');
  assert.equal(count(out('7', REPO), /delete it and run the review again/), 1, '…a short failed file: delete it');
  let big = '## Codex Review\n\n## Consensus Summary\n\n';
  for (let i = 1; i <= 40; i++) big += `line ${i}\n`;
  write(path.join(PD, '07-REVIEWS.md'), big);
  assert.equal(count(out('7', REPO), /open it and check before you delete it/), 1, 'a large rejected file → open it before any rerun');
  assert.equal(count(out('7', REPO), /delete it and run the review again/), 0, '…and no plain delete advice');
  write(path.join(PD, '07-REVIEWS.md'), '## Codex Review\n\n## 07-01\nfinding\n\n---\n\n## 07-02\nfinding\n\n---\n\n## Consensus Summary\n\nok\n');
  assert.equal(count(out('7', REPO), /^step=review$/), 0, '## plan sections in the review → not the review step');
  write(path.join(PD, '07-REVIEWS.md'), '## Codex Review\n\nfindings\n');
  assert.equal(step(), 'replan', 'REVIEWS uncommitted → replan');
  assert.equal(count(out('7', REPO), /^stop=before the replan the user sees the findings of 07-REVIEWS\.md, each checked against the plans .*never fold a finding in on trust$/m), 1, 'replan has a stop=: the findings are shown first');
  gcommit('2026-01-01T10:00:00', 'plans'); // plans + REVIEWS in one commit → counts as replanned
  assert.equal(step(), 'execute', 'REVIEWS + plans same commit → execute');
  write(path.join(PD, '07-REVIEWS.md'), 'x\n');
  assert.equal(step(), 'review', 'a hand-written REVIEWS with no reviewer section → review again');
  assert.equal(count(out('7', REPO), /no reviewer section/), 1, '…and the note says why');
  write(path.join(PD, '07-REVIEWS.md'), '## Codex Review\n\nx\n');
  gcommit('2026-01-01T11:00:00', 'review again');
  assert.equal(step(), 'replan', 'REVIEWS committed after plans → replan');
  writeFileSync(path.join(PD, '07-01-PLAN.md'), 'y\n', { flag: 'a' });
  gcommit('2026-01-01T12:00:00', 'replan');
  assert.equal(step(), 'execute', 'plan committed after REVIEWS → execute');
  const ready = readFileSync(path.join(PD, '07-01-PLAN.md'), 'utf8');
  write(path.join(PD, '07-01-PLAN.md'), `${ready}\n## Open: not ready to build\n\n- F4: an old name comes back\n`);
  assert.equal(step(), 'replan', 'a plan that says what is open is not ready → replan');
  assert.equal(count(out('7', REPO), /NOT ready to build.*an old name comes back/), 1, '…and the note names it');
  assert.equal(join(vals(out('7', REPO), 'run')), '/gsd-plan-phase 7 --reviews', 'who plans is as before');
  write(path.join(PD, '07-01-PLAN.md'), ready);
  touch(path.join(PD, '07-01-SUMMARY.md'));
  assert.equal(step(), 'execute', 'one summary short → execute');
  const kept = readFileSync(path.join(PD, '07-REVIEWS.md'), 'utf8');
  write(path.join(PD, '07-REVIEWS.md'), 'x\n');
  assert.equal(step(), 'execute', 'a plan ran: a REVIEWS with no reviewer section never pulls the phase back');
  write(path.join(PD, '07-REVIEWS.md'), kept);
  touch(path.join(PD, '07-02-SUMMARY.md'));
  assert.equal(step(), 'verifier', 'all summaries, no VERIFICATION → verifier');
  fm('VERIFICATION.md', 'gaps_found');
  assert.equal(step(), 'gaps', 'gaps_found → gaps');
  fm('VERIFICATION.md', 'passed');
  assert.equal(step(), 'ui-check', 'passed, screens → ui-check (the pages are checked before the user is asked)');
  write(path.join(PD, '07-SHOTS.md'), 'taken: x\n');
  assert.equal(step(), 'ui-check', '0.3.x SHOTS.md alone → still ui-check');
  uiFixCheck(PD, '07', 'failed');
  assert.equal(step(), 'ui-check', 'check failed → ui-check');
  uiFixCheck(PD, '07', 'passed');
  assert.equal(step(), 'ui-look', 'check passed → ui-look');
  uiFixLook(PD, '07');
  assert.equal(step(), 'acceptance', 'look complete → acceptance (the owner test, before the user is asked)');
  assert.equal(join(vals(out('7', REPO), 'run')), 'gsdt-accept run 7', '…run= gsdt-accept run 7');
  write(path.join(PD, '07-SPEC.md'), '# Requirements\n\n1. A thing can be bought.\n');
  uiFixAccept(REPO, PD, '07');
  assert.equal(step(), 'verify-work', 'owner test passed → verify-work');
  assert.equal(count(out('7', REPO), /ask the user only these: A2 — The buyer gets an email: not on a screen$/m), 1, '…the note asks only the unclear line');
  assert.equal(count(out('7', REPO), /try every item yourself/), 1, '…the note says try it first');
  assert.equal(count(out('7', REPO), /Deep verify is off/), 1, '…and that deep verify is off');
  write(path.join(REPO, '.planning', 'config.json'), '{"workflow":{"deep_verify":true}}');
  assert.equal(count(out('7', REPO), /Deep verify is off/), 0, '…not when it is on');
  rm(path.join(REPO, '.planning', 'config.json'));
  fm('HUMAN-UAT.md', 'partial');
  assert.equal(step(), 'verify-work', 'partial UAT → verify-work');
  fm('HUMAN-UAT.md', 'complete');
  assert.equal(step(), 'code-review', 'UAT complete → code-review (missing)');
  fm('REVIEW.md', 'issues_found');
  assert.equal(step(), 'code-review', 'issues_found, no FIX → code-review');
  touch(path.join(PD, '07-REVIEW-FIX.md'));
  assert.equal(step(), 'ui-review', 'code review fixed → visual review');
  write(path.join(PD, '07-UI-REVIEW.md'), '---\ncapture: cap1\n---\n');
  assert.equal(step(), 'ui-approve', 'visual review complete → owner approval');
  uiFixApproval(PD, '07');
  assert.equal(step(), 'validate', 'approval → validate (no VALIDATION.md)');
  assert.equal(join(vals(out('7', REPO), 'run')), '/gsd-validate-phase 7', '…run= is validate-phase');
  const val = path.join(PD, '07-VALIDATION.md');
  write(val, '---\nphase: 7\nstatus: draft\nnyquist_compliant: false\n---\n\n# Validation\n\n---\n');
  assert.equal(step(), 'validate', "the plan's draft VALIDATION.md → validate");
  assert.equal(count(out('7', REPO), /07-VALIDATION\.md is the plan's draft/), 1, '…and the note says it is the draft');
  const cfg2 = path.join(REPO, '.planning', 'config.json');
  write(cfg2, '{"workflow":{"nyquist_validation":false}}');
  assert.equal(step(), 'secure', 'workflow.nyquist_validation false → no validate step');
  rm(cfg2);
  writeFileSync(val, '\n## Validation Audit 2026-10-22\n| Gaps found | 2 |\n', { flag: 'a' });
  assert.equal(step(), 'secure', 'audited, gaps left manual-only → secure');
  write(val, '---\nphase: 7\nstatus: validated\nnyquist_compliant: true\n---\n');
  assert.equal(step(), 'secure', 'nyquist_compliant: true → secure');
  for (const v of ['"true"', "'true'", 'True', 'true   # all automated']) {
    write(val, `---\nnyquist_compliant: ${v}\n---\n`);
    assert.equal(step(), 'secure', `nyquist_compliant: ${v} → secure`);
  }
  write(val, '---\r\nnyquist_compliant: true\r\n---\r\n');
  assert.equal(step(), 'secure', '…and with CRLF line ends');
  write(val, '---\nnyquist_compliant: "false"\n---\n');
  assert.equal(step(), 'validate', 'nyquist_compliant: "false" → validate');
  write(val, '---\nphase: 7\nstatus: validated\nnyquist_compliant: true\n---\n');
  fm('SECURITY.md', 'verified', 'threats_open: 2');
  assert.equal(step(), 'secure', '2 open threats → secure');
  fm('SECURITY.md', 'verified', 'threats_open: 0');
  assert.equal(step(), 'film', '0 open → film (the video, the last step)');
  assert.equal(join(vals(out('7', REPO), 'run')), 'gsdt-film run 7', '…run= gsdt-film run 7');
  write(path.join(PD, '07-FILM.md'), '# Film\n');
  write(path.join(PD, '07-FILM-RESULT.md'), '# Film result\n\nstatus: error\nreason: no-ffmpeg: ffmpeg is not on PATH\n');
  assert.equal(step(), 'done', 'a film that could not run does not hold the phase → done');
});

test('details', () => {
  assert.equal(join(vals(out('7', REPO), 'run')), 'gsdt-finish', 'done run= is gsdt-finish');
  assert.equal(count(out('7', REPO, '--all'), /^step=/), 1, '--all lists every remaining step');
  rm(path.join(PD, '07-REVIEWS.md'), path.join(PD, '07-UI-REVIEW.md'));
  assert.equal(count(out('7', REPO, '--all'), /^step=/), 3, '--all with two gaps lists 3 (review, ui-review, done)');
  rm(path.join(PD, '07-UI-APPROVAL.md'));
  assert.equal(`${vals(out('7', REPO, '--all'), 'step').join(' ')} `, 'review ui-review ui-approve done ', '--all with the approval gone lists 4');
  uiFixApproval(PD, '07');
  assert.equal(count(lines(out('7', REPO, '--json')).slice(0, 1).join('\n'), /"step":"review"/), 1, '--json emits one object');
  assert.equal(join(vals(out('7', REPO), 'then')), '/gsd-plan-phase 7 --reviews', 'review has a then= replan');
  git(REPO, 'checkout', '-q', '-b', 'phase-8-thing');
  mkdirSync(path.join(REPO, '.planning', 'phases', '08-x-cu_abc'), { recursive: true });
  assert.equal(join(vals(out('8', REPO), 'step')), 'discuss', 'a cu_ in the dir name is plain text');
  git(REPO, 'checkout', '-q', '-b', 'phase-7.1-fix');
  mkdirSync(path.join(REPO, '.planning', 'phases', '7.1-fix'), { recursive: true });
  assert.equal(join(vals(out('7.1', REPO), 'step')), 'discuss', 'decimal phase dir');
  git(REPO, 'checkout', '-q', '-b', 'phase-11-cart');
  mkdirSync(path.join(REPO, '.planning', 'phases', '11-cart-tk-proj-42'), { recursive: true });
  write(path.join(REPO, '.planning', 'ROADMAP.md'), '# Roadmap\n\n### Phase 11: cart tk-PROJ-42\n');
  assert.equal(join(vals(out('11', REPO), 'run')), '/gsd-discuss-phase 11', 'a tk- tag in the title is plain text: no snapshot step');
  git(REPO, 'checkout', '-q', '-b', 'phase-9-missing');
  assert.equal(nx('9', REPO).status, 1, 'missing phase dir → exit 1');
});

test('unconditional location guard without configuration', () => {
  assert.equal(nx('7', REPO).status, 2, 'wrong phase without config is blocked');
  assert.equal(nx('7.1', REPO).status, 2, 'a wrong phase (7.1) is blocked');
  git(REPO, 'checkout', '-q', 'develop');
  assert.equal(nx('7', REPO, '--all').status, 2, 'preview on base is blocked');
  git(REPO, 'checkout', '-q', 'phase-7-thing');
  write(path.join(REPO, '.gsd.conf'), 'flow = strict\ninstall = none\n');
  assert.equal(nx('7', REPO, '--all').status, 0, 'preview does not enforce gates of future steps');
});

test('UI gates (design system, layout, the checks of the rendered pages)', () => {
  TRACKER = undefined;
  const U = tmp('u');
  const UPD = path.join(U, '.planning', 'phases', '05-shop');
  mkdirSync(UPD, { recursive: true });
  write(path.join(UPD, '05-SPEC.md'), '# Requirements\n\n1. A shopper buys a thing.\n');
  git(U, 'init', '-q', '-b', 'develop');
  git(U, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(U, 'checkout', '-q', '-b', 'phase-5-shop');
  touch(path.join(UPD, '05-CONTEXT.md'));
  const ustep = (...a: string[]): string => join(vals(out('5', U, ...a), 'step'));
  const urun = (...a: string[]): string => join(vals(out('5', U, ...a), 'run'));
  const unote = (): string => join(vals(out('5', U), 'note'));
  const DESIGN = path.join(U, '.planning', 'design', 'DESIGN.md');
  const LAYOUT = path.join(UPD, '05-LAYOUT.md');
  const commit = (msg: string): void => {
    git(U, 'add', '-A');
    git(U, 'commit', '-qm', msg);
  };

  assert.equal(ustep('--ui'), 'design-system', '--ui, no DESIGN.md → design-system');
  assert.equal(urun('--ui'), 'gsdt-ui design', '…run= gsdt-ui design');
  assert.match(out('5', U, '--ui'), /^note=.*run gsdt-rules skill gsdt-ux --part style and follow what it prints \(run it again after a compact or a \/clear\)/m, 'design-system: load its part of the gsdt-ux skill first');
  assert.equal(count(out('5', U, '--ui'), /^stop=.*styles\.refero\.design/), 1, '…stop= offers real design systems');
  gsdt('ui', ['design', '--repo', U]);
  // the look is picked by eye first: three built style options, one winner, then DESIGN.md is filled
  const ustop = (): string => join(vals(out('5', U, '--ui'), 'stop'));
  assert.equal(`${ustep('--ui')}/${urun('--ui').slice(0, 11)}`, 'design-system//gsd-sketch', 'stub DESIGN.md, no style chosen → design-system, run= /gsd-sketch');
  assert.equal(count(ustop(), /three times in three clearly different styles.*style: existing <where it is>/), 1, '…stop= three built options, or an existing look');
  edit(DESIGN, (l) => (l === 'style:' ? 'style: .planning/sketches/001-style' : l));
  assert.equal(`${ustep('--ui')}/${urun('--ui')}/${count(ustop(), /does not name a sketch folder/)}`, 'design-system//1', 'style: names no folder → design-system, no run=');
  const SREADME = path.join(U, '.planning', 'sketches', '001-style', 'README.md');
  const variants = (n: number, winner: string): void => write(SREADME, `---\nwinner: ${winner}\n---\n\n## Variants\n\n${['A: Calm', 'B: Bold', 'C: Dense'].slice(0, n).map((v) => `- **${v}** — a look`).join('\n')}\n`);
  variants(2, 'null');
  assert.equal(`${ustep('--ui')}/${count(ustop(), /fewer than three options/)}`, 'design-system/1', 'two options → design-system, asks for three');
  variants(3, 'null');
  assert.equal(`${ustep('--ui')}/${count(ustop(), /has no winner yet — ask the user to open the three options/)}`, 'design-system/1', 'three options, no winner → design-system, the user picks');
  variants(3, '"B"');
  assert.equal(`${ustep('--ui')}/${urun('--ui')}/${count(ustop(), /^fill .*from the chosen style .*style_page:/)}`, 'design-system/gsdt-ui design/1', 'a winner, still the stub → fill it, name the style page');
  edit(DESIGN, (l) => (l.includes('gsd:design-stub') ? null : l));
  assert.equal(ustep('--ui'), 'layout', 'filled DESIGN.md → layout');
  assert.equal(urun('--ui'), 'gsdt-ui layout 5', '…run= gsdt-ui layout 5');
  assert.match(out('5', U, '--ui'), /^note=.*run gsdt-rules skill gsdt-ux --part design and follow what it prints \(run it again after a compact or a \/clear\)/m, 'layout: load its part of the gsdt-ux skill first');
  assert.match(out('5', U, '--ui'), /^stop=take who uses these screens from \.planning\/PERSONAS\.md \(gsdt-personas show\) and agree with the user the 1–3 jobs.*05-SPEC\.md and 05-BRIEFING\.md \(when they are there\) already say/m, 'layout: the user from the personas, the jobs agreed, start from what is agreed');
  assert.equal(count(out('5', U, '--ui'), /^stop=take who uses these screens from \.planning\/PERSONAS\.md/), 1, '…stop= the user and the jobs come first');
  gsdt('ui', ['layout', '5', '--repo', U]);
  assert.equal(ustep(), 'layout', 'LAYOUT settles screens (no --ui needed)');
  // the job comes before the sketch: who, then what for, then the sketch
  assert.equal(`${urun()}/${count(out('5', U), /^stop=.*does not say who uses these screens: take that person from \.planning\/PERSONAS\.md \(gsdt-personas show; do not ask the user\)/)}`, '/1', 'empty user: → layout, no run=, takes who from the personas');
  edit(LAYOUT, (l) => (/^user:/.test(l) ? 'user: a shopper on a phone, once a week' : l));
  assert.equal(`${urun()}/${count(out('5', U), /^stop=.*names no job/)}`, '/1', 'no task → layout, asks for the jobs');
  edit(LAYOUT, (l) => (l === '## Tasks' ? '## Tasks\n\n### T1: Buy a thing\n- click: Buy' : l));
  assert.equal(urun().slice(0, 11), '/gsd-sketch', 'user + a drafted job, empty sketch: → run= /gsd-sketch');
  assert.equal(count(out('5', U), /^stop=first choose the pattern for each part of the job .*each sketch variant is the whole job/), 1, '…the pattern is chosen first, and the sketch is of the job');
  edit(LAYOUT, (l) => (/^sketch:/.test(l) ? 'sketch: .planning/sketches/001-shop' : l));
  assert.equal(`${ustep()}/${urun()}`, 'layout/', 'sketch folder missing → layout, no run=');
  const README = path.join(U, '.planning', 'sketches', '001-shop', 'README.md');
  write(README, '---\nwinner: null\n---\n');
  assert.equal(count(out('5', U), /no winner/), 1, 'no winner → layout');
  assert.equal(count(out('5', U), /^stop=.*no winner yet — first a fresh helper tries the hardest job, with one mistake.*"Try the hardest job first".*then ask the user to try each variant/), 1, 'no winner → the stop= names the helper try before the owner picks');
  assert.match(out('5', U), /^stop=.*no winner yet — first a fresh helper.*how to start one: gsdt-rules helper/m, 'no winner → the stop= says how to start the helper');
  write(README, '---\nwinner: "B"\n---\n');
  assert.equal(count(out('5', U), /pages:/), 1, 'winner, no pages → layout (pages)');
  edit(LAYOUT, (l) => (/^pages:/.test(l) ? 'pages: /, /cart' : l));
  assert.equal(`${ustep()}/${count(out('5', U), /^stop=make the jobs under ## Tasks .* exact.*T1 has no start:.*\(and 1 more\)/)}`, 'layout/1', 'the drafted job is not exact yet → layout, names what is missing');
  edit(LAYOUT, (l) => (l === '- click: Buy' ? 'start: /\nbudget: 1\n- click: Buy\n- see: Bought' : l));
  assert.equal(ustep(), 'design-validate', 'new layouts need a design review before ui-phase');
  assert.equal(urun(), 'gsdt-screens validate 5');
  // Existing layouts without the new policy keep their pre-review workflow.
  edit(LAYOUT, l => l.startsWith('design-review:') ? null : l);
  assert.equal(ustep(), 'ui-phase', 'legacy user + exact jobs + sketch chosen + pages → ui-phase');
  assert.equal(
    count(out('5', U), /^note=follow \.planning\/design\/DESIGN\.md and \.planning\/phases\/05-shop\/05-LAYOUT\.md/),
    1,
    '…ui-phase note names DESIGN.md + LAYOUT',
  );
  edit(LAYOUT, (l) => (/^sketch:/.test(l) ? 'sketch: skip tiny change' : l));
  assert.equal(ustep(), 'ui-phase', 'sketch: skip <reason>, with the user and exact jobs → ui-phase');
  // skip drops only the sketch: the user and the jobs are still asked for
  const withSkip = readFileSync(LAYOUT, 'utf8');
  edit(LAYOUT, (l) => (/^user:/.test(l) ? 'user:' : l));
  assert.equal(`${ustep()}/${count(out('5', U), /^stop=.*does not say who uses these screens/m)}`, 'layout/1', 'sketch: skip, no user: → layout asks who');
  write(LAYOUT, 'sketch: skip tiny change\npages: /\n');
  assert.equal(`${ustep()}/${count(out('5', U), /^stop=.*does not say who uses these screens/m)}`, 'layout/1', 'a bare skip file → layout asks who');
  // an old skip file past the layout step (a UI-SPEC is there) is judged as before
  touch(path.join(UPD, '05-UI-SPEC.md'));
  assert.equal(ustep(), 'ui-agree', 'a bare skip file with a UI-SPEC → past the layout step, as before');
  rm(path.join(UPD, '05-UI-SPEC.md'));
  write(LAYOUT, withSkip);
  rm(DESIGN);
  touch(path.join(UPD, '05-UI-SPEC.md'));
  assert.equal(ustep(), 'ui-agree', 'UI-SPEC already there → pre-spec steps skipped, the user agrees the screens');
  gsdt('ui', ['agree', '5', '--repo', U, '--by', 'the user: yes']);
  assert.equal(ustep(), 'plan', '…agreed → plan');
  write(path.join(U, '.gsd.conf'), 'ui_gates = off\n');
  rm(path.join(UPD, '05-UI-SPEC.md'), LAYOUT);
  assert.equal(ustep('--ui'), 'ui-phase', 'ui_gates = off → straight to ui-phase');
  for (const f of ['05-UI-SPEC.md', '05-01-PLAN.md', '05-01-SUMMARY.md', '05-REVIEWS.md', '05-VERIFICATION.md']) touch(path.join(UPD, f));
  write(path.join(UPD, '05-UAT.md'), '---\nstatus: complete\n---\n');
  touch(path.join(UPD, '05-REVIEW.md'));
  commit('all');
  assert.equal(ustep(), 'ui-review', 'ui_gates = off → no ui-check step');
  rm(path.join(U, '.gsd.conf'));
  assert.equal(ustep(), 'ui-check', 'warn (default) → ui-check before ui-review');
  assert.equal(urun(), 'gsdt-ui check 5', '…run= gsdt-ui check 5');
  assert.equal(`${vals(out('5', U, '--all'), 'step').join(' ')} `, 'ui-check ui-look acceptance ui-review ui-approve validate secure film done ', '…--all lists check, look, the owner test, review, approve, validate, secure, the film last');
  const CHECK = path.join(UPD, '05-UI-CHECK.md');
  write(CHECK, '---\nstatus: error\nerror: nothing answers at http://localhost:3005\n---\n');
  assert.equal(ustep(), 'ui-check', 'a run that could not finish → ui-check');
  assert.equal(count(unote(), /nothing answers/), 1, '…the note says why');
  uiFixCheck(UPD, '05', 'failed');
  assert.equal(`${ustep()}/${count(unote(), /waive:/)}`, 'ui-check/1', 'failed check → ui-check, note names waive:');
  uiFixCheck(UPD, '05', 'passed', 'cap1', '0000000000000000000000000000000000000000');
  assert.equal(ustep(), 'ui-check', 'code changed since the check → ui-check');
  assert.equal(count(unote(), /the code or 05-LAYOUT\.md changed after the last check/), 1, '…the note says the code changed');
  const state = (): string => uiCodeState(U, env());
  uiFixCheck(UPD, '05', 'passed', 'cap1', state());
  assert.equal(ustep(), 'ui-look', 'check made on this code → ui-look');
  assert.equal(urun(), 'gsdt-ui look 5', '…run= gsdt-ui look 5');
  assert.match(out('5', U), /^note=.*run gsdt-rules skill gsdt-ux --part review and follow what it prints \(run it again after a compact or a \/clear\)/m, 'ui-look: load its part of the gsdt-ux skill first');
  assert.match(out('5', U), /^note=.*E1 comes from a fresh helper.*how to start one: gsdt-rules helper\), never from you: if no helper can run, tell the user and stop/m, 'ui-look: E1 names gsdt-rules helper, never the builder');
  commit('ui check');
  assert.equal(ustep(), 'ui-look', 'a commit of .planning files keeps it fresh');
  write(path.join(U, 'app.js'), 'code\n');
  assert.equal(ustep(), 'ui-check', 'a new code file → ui-check again');
  rm(path.join(U, 'app.js'));
  uiFixLook(UPD, '05', 'cap1', 'ok', 'R1 R2 R3');
  assert.equal(ustep(), 'ui-look', 'a look with rules deleted → still ui-look');
  uiFixLook(UPD, '05', 'cap1', 'bad');
  assert.equal(`${ustep()}/${count(unote(), /marked bad/)}`, 'ui-look/1', 'a line marked bad → ui-look');
  uiFixLook(UPD, '05', 'cap0');
  assert.equal(ustep(), 'ui-look', 'a look of older pictures → ui-look');
  uiFixLook(UPD, '05', 'cap1');
  edit(path.join(UPD, '05-UI-LOOK.md'), (l) => (l === '- R4: ok — R4 seen in the picture' ? '- R4: ok' : l));
  assert.equal(ustep(), 'ui-look', 'an answer without its text → ui-look');
  uiFixLook(UPD, '05', 'cap1');
  assert.equal(ustep(), 'acceptance', 'every picture and rule answered → acceptance');
  write(path.join(UPD, '05-SPEC.md'), '# Requirements\n\n1. A thing can be bought.\n');
  uiFixAccept(U, UPD, '05');
  assert.equal(ustep(), 'ui-review', 'owner test passed (verify-work and code review are done) → visual review');
  assert.equal(count(unote(), /hold the pictures in 05-SHOTS\//), 1, '…the note holds the pictures against the sketch');
  const review = path.join(UPD, '05-UI-REVIEW.md');
  write(review, '---\ncapture: cap1\n---\n');
  assert.equal(ustep(), 'ui-approve', 'reviewed capture → owner approval');
  assert.equal(count(out('5', U), /^stop=show the user the sheet/), 1, '…stop= asks the user first');
  assert.equal(join(vals(out('5', U), 'then')), 'gsdt-ui approve 5', '…then= gsdt-ui approve 5');
  uiFixApproval(UPD, '05', 'cap0');
  assert.equal(ustep(), 'ui-approve', 'an approval of older pictures → ui-approve');
  uiFixApproval(UPD, '05', 'cap1');
  assert.equal(ustep(), 'validate', 'approved capture moves on');
  uiFixCheck(UPD, '05', 'passed', 'cap1', state());
  assert.equal(ustep(), 'validate', 'a recheck with unchanged screenshots keeps review and approval');
  uiFixCheck(UPD, '05', 'passed', 'cap2', state());
  uiFixLook(UPD, '05', 'cap2');
  uiFixAccept(U, UPD, '05', { capture: 'cap2' });
  assert.equal(ustep(), 'ui-review', 'changed screenshots reopen review before approval');
  assert.match(unote(), /visual review describes older pictures/);
  write(review, '---\ncapture: cap2\n---\n');
  assert.equal(ustep(), 'ui-approve', 'the changed capture was reviewed before approval');
  write(CHECK, '---\nstatus: skipped\nskipped: the app needs a VPN\n---\n');
  assert.equal(ustep(), 'ui-approve', 'skipped check, approval of pictures → ui-approve');
  write(path.join(UPD, '05-UI-APPROVAL.md'), '---\nstatus: waived\nreason: the app needs a VPN\n---\n');
  assert.equal(ustep(), 'validate', 'skipped check + waived approval moves on');
  // A review written in the phase's own worktree exempts nothing…
  rm(CHECK, path.join(UPD, '05-UI-APPROVAL.md'), path.join(UPD, '05-UI-LOOK.md'));
  touch(path.join(UPD, '05-UI-REVIEW.md'));
  commit('review in the worktree');
  assert.equal(ustep(), 'ui-check', 'UI-REVIEW.md only in this branch → ui-check');
  // …one that is already on the base branch does (the phase predates the checks).
  git(U, 'branch', '-f', 'develop', 'phase-5-shop');
  assert.equal(ustep(), 'validate', 'UI-REVIEW.md on the base branch → no UI steps');
});

test('planning files over planning_max_kib: a warning on stderr, the step still comes', () => {
  const R = tmp('size');
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-3-big');
  mkdirSync(path.join(R, '.planning', 'phases', '03-big'), { recursive: true });
  write(path.join(R, '.planning', 'STATE.md'), `# State\n${'x'.repeat(2 * 1024)}\n`);
  write(path.join(R, '.gsd.conf'), 'planning_max_kib = 1\n');
  const run = (): Run => gsdt('flow-next', ['3', '--repo', R], { env: { GSD_TRACKER: undefined } });
  let r = run();
  assert.equal(r.status, 0, `exit ${r.status}: ${r.out}`);
  assert.match(r.stdout, /^step=/m, 'prints a step');
  assert.match(r.stderr, /⚠ planning files over 1 KiB: \.planning\/STATE\.md 2 KiB/, r.stderr);
  assert.doesNotMatch(r.stdout, /planning files over/, 'the warning never goes to stdout (the skill parses it)');
  // strict stops gsdt-start only: flow-next still gives the step
  write(path.join(R, '.gsd.conf'), 'planning_max_kib = 1\nplanning_size = strict\n');
  r = run();
  assert.equal(r.status, 0, `exit ${r.status}: ${r.out}`);
  assert.match(r.stderr, /planning files over/);
  write(path.join(R, '.gsd.conf'), 'planning_max_kib = 1\nplanning_size = off\n');
  assert.doesNotMatch(run().stderr, /planning files over/, 'off is silent');
  write(path.join(R, '.gsd.conf'), '');
  assert.doesNotMatch(run().stderr, /planning files over/, 'under the default limit: nothing');
});

test('a file that is not on the list: said once by the command itself; --json lists them and records nothing', () => {
  const R = tmp('stray');
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-3-extra');
  const pd = path.join(R, '.planning', 'phases', '03-extra');
  mkdirSync(pd, { recursive: true });
  write(path.join(pd, '03-LAYOUT-DARK.md'), 'x');
  write(path.join(pd, '03-RUNBOOK.md'), 'x');
  const run = (...more: string[]): Run => gsdt('flow-next', ['3', '--repo', R, ...more], { env: { GSD_TRACKER: undefined } });
  let r = run('--json');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(JSON.parse(r.stdout).extra, [{ file: '.planning/phases/03-extra/03-LAYOUT-DARK.md', home: '03-LAYOUT.md' }, { file: '.planning/phases/03-extra/03-RUNBOOK.md', home: '' }]);
  assert.doesNotMatch(r.stderr, /RUNBOOK/);
  r = run();
  assert.equal(r.status, 0, r.out);
  assert.match(r.stderr, /⚠ 03-LAYOUT-DARK\.md is not a file the flow reads; its content belongs in 03-LAYOUT\.md\n⚠ 03-RUNBOOK\.md: no step reads it\n/, r.stderr);
  assert.match(r.stdout, /^step=/m, 'the step still comes');
  assert.doesNotMatch(run().stderr, /RUNBOOK|LAYOUT-DARK/, 'said once');
});

test('from a subfolder of the worktree, and with a zero-padded decimal phase dir', () => {
  const R = tmp('sub');
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-2.1-fix');
  mkdirSync(path.join(R, '.planning', 'phases', '02.1-fix'), { recursive: true });
  mkdirSync(path.join(R, 'src', 'deep'), { recursive: true });
  // no --repo: the repo is found from the cwd, which is a subfolder
  const r = gsdt('flow-next', ['2.1'], { cwd: path.join(R, 'src', 'deep'), env: { GSD_TRACKER: undefined } });
  assert.equal(r.status, 0, `exit ${r.status}: ${r.out}`);
  assert.doesNotMatch(r.out, /no \.planning\/phases/, r.out);
  assert.match(r.stdout, /step=/, 'prints a step');
});

// ── the business-analyst steps (docs/plan-gsdt-domain.md §3, §11) ──────────
// From a real fresh claim (gsdt-start with a gsd_run stub that, like gsd-core,
// makes the phase folder with a .gitkeep), in a repo whose base branch has
// .planning/domain/INDEX.md BEFORE the phase is branched.
const DSTUB = tmp('dstub');
const GSD_RUN_DOMAIN = ((): string => {
  const js = path.join(DSTUB, 'gsd_run.js');
  write(
    js,
    `const fs = require('fs'); const path = require('path');
const a = process.argv.slice(2);
if (a[0] === 'runtime-identity') { console.log('{"packageName":"@opengsd/gsd-core","version":"1.18.0"}'); process.exit(0); }
if (a[0] === 'query' && a[1] === 'phase.add') {
  const dir = a[a.indexOf('--project-dir') + 1];
  const rm = path.join(dir, '.planning', 'ROADMAP.md');
  let n = 0;
  for (const l of fs.readFileSync(rm, 'utf8').split('\\n')) { const m = /^### Phase ([0-9]+):/.exec(l); if (m && Number(m[1]) > n) n = Number(m[1]); }
  fs.appendFileSync(rm, '\\n### Phase ' + (n + 1) + ': ' + a[2] + '\\n');
  const pd = path.join(dir, '.planning', 'phases', String(n + 1).padStart(2, '0') + '-' + a[2].toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  fs.mkdirSync(pd, { recursive: true });
  fs.writeFileSync(path.join(pd, '.gitkeep'), '');
  process.exit(0);
}
console.error('stub gsd_run: unsupported ' + a.join(' ')); process.exit(1);
`,
  );
  if (process.platform === 'win32') return write(path.join(DSTUB, 'gsd_run.cmd'), `@"${process.execPath}" "%~dp0gsd_run.js" %*\r\n`);
  const f = write(path.join(DSTUB, 'gsd_run'), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`);
  run('chmod', ['+x', f]);
  return f;
})();
const denv = { GSD_CLI: GSD_RUN_DOMAIN, GSD_TRACKER: undefined };

/** a project on main with an origin; seeded (INDEX.md on main, pushed) unless seed = false */
function dproject(o: { seed?: boolean; conf?: string } = {}): string {
  const R = tmp('dp');
  git(path.dirname(R), 'init', '-q', '--bare', '-b', 'main', `${R}.git`);
  git(R, 'init', '-q', '-b', 'main');
  write(path.join(R, '.planning', 'ROADMAP.md'), '# Roadmap\n\n### Phase 1: catalog\n');
  write(path.join(R, '.gsd.conf'), `install = none\ntest = none\n${o.conf ?? ''}`);
  if (o.seed !== false) write(path.join(R, '.planning', 'domain', 'INDEX.md'), '# Index\n\n- approval.md — approvals\n');
  git(R, 'add', '-A');
  git(R, 'commit', '-q', '-m', 'init');
  git(R, 'remote', 'add', 'origin', `${R}.git`);
  git(R, 'push', '-q', '-u', 'origin', 'main');
  return R;
}
/** claim phase 2 with gsdt-start (not launched: no terminal) → its worktree and phase folder */
function claim(R: string, desc = 'open approvals', extra: string[] = []): { wt: string; pd: string; start: Run } {
  const start = gsdt('start', ['-n', desc, ...extra], { cwd: R, env: denv });
  assert.equal(start.status, 0, start.out);
  const list = git(R, 'worktree', 'list', '--porcelain').stdout;
  let w = '';
  let wt = '';
  for (const l of lines(list)) {
    if (l.startsWith('worktree ')) w = l.slice(9);
    if (l.startsWith('branch refs/heads/phase-2-')) wt = w;
  }
  assert.notEqual(wt, '', list);
  const pd = path.join(wt, '.planning', 'phases', '02-open-approvals');
  assert.ok(readFileSync(path.join(pd, '.gitkeep'), 'utf8') === '', 'the claim made the phase folder');
  return { wt, pd, start };
}
const dn = (wt: string, ...a: string[]): Run => gsdt('flow-next', ['2', '--repo', wt, ...a], { env: denv });
const dstep = (wt: string, ...a: string[]): string => join(vals(dn(wt, ...a).stdout, 'step'));
const TEN = (): string => `## A. Checklist\n\n${Array.from({ length: 10 }, (_, i) => `${i + 1}. checked — nothing missing\n`).join('')}\n## B. Findings\n\n### G1 — high — a gap\n\nsrc/a.ts:1\n`;

test('domain steps: every step in order from a fresh claim; --all', () => {
  const R = dproject();
  const { wt, pd } = claim(R);
  const p = (f: string): string => path.join(pd, `02-${f}`);
  assert.equal(dstep(wt), 'study', 'a fresh claim in a seeded repo → study');
  assert.equal(dstep(wt, '--all'), 'study\ndraft\ngap-review\napprove\ndiscuss\nkeep\nui-decision\nplan\nreview\nverify-work\ncode-review\nvalidate\nsecure\ndone', '--all: every domain step to come, in order');
  const o = dn(wt).stdout;
  assert.match(o, /^then=commit \.planning\/phases\/02-open-approvals\/02-BRIEFING\.md$/m);
  assert.match(o, /^note=.*run gsdt-rules skill gsdt-domain --part study and follow what it prints \(run it again after a compact or a \/clear\)/m, 'study: load its part of the skill first');
  const domainSteps = ['study', 'draft', 'gap-review', 'approve', 'keep'];
  let seen = 0;
  for (const block of dn(wt, '--all').stdout.split(/^--$/m)) {
    const st = vals(block, 'step')[0] ?? '';
    if (!domainSteps.includes(st)) continue;
    seen++;
    const part = ({ study: 'study', draft: 'draft', 'gap-review': 'review', approve: 'sheet', keep: 'keep' } as Record<string, string>)[st];
    assert.match(block, new RegExp(`^note=(?:[^\\n]*?\\. )?run gsdt-rules skill gsdt-domain --part ${part} and follow what it prints`, 'm'), `${st}: the note says to load its part (${part}) first`);
    assert.doesNotMatch(block, /read the whole file/, `${st}: never the whole skill`);
  }
  assert.equal(seen, domainSteps.length, '--all: every domain step was checked');
  assert.equal(count(o, /^run=/), 0, 'study: no run=');
  write(p('BRIEFING.md'), 'level: targeted\n\n## The ask\n\nOpen approvals.\n');
  assert.equal(dstep(wt), 'draft');
  write(p('REQS-DRAFT.md'), '# reqs\n');
  assert.equal(dstep(wt), 'gap-review');
  assert.equal(join(vals(dn(wt).stdout, 'run')), 'gsdt-reqs review 2', 'gap-review: run= the review');
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', 'study + draft');
  const rv = gsdt('reqs', ['review', '2', '--from', write(path.join(tmp('a'), 'a.md'), TEN()), '--reviewer', 'helper (fallback: test)'], { cwd: wt, env: denv });
  assert.equal(rv.status, 0, rv.out);
  assert.equal(dstep(wt), 'gap-review', 'a finding without its answer');
  assert.equal(count(dn(wt).stdout, /^run=/), 0, 'run= is not printed once a review counts');
  assert.match(dn(wt).stdout, /^note=finding\(s\) without an answer line under ## Answers: G1\. run gsdt-rules skill gsdt-domain --part review/m, 'answers missing: why, then the load');
  writeFileSync(p('GAP-REVIEW.md'), `${readFileSync(p('GAP-REVIEW.md'), 'utf8')}\n## Answers\n\n- G1: partly — the rule is narrower; fixed\n`);
  assert.equal(dstep(wt), 'gap-review', 'answered partly, but the draft is as reviewed');
  assert.match(dn(wt).stdout, /^note=G1 is answered real or partly, but 02-REQS-DRAFT\.md is unchanged since the review/m);
  write(p('REQS-DRAFT.md'), '# reqs\n\n1. The narrower rule (G1).\n');
  assert.equal(dstep(wt), 'approve');
  const ap = dn(wt).stdout;
  assert.match(ap, /^stop=write \.planning\/phases\/02-open-approvals\/02-REQS-SHEET\.md first \(the gsdt-domain skill, "The sheet and the yes"\) and commit it; then show it to the user and wait for the yes/m, 'no sheet yet: write it first');
  assert.match(ap, /then update \.planning\/phases\/02-open-approvals\/02-REQS-DRAFT\.md with what the answers change/, 'the answers reach the draft');
  assert.match(ap, /^then=gsdt-reqs approve 2, then commit$/m);
  const disclosure = gsdt('reqs', ['sheet-review', '2'], { cwd: wt, env: denv });
  assert.equal(disclosure.status, 0, disclosure.out);
  write(p('REQS-SHEET.md'), `# sheet\n\n${disclosure.stdout.trim()}\n\n## Your answers\n\nall recommended — the owner, 2026-12-07\n`);
  const a = gsdt('reqs', ['approve', '2'], { cwd: wt, env: denv });
  assert.equal(a.status, 0, a.out);
  assert.equal(dstep(wt), 'discuss', 'approved → discuss');
  assert.match(dn(wt).stdout, /^note=.*First read .*02-BRIEFING\.md and .*02-SPEC\.md/m, 'discuss reads the briefing and the SPEC');
  assert.equal(dstep(wt, '--all'), 'discuss\nkeep\nui-decision\nplan\nreview\nverify-work\ncode-review\nvalidate\nsecure\ndone');
  write(p('CONTEXT.md'), '# ctx\n');
  assert.equal(dstep(wt), 'keep', 'discuss → keep');
  assert.match(dn(wt).stdout, /gsdt-domain facts --base/);
  write(p('DOMAIN.md'), 'nothing: no lasting fact\n');
  assert.equal(dstep(wt), 'ui-decision', 'keep → the rest as today');
});

test('domain steps: none when not seeded, in a worktree branched before the seed, with study = off', () => {
  const n = dproject({ seed: false });
  const c = claim(n);
  assert.equal(dstep(c.wt), 'discuss', 'not seeded: discuss');
  // seeded AFTER the phase was branched
  write(path.join(n, '.planning', 'domain', 'INDEX.md'), '# Index\n');
  git(n, 'add', '-A');
  git(n, 'commit', '-q', '-m', 'seed');
  git(n, 'push', '-q');
  assert.equal(dstep(c.wt), 'discuss', 'a worktree branched before the seed: nothing');
  const off = dproject({ conf: 'study = off\n' });
  assert.equal(dstep(claim(off).wt), 'discuss', 'study = off: nothing');
  // study = off read from the MAIN checkout, also for a worktree branched before it was set
  const later = dproject();
  const lc = claim(later);
  assert.equal(dstep(lc.wt), 'study');
  write(path.join(later, '.gsd.conf'), 'install = none\ntest = none\nstudy = off\n');
  assert.equal(dstep(lc.wt), 'discuss', 'policy from the main checkout');
});

test('domain steps: a phase whose discuss started before a briefing is left alone; level: skip', () => {
  for (const [f, text, want] of [
    ['CONTEXT.md', '# c\n', 'plan'],
    ['DISCUSS-CHECKPOINT.json', '{}', 'discuss'],
    ['01-PLAN.md', '# p\n', 'discuss'],
  ] as const) {
    const R = dproject();
    const { wt, pd } = claim(R);
    write(path.join(pd, `02-${f}`), text);
    assert.equal(dstep(wt, '--no-ui'), want, `${f}, no briefing: no domain step`);
    assert.doesNotMatch(dn(wt, '--all', '--no-ui').stdout, /step=(study|draft|gap-review|approve|keep)/, `${f}: none in --all either`);
  }
  const R = dproject();
  const { wt, pd } = claim(R);
  write(path.join(pd, '02-BRIEFING.md'), 'level: skip\nreason: a one-line fix\n');
  assert.equal(dstep(wt), 'discuss', 'skip → discuss');
  assert.doesNotMatch(dn(wt, '--all').stdout, /step=(draft|gap-review|approve|keep)/, 'skip: no draft, no keep');
  write(path.join(pd, '02-CONTEXT.md'), '# c\n');
  assert.equal(dstep(wt), 'ui-decision', 'skip: no keep after discuss');
});

test('domain steps: gsdt-start --no-flow in a seeded repo says the flow would study first', () => {
  const R = dproject();
  const { start } = claim(R, 'open approvals', ['--no-flow']);
  assert.match(start.out, /this repo has a knowledge base: \/gsdt-flow 2 would study first/);
  const n = dproject({ seed: false });
  // (not seeded: the T092 line "no knowledge base: …" is there instead — tests/node/commands.test.ts)
  assert.doesNotMatch(claim(n, 'open approvals', ['--no-flow']).start.out, /this repo has a knowledge base/, 'not seeded: no line');
  const f = dproject();
  assert.doesNotMatch(claim(f).start.out, /knowledge base/, 'the flow mode: no line');
});

test('the reviewer is never the builder\'s own AI: reviewerFor per session (GSD_SESSION_PROVIDER)', () => {
  const R = tmp('rv');
  const pd = path.join(R, '.planning', 'phases', '07-thing');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
  for (const f of ['07-CONTEXT.md', '07-01-PLAN.md']) touch(path.join(pd, f));
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'add', '-A');
  git(R, 'commit', '-q', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-7-thing');
  const conf = (text: string): void => {
    if (text === '') rmSync(path.join(R, '.gsd.conf'), { force: true });
    else write(path.join(R, '.gsd.conf'), text);
  };
  const at = (session: string): string => gsdt('flow-next', ['7', '--repo', R, '--no-ui'], { env: { GSD_SESSION_PROVIDER: session } }).stdout;
  const SAME = 'the reviewer is the same AI as the builder';
  // not set: the other agent (claude for a Codex session; codex for a Claude one or one not known)
  conf('');
  for (const [s, flag] of [['claude', '--codex'], ['', '--codex'], ['codex', '--claude'], ['custom', '--codex']] as const) {
    const o = at(s);
    assert.deepEqual(vals(o, 'step'), ['review'], o);
    assert.deepEqual(vals(o, 'run'), [`/gsd-review --phase 7 ${flag}`], `session '${s}', key not set → ${flag}`);
    assert.equal(count(o, new RegExp(SAME)), 0, `session '${s}', key not set: no warning`);
  }
  assert.equal(count(at('codex'), /gsdt-codex-wait/), 0, 'a claude reviewer: no gsdt-codex-wait sentence');
  assert.equal(count(at('claude'), /gsdt-codex-wait/), 1, 'a codex reviewer: the gsdt-codex-wait sentence');
  // set to another agent: as before, no warning
  conf('review_provider = agy\n');
  for (const s of ['claude', 'codex', '']) {
    const o = at(s);
    assert.deepEqual(vals(o, 'run'), ['/gsd-review --phase 7 --agy'], `session '${s}', key agy`);
    assert.equal(count(o, new RegExp(SAME)), 0);
  }
  conf('review_provider = claude\n');
  assert.equal(count(at('codex'), new RegExp(SAME)), 0, 'a Codex session, reviewer claude: no warning');
  // set to the session's own agent: used, and the note says so first
  for (const s of ['codex', 'claude']) {
    conf(`review_provider = ${s}\n`);
    const o = at(s);
    assert.deepEqual(vals(o, 'run'), [`/gsd-review --phase 7 --${s}`], `session ${s}, key ${s}: used`);
    assert.match(vals(o, 'note')[0] ?? '', new RegExp(`^${SAME} \\(review_provider = ${s}, and ${s} runs this session\\): name another reviewer in \\.gsd\\.conf, or remove the key\\. independent reviewer: ${s};`), o);
    assert.equal(count(at(''), new RegExp(SAME)), 0, `session not known, key ${s}: no warning (never a guess)`);
  }
  // a Claude reviewer's usage limit is no review; a long review that quotes the words still counts
  conf('');
  write(path.join(pd, '07-REVIEWS.md'), '## Claude Review\n\nYou\'ve hit your 5-hour limit · resets 4:20am (Africa/Cairo)\n');
  let o = at('codex');
  assert.deepEqual(vals(o, 'step'), ['review'], o);
  assert.match(o, /not a usable review \(Claude Review — usage limit hit\)/);
  write(path.join(pd, '07-REVIEWS.md'), '## Claude Review\n\n> [reviewed-without-source-citations] No evidence.\n\nNot logged in · Please run /login\n');
  o = at('codex');
  assert.deepEqual(vals(o, 'step'), ['review'], o);
  assert.match(o, /Claude Review — reviewer not signed in/);
  assert.match(o, /claude auth status/);
  assert.doesNotMatch(o, /delete it/);
  let long = '## Claude Review\n\n';
  for (let i = 1; i <= 8; i++) long += `finding ${i}: a user who has hit your 5-hour limit sees no reset time\n`;
  write(path.join(pd, '07-REVIEWS.md'), long);
  o = at('codex');
  assert.deepEqual(vals(o, 'step'), ['replan'], `a real review that quotes the phrase counts:\n${o}`);
});

/** a fresh repo on phase-7 with discuss done: { R, P7 } */
function fresh(name: string): { R: string; P7: string } {
  const R = tmp(name);
  const P7 = path.join(R, '.planning', 'phases', '07-thing');
  mkdirSync(P7, { recursive: true });
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-7-thing');
  touch(path.join(P7, '07-CONTEXT.md'));
  return { R, P7 };
}
const fstep = (R: string, ...a: string[]): string => join(vals(out('7', R, ...a), 'step'));
const fcommit = (R: string, date: string, msg: string): void => {
  git(R, 'add', '-A');
  gitAt(R, date, 'commit', '-q', '-m', msg, '--allow-empty');
};

test('a recorded "screens: yes" with no UI-SPEC: ui-phase before the plan, never an ui-agree that cannot be done', () => {
  const { R, P7 } = fresh('screens-yes');
  write(path.join(R, '.gsd.conf'), 'ui_gates = off\n');
  assert.equal(gsdt('ui', ['screens', '7', 'yes', '--repo', R, '--by', 'the user']).status, 0);
  assert.equal(fstep(R), 'ui-phase', 'screens yes, no UI-SPEC → ui-phase (never ui-agree first)');
  const all = vals(out('7', R, '--all'), 'step');
  assert.ok(all.indexOf('ui-phase') < all.indexOf('ui-agree') && all.indexOf('ui-agree') < all.indexOf('plan'), `--all: ui-phase, ui-agree, plan: ${all.join(' ')}`);
  assert.equal(count(out('7', R, '--all'), /^note=after the UI-SPEC: the plan comes after the yes$/m), 1, '--all previews ui-agree with its usual words');
  const st = gsdt('ui', ['status', '7', '--repo', R]).stdout;
  assert.ok(st.includes('open        ui-agree: the phase has screens (07-SCREENS.md) and no 07-UI-SPEC.md yet: /gsd-ui-phase first'), `gsdt-ui status names the order:\n${st}`);
  const ag = gsdt('ui', ['agree', '7', '--repo', R, '--by', 'x']);
  assert.equal(ag.status, 1, 'gsdt-ui agree with no UI-SPEC: refused');
  assert.ok(ag.stderr.includes('run /gsd-ui-phase 7 first'), ag.stderr);
  touch(path.join(P7, '07-01-PLAN.md'));
  assert.ok(!vals(out('7', R, '--all'), 'step').includes('ui-agree'), 'a plan exists: never ui-agree');
});

test('a REVIEWS.md with no reviewer section counts once the phase is past the review (a SUMMARY, or the replan)', () => {
  const { R, P7 } = fresh('reviews-past');
  for (const f of ['07-01-PLAN.md', '07-02-PLAN.md']) touch(path.join(P7, f));
  fcommit(R, '2026-01-01T10:00:00', 'plans');
  write(path.join(P7, '07-REVIEWS.md'), '# Reviews\nhand-written notes\n');
  assert.equal(fstep(R, '--no-ui'), 'review', 'no section, not committed, no SUMMARY → review');
  fcommit(R, '2026-01-01T11:00:00', 'reviews');
  assert.equal(fstep(R, '--no-ui'), 'review', 'committed after the plans, no replan → still review');
  writeFileSync(path.join(P7, '07-01-PLAN.md'), 'revised\n');
  fcommit(R, '2026-01-01T12:00:00', 'replan');
  assert.equal(fstep(R, '--no-ui'), 'execute', 'a plan committed after it (the replan happened) → counts, execute');
  writeFileSync(path.join(P7, '07-REVIEWS.md'), '# Reviews\nhand-written notes, again\n');
  fcommit(R, '2026-01-01T13:00:00', 'reviews again');
  assert.equal(fstep(R, '--no-ui'), 'review', 'a newer REVIEWS.md than every plan → review again');
  touch(path.join(P7, '07-01-SUMMARY.md'));
  assert.equal(fstep(R, '--no-ui'), 'replan', 'a SUMMARY → past the review: the file counts (the replan check is as before)');
});

test('the test audit: a bare "## Validation Audit" heading is no audit, unless the phase is past validate', () => {
  const { R, P7 } = fresh('val-bare');
  for (const f of ['07-01-PLAN.md', '07-01-SUMMARY.md', '07-REVIEWS.md', '07-REVIEW.md', '07-UAT.md']) touch(path.join(P7, f));
  write(path.join(P7, '07-REVIEWS.md'), '## Codex Review\n\nok\n');
  write(path.join(P7, '07-VERIFICATION.md'), '---\nstatus: passed\n---\n');
  write(path.join(P7, '07-UAT.md'), '---\nstatus: complete\n---\n');
  fcommit(R, '2026-01-01T10:00:00', 'built');
  const val = path.join(P7, '07-VALIDATION.md');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit\n\n');
  assert.equal(fstep(R, '--no-ui'), 'validate', 'a bare heading → validate');
  assert.equal(count(out('7', R, '--no-ui'), /has a ## Validation Audit heading with nothing under it/), 1, '…the note says why');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit\n\n## Sign-Off\nx\n');
  assert.equal(fstep(R, '--no-ui'), 'validate', 'a bare heading before the next ## heading → validate');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit 2026-12-01\n\n| Metric | Count |\n|---|---|\n| Gaps found | 1 |\n');
  assert.equal(fstep(R, '--no-ui'), 'secure', 'the heading and its table → secure');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit\n');
  write(path.join(P7, '07-SECURITY.md'), '---\nthreats_open: 0\n---\n');
  assert.equal(fstep(R, '--no-ui'), 'done', 'a bare heading in a phase past validate (07-SECURITY.md) keeps the old answer');
});

test('--reviewer: a standalone diagnostic — reviewer=, state=, why=; no step, no review prepared, nothing written', { skip: process.platform === 'win32' && 'stub programs are shell scripts' }, () => {
  const R = tmp('rvready');
  const pd = path.join(R, '.planning', 'phases', '07-thing');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
  for (const f of ['07-CONTEXT.md', '07-01-PLAN.md']) touch(path.join(pd, f));
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'add', '-A');
  git(R, 'commit', '-q', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-7-thing');
  // stub agents first on PATH: a real claude or codex is never run
  const bin = tmp('rvbin');
  const stub = (name: string, body: string): void => {
    write(path.join(bin, name), `#!/bin/sh\necho "$*" >> "${bin}/calls.log"\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  stub('codex', 'echo "Logged in using an invented method" >&2; exit 0');
  stub('claude', `echo '{"loggedIn": false}'; exit 1`);
  const PATH = [bin, path.join(PKG, 'bin'), process.env.PATH ?? ''].join(path.delimiter);
  const rv = (session: string, ...more: string[]): Run => gsdt('flow-next', ['7', '--repo', R, ...more], { env: { PATH, GSD_SESSION_PROVIDER: session } });
  const status = (): string => git(R, 'status', '--porcelain', '--untracked-files=all').stdout;
  const before = status();
  const a = rv('claude', '--reviewer');
  assert.equal(a.status, 0, a.out);
  assert.equal(a.stdout, 'reviewer=codex\nstate=ready\nwhy=signed in\n');
  assert.equal(count(a.stdout, /^(step|run|then|stop|note|fresh)=/m), 0, 'no step');
  const b = rv('codex', '--reviewer', '--no-ui');
  assert.equal(b.status, 0, b.out);
  assert.equal(b.stdout, 'reviewer=claude\nstate=not-ready\nwhy=signed out\n');
  assert.deepEqual(lines(read(path.join(bin, 'calls.log'))), ['login status', 'auth status --json'], 'one probe each');
  assert.equal(status(), before, 'nothing written in the repo');
  assert.equal(existsSync(path.join(R, '.git', 'gsdt-plan-reviews')), false, 'no review prepared');
  // refused with the flags that do something else
  for (const other of ['--auto', '--all', '--json', '--checkpoint', '--recover-review']) {
    const r = rv('claude', '--reviewer', other);
    assert.equal(r.status, 64, `${other}: ${r.out}`);
    assert.match(r.stderr, /--reviewer/, other);
    assert.equal(r.stdout, '', other);
  }
  assert.equal(lines(read(path.join(bin, 'calls.log'))).length, 2, 'a refused call runs no probe');
  assert.match(gsdt('flow-next', ['--help']).stdout, /--reviewer/, 'the usage names it');
  assert.equal(status(), before);
  // the caller's environment and folder: flowNext(argv, env, cwd) probes with them, never with the process's.
  // Run in a child process whose own environment is the fixture's isolated env() (no host Git or agent config),
  // its PATH led by signed-out stubs; the caller's PATH has its own, distinct signed-out fallback after relbin.
  // Every agent name is shadowed on both PATHs, so no real program can run.
  const stubs = (dir: string): string => {
    write(path.join(dir, 'codex'), '#!/bin/sh\necho "Not logged in" >&2; exit 1\n');
    write(path.join(dir, 'claude'), `#!/bin/sh\necho '{"loggedIn": false}'; exit 1\n`);
    for (const n of ['codex', 'claude']) chmodSync(path.join(dir, n), 0o755);
    return dir;
  };
  const procBin = stubs(tmp('rvproc'));
  const callerFallback = stubs(tmp('rvfallback'));
  const callerDir = tmp('rvcaller');
  const callerHome = tmp('rvhome');
  write(path.join(callerDir, 'relbin', 'codex'), `#!/bin/sh\nif [ "$HOME" = "${callerHome}" ]; then echo "Logged in using caller-home" >&2; exit 0; fi\necho "Not logged in" >&2; exit 1\n`);
  chmodSync(path.join(callerDir, 'relbin', 'codex'), 0o755);
  const procEnv = env();
  procEnv.PATH = [procBin, procEnv.PATH ?? ''].join(path.delimiter);
  const callerEnv = env({ HOME: callerHome, GSD_SESSION_PROVIDER: 'claude' });
  callerEnv.PATH = ['relbin', callerFallback, callerEnv.PATH ?? ''].join(path.delimiter);
  const script = `import { flowNext } from ${JSON.stringify(pathToFileURL(path.join(PKG, 'src', 'commands', 'flow-next.ts')).href)};
const [argv, e, cwd] = JSON.parse(process.argv[1]);
const o = flowNext(argv, e, cwd);
process.stdout.write(JSON.stringify(o));`;
  const child = run(process.execPath, ['--input-type=module', '-e', script, JSON.stringify([['7', '--repo', R, '--reviewer'], callerEnv, callerDir])], { fullEnv: procEnv, cwd: tmp('rvcwd') });
  assert.equal(child.status, 0, child.out);
  const o = JSON.parse(child.stdout) as { stdout: string; stderr: string };
  assert.equal(o.stdout, 'reviewer=codex\nstate=ready\nwhy=signed in\n', o.stderr);
});

test('planner = gsdt: the plan and the replan are named with gsdt-plan, everything else stays', () => {
  const repo = tmp('planner');
  const pd = path.join(repo, '.planning', 'phases', '07-thing');
  mkdirSync(pd, { recursive: true });
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
  write(path.join(pd, '07-CONTEXT.md'), 'x\n');
  write(path.join(pd, '07-SCREENS.md'), 'screens: no\nby: the owner\n');
  const cfg = (tdd: boolean): void => write(path.join(repo, '.planning/config.json'), `{"workflow":{"tdd_mode":${tdd},"research":true}}`);
  const conf = (planner: string): void => write(path.join(repo, '.gsd.conf'), `base = develop\nproviders = claude\nui_gates = off\n${planner}`);
  cfg(true);
  conf('');
  git(repo, 'init', '-q', '-b', 'develop');
  git(repo, 'add', '-A');
  gitAt(repo, '2026-01-01T00:00:00Z', 'commit', '-q', '-m', 'init');
  git(repo, 'checkout', '-q', '-b', 'phase-7-thing');
  const get = (key: string, ...args: string[]): string => join(vals(out('7', repo, ...args), key));

  const plain = out('7', repo);
  assert.equal(get('run'), '/gsd-plan-phase 7 --skip-research', 'not set: as before');
  for (const same of ['planner = gsd\n', 'planner = other\n']) {
    conf(same);
    assert.equal(out('7', repo), plain, `${same.trim()}: byte for byte as not set`);
  }

  conf('planner = gsdt\n');
  assert.equal(get('run'), 'gsdt-plan 7');
  assert.match(get('note'), /background job/);
  assert.match(get('note'), /\/gsd-plan-phase 7 --skip-research/, 'the note names the way back');
  assert.match(get('note'), /never commit or undo a plan/);
  assert.doesNotMatch(get('note'), /Before running plan-phase/, 'gsdt-plan drafts VALIDATION.md itself');
  assert.equal(get('run', '--no-ui'), 'gsdt-plan 7 --no-ui', 'a UI flag goes along');
  assert.equal(get('run', '--research'), '/gsd-plan-phase 7 --research', 'a research pass is gsd-core\'s');

  // the guard holds it as it holds /gsd-plan-phase
  cfg(false);
  const blocked = nx('7', repo);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stdout + blocked.stderr, /tdd_mode/);
  cfg(true);

  touch(path.join(pd, '07-01-PLAN.md'));
  assert.equal(get('step'), 'review');
  assert.equal(get('then'), 'gsdt-plan 7 --replan');
  write(path.join(pd, '07-REVIEWS.md'), `## Codex Review\n\n- **HIGH**: zero is not tested\n\n${'It reads the code and says what it found. '.repeat(20)}\n`);
  assert.equal(get('step'), 'replan');
  assert.equal(get('run'), 'gsdt-plan 7 --replan');
  assert.match(get('note'), /--findings/);
  assert.match(get('note'), /--decline/);
  assert.match(get('stop'), /each checked against the plans/, 'the owner still sees the findings first');

  // gaps: gsdt-plan plans only before the build
  gcommitIn(repo, '2026-01-02T00:00:00Z');
  write(path.join(pd, '07-01-PLAN.md'), 'changed\n');
  gcommitIn(repo, '2026-01-03T00:00:00Z');
  touch(path.join(pd, '07-01-SUMMARY.md'));
  write(path.join(pd, '07-VERIFICATION.md'), '---\nstatus: gaps_found\n---\n');
  touch(path.join(pd, '07-UAT.md'));
  assert.equal(get('step'), 'gaps');
  assert.equal(get('run'), '/gsd-plan-phase 7 --gaps');
});

test('planner = gsdt in the main checkout counts for a worktree made before', () => {
  const main = tmp('planner-main');
  write(path.join(main, '.gsd.conf'), 'base = develop\nproviders = claude\nui_gates = off\n');
  write(path.join(main, '.planning/config.json'), '{"workflow":{"tdd_mode":true}}');
  for (const [f, t] of [['07-SPEC.md', '# R\n\n1. A thing.\n'], ['07-CONTEXT.md', 'x\n'], ['07-SCREENS.md', 'screens: no\n']] as const) write(path.join(main, '.planning/phases/07-thing', f), t);
  git(main, 'init', '-q', '-b', 'develop');
  git(main, 'add', '-A');
  gitAt(main, '2026-01-01T00:00:00Z', 'commit', '-q', '-m', 'init');
  const wt = path.join(tmp('planner-wt'), 'phase-7-thing');
  git(main, 'worktree', 'add', '-q', '-b', 'phase-7-thing', wt);
  write(path.join(main, '.gsd.conf'), 'base = develop\nproviders = claude\nui_gates = off\nplanner = gsdt\n');
  assert.equal(join(vals(out('7', wt), 'run')), 'gsdt-plan 7');
});

test('a file of the phase that is too big: one line on stderr, once for each size; --json has a field', () => {
  const R = tmp('sizes');
  git(R, 'init', '-q', '-b', 'develop');
  git(R, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-3-big');
  const pd = path.join(R, '.planning', 'phases', '03-big');
  write(path.join(R, '.gsd.conf'), 'base = develop\n');
  write(path.join(pd, '03-CONTEXT.md'), '# Context\n');
  git(R, 'add', '-A');
  git(R, 'commit', '-qm', 'phase');
  const run = (...a: string[]): Run => gsdt('flow-next', ['3', '--repo', R, ...a], { env: { GSD_TRACKER: undefined, CLAUDE_CODE_AUTO_COMPACT_WINDOW: undefined, GSD_COMPACT_AT: undefined } });
  const lines = (r: Run): string[] => r.stderr.split('\n').filter((l) => l.includes('⚠'));
  const small = run();
  assert.deepEqual(lines(small), [], 'all is well: nothing');
  assert.doesNotMatch(run('--json').stdout, /"sizes"/, 'nor a field');
  write(path.join(pd, '03-RESEARCH.md'), 'x'.repeat(70 * 1024));
  git(R, 'add', '-A');
  git(R, 'commit', '-qm', 'research');
  const j = JSON.parse(run('--json').stdout) as { step: string; note: string; sizes: { file: string; size: number; limit: number; unit: string }[] };
  assert.deepEqual(j.sizes, [{ file: '.planning/phases/03-big/03-RESEARCH.md', size: 70, limit: 64, unit: 'KiB' }]);
  assert.doesNotMatch(j.note, /RESEARCH/, 'the note stays as it was');
  const first = run();
  assert.equal(first.status, small.status);
  assert.equal(first.stdout, small.stdout, 'the step is the same');
  assert.equal(lines(first).length, 1, first.stderr);
  assert.match(first.stderr, /⚠ 03-RESEARCH\.md is 70 KiB \(limit 64\)/);
  assert.deepEqual(lines(run()), [], 'said once');
  assert.equal(git(R, 'status', '--porcelain').stdout, '', 'the list of what was said is not in the tree');
  write(path.join(pd, '03-RESEARCH.md'), 'x'.repeat(80 * 1024));
  assert.match(run().stderr, /03-RESEARCH\.md is 80 KiB/, 'it grew: said again');
  // all plans that are too big are one line
  for (const n of ['01', '02', '03']) write(path.join(pd, `03-${n}-PLAN.md`), 'a '.repeat(n === '03' ? 10 : 9000));
  const plans = lines(run());
  assert.equal(plans.length, 1, plans.join('\n'));
  assert.match(plans[0]!, /2 plans are over 8,000 words.*300,000.*: 03-01 \(9,000\), 03-02 \(9,000\)/);
  assert.deepEqual(lines(run()), []);
});

test('ui-pages: a UI-SPEC with page headings has its page files before the build; one with none changes nothing', () => {
  const D = tmp('pages');
  const pd = path.join(D, '.planning', 'phases', '05-shop'), spec = path.join(pd, '05-UI-SPEC.md');
  mkdirSync(pd, { recursive: true });
  git(D, 'init', '-q', '-b', 'develop');
  write(path.join(D, '.gsd.conf'), 'ui_gates = off\nflow = strict\n');
  write(path.join(pd, '05-CONTEXT.md'), 'c\n');
  write(path.join(D, '.planning', 'config.json'), '{"workflow":{"tdd_mode":true}}\n');
  write(path.join(pd, '05-LAYOUT.md'), 'pages: /a, /b\n');
  write(spec, '# s\n## Color\nred\n');
  gcommitIn(D, '2026-01-01T00:00:00Z');
  git(D, 'checkout', '-q', '-b', 'phase-5-shop');

  const next = (): string => { const r = nx('5', D); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const guard = (): Run => gsdt('worktree-guard', ['--command', 'gsd-execute-phase', '--args', '5', '--repo', D]);
  const agree = (): void => write(path.join(pd, '05-UI-AGREED.md'), `spec: ${domainHash(readFileSync(spec, 'utf8'))}\nby: o\n`);
  assert.match(next(), /^step=ui-agree$/m);
  agree();
  const plain = next();
  assert.match(plain, /^step=plan$/m);

  write(spec, '# s\n## Page: /a\none\n## Color\nred\n');
  rm(path.join(pd, '05-UI-AGREED.md'));
  let o = next();
  assert.match(o, /^step=ui-pages$/m);
  assert.match(o, /^note=05-LAYOUT\.md names \/b under pages:.*"## Page: \/b" heading/m);
  assert.doesNotMatch(o, /^(run|stop)=/m);
  agree();
  assert.match(next(), /^stop=.*the user agreed these words.*gsdt-ui agree 5/m, 'an agreed spec: the owner is asked');
  rm(path.join(pd, '05-UI-AGREED.md'));

  write(spec, '# s\n## Page: /a\none\n## Page: /b\ntwo\n## Color\nred\n');
  o = next();
  assert.match(o, /^step=ui-pages$/m, 'the files before the yes');
  agree();
  o = next();
  assert.match(o, /^run=gsdt-ui pages 5$/m);
  assert.match(o, /^then=commit \.planning\/phases\/05-shop\/05-ui$/m);
  assert.equal(gsdt('ui', ['pages', '5', '--repo', D]).status, 0);
  assert.equal(next(), plain, 'the files are there: as a spec with no heading');

  write(path.join(pd, '05-01-PLAN.md'), 'read 05-ui/page-c.md\n');
  assert.match(next(), /^step=review$/m, 'a plan is not stopped before the review and the replan, which can mend it');
  gcommitIn(D, '2026-01-02T00:00:00Z');
  let g = guard();
  assert.equal(g.status, 2, g.stderr);
  write(path.join(pd, '05-REVIEWS.md'), '## Codex Review\nfine\n');
  gcommitIn(D, '2026-01-03T00:00:00Z');
  write(path.join(pd, '05-01-PLAN.md'), 'read 05-ui/page-c.md again\n');
  gcommitIn(D, '2026-01-04T00:00:00Z');
  g = guard();
  assert.equal(g.status, 2);
  assert.match(g.stderr, /05-ui\/page-c\.md/, 'the guard holds the same rule');
  o = next();
  assert.match(o, /^step=ui-pages$/m, 'before the build');
  assert.match(o, /^note=05-01-PLAN\.md names 05-ui\/page-c\.md, which is not a file/m);

  write(path.join(pd, '05-01-PLAN.md'), 'read 05-ui/page-b.md\n');
  gcommitIn(D, '2026-01-05T00:00:00Z');
  g = guard();
  assert.equal(g.status, 0, g.stderr);
  write(spec, `${readFileSync(spec, 'utf8')}more\n`);
  agree();
  assert.match(next(), /^step=ui-pages$/m);
  assert.equal(guard().status, 2);

  // the build has begun: never stopped, and old copies are named
  write(path.join(pd, '05-02-PLAN.md'), 'read 05-ui/page-c.md\n');
  write(path.join(pd, '05-01-SUMMARY.md'), 's\n');
  o = next();
  assert.match(o, /^step=execute$/m);
  assert.match(o, /^note=.*05-ui\/ are older than 05-UI-SPEC\.md: run gsdt-ui pages 5 and commit/m);
  assert.equal(guard().status, 0);
});
