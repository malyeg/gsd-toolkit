// The guard's phase-flow rule (`flow = strict`) and its other rules.
//
// Builds a throwaway repo with a phase worktree branch checked out, feeds the guard the
// PreToolUse(Skill) payload Claude Code sends, and asserts exit codes: 0 = allowed, 2 = blocked.
// The rule is opt-in, so the first section proves a repo WITHOUT `flow = strict` is untouched.
// Port of tests/test-worktree-guard.sh. Run: node --test tests/node/worktree-guard.test.ts
import assert from 'node:assert/strict';
import { existsSync, accessSync, appendFileSync, constants, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, WIN, env, git, gitAt, gsdt, run, tmp, touch, write } from './g1-helpers.ts';
import { uiFixApproval, uiFixCheck, uiFixLook } from './ui-fixture.ts';
import type { Run } from './g1-helpers.ts';

let REPO = '';
let PDIR = '';
let lastErr = '';

type Extra = Record<string, string | undefined>;

/** The guard, as Claude's hook runs it (through the launcher). */
function guardRun(args: string[], input: string, e: Extra = {}): Run {
  const r = gsdt('worktree-guard', args, { input, env: e });
  lastErr = r.stderr;
  return r;
}
/** guard <skill> <args> → exit code, with the repo hook's payload. */
function guard(skill: string, args: string, e: Extra = {}): number {
  const payload = JSON.stringify({ tool_name: 'Skill', tool_input: { skill, args } });
  return guardRun([], payload, { CLAUDE_PROJECT_DIR: REPO, ...e }).status;
}
function allowed(label: string, skill: string, args: string, e: Extra = {}): void {
  const rc = guard(skill, args, e);
  assert.equal(rc, 0, `${label}: exit ${rc}: ${lastErr}`);
}
function blocked(label: string, skill: string, args: string, e: Extra = {}): void {
  const rc = guard(skill, args, e);
  assert.equal(rc, 2, `${label}: expected block (2), got ${rc}`);
}

// A repo on a phase-7 branch with an empty phase dir. `install = none` keeps rule 3 (deps installed)
// out of the picture.
function mkrepo(flow: string, branch: string, phaseDir: string): void {
  REPO = tmp('guard');
  git(REPO, 'init', '-q', '-b', 'develop');
  git(REPO, 'commit', '-q', '--allow-empty', '-m', 'init');
  write(path.join(REPO, '.gsd.conf'), `base = develop\ninstall = none\n${flow !== '' ? `flow = ${flow}\n` : ''}`);
  write(path.join(REPO, '.planning/config.json'), '{"workflow":{"tdd_mode":true}}');
  git(REPO, 'checkout', '-q', '-b', branch);
  PDIR = path.join(REPO, '.planning', 'phases', phaseDir);
  mkdirSync(PDIR, { recursive: true });
}
const rm = (...fs: string[]): void => {
  for (const f of fs) rmSync(f, { force: true });
};

test('flow unset — artifact gates are opt-in', () => {
  mkrepo('', 'phase-7-thing', '07-thing');
  allowed('plan-phase without CONTEXT passes', 'gsd-plan-phase', '7');
  allowed('execute-phase without REVIEWS passes', 'gsd-execute-phase', '7');
  allowed('secure-phase without REVIEW passes', 'gsd-secure-phase', '7');
  touch(path.join(PDIR, '07-UI-SPEC.md'));
  allowed('plan-phase with a UI-SPEC not yet agreed passes', 'gsd-plan-phase', '7');
  rm(path.join(PDIR, '07-UI-SPEC.md'));
});

test('flow = strict — plan-phase needs discuss', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  blocked('plan-phase without CONTEXT is blocked', 'gsd-plan-phase', '7');
  allowed('plan-phase --prd skips discuss', 'gsd-plan-phase', '7 --prd docs/x.md');
  touch(path.join(PDIR, '07-CONTEXT.md'));
  allowed('plan-phase with CONTEXT passes', 'gsd-plan-phase', '7');
  allowed('a number inside a path is not the phase', 'gsd-plan-phase', '--files src/v2/a.ts');
  blocked('…but a real other phase number still is', 'gsd-plan-phase', '2 --files src/v7/a.ts');
  allowed('discuss-phase itself is never gated', 'gsd-discuss-phase', '7');
});

test('flow = strict — plan-phase waits for the yes to the screens (ui-agree)', () => {
  const spec = path.join(PDIR, '07-UI-SPEC.md');
  write(spec, '# UI spec\n\n## /cart\n');
  blocked('UI-SPEC, no UI-AGREED.md → plan-phase blocked', 'gsd-plan-phase', '7');
  assert.ok(lastErr.includes('ui-agree is open'), `…the message names the step: ${lastErr}`);
  const r = gsdt('ui', ['agree', '7', '--repo', REPO, '--by', 'Mohamed: yes, these screens']);
  assert.equal(r.status, 0, `gsdt-ui agree: ${r.stderr}`);
  allowed('agreed → plan-phase allowed', 'gsd-plan-phase', '7');
  write(spec, '# UI spec\n\n## /cart\n## /checkout\n');
  blocked('UI-SPEC changed after the yes → blocked again', 'gsd-plan-phase', '7');
  touch(path.join(PDIR, '07-01-PLAN.md'));
  blocked('an existing plan does not supersede a recorded agreement', 'gsd-plan-phase', '7 --reviews');
  blocked('execute also waits for the changed screens to be agreed', 'gsd-execute-phase', '7');
  assert.ok(lastErr.includes('07-UI-SPEC.md changed after the user agreed it'), lastErr);
  rm(path.join(PDIR, '07-UI-AGREED.md'));
  allowed('legacy planned phase without an agreement keeps its flow', 'gsd-plan-phase', '7 --reviews');
  rm(spec, path.join(PDIR, '07-UI-AGREED.md'), path.join(PDIR, '07-01-PLAN.md'));
  allowed('no UI-SPEC → plan-phase allowed', 'gsd-plan-phase', '7');
});

test('a declared material UI deviation blocks execution while the agreed spec stays unchanged', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  touch(path.join(PDIR, '07-CONTEXT.md'));
  const spec = path.join(PDIR, '07-UI-SPEC.md');
  const plan = path.join(PDIR, '07-01-PLAN.md');
  const approval = path.join(PDIR, '07-UI-AGREED.md');
  const review = path.join(PDIR, '07-REVIEWS.md');
  write(spec, 'The tip chooser uses two columns at 320px with enlarged text.\n');
  const agree = () => gsdt('ui', ['agree', '7', '--repo', REPO, '--by', 'Ada: phone layout changes within the brief are approved']);
  assert.equal(agree().status, 0);
  const revision = readFileSync(approval, 'utf8').match(/^spec: ([0-9a-f]{64})$/m)?.[1];
  assert.ok(revision);
  write(plan, `---\nui_deviation_from: ${revision}\n---\n\nAt 320px use one column.\n`);
  write(review, '## Codex Review\n\n## 07-01\nCheck the approved layout.\n');
  blocked('execute waits while the approved spec and plan disagree', 'gsd-execute-phase', '7');
  assert.ok(lastErr.includes('07-01-PLAN.md proposes a material change'), lastErr);
  allowed('the planner may still work on the plan', 'gsd-plan-phase', '7 --reviews');
  const next = gsdt('flow-next', ['7', '--repo', REPO, '--all']);
  assert.match(next.stdout, /^step=replan$[\s\S]*^step=ui-agree$[\s\S]*^step=execute$/m);
  assert.match(next.stdout, /reconcile 07-UI-SPEC\.md with the plan and its acceptance criteria/);
  assert.equal(agree().status, 1, 'the old spec cannot be used to record approval of the deviation');
  write(spec, 'The tip chooser uses one column at 320px with enlarged text.\n');
  blocked('a spec edit alone does not settle the plan\'s change', 'gsd-execute-phase', '7');
  assert.ok(lastErr.includes('07-01-PLAN.md proposes a material change'), lastErr);
  const asPlanned = readFileSync(plan, 'utf8');
  assert.equal(agree().status, 0, 'the yes to the revised spec covers the change the plan names');
  assert.match(readFileSync(approval, 'utf8'), /^changes: [0-9a-f]{64}$/m);
  assert.equal(readFileSync(plan, 'utf8'), asPlanned, 'nobody writes in the plan for it');
  allowed('execute is available after the yes', 'gsd-execute-phase', '7');
  // a plan by gsd-core has no part of its own for it: work on the plan is no new change of the screens
  write(plan, `${asPlanned}\n- [x] Task 1\n\nDone, one word changed.\n`);
  const gap = path.join(PDIR, '07-02-PLAN.md');
  write(gap, '---\ngap_closure: true\n---\n\nA gap plan.\n');
  allowed('a ticked task and a gap plan ask nobody again', 'gsd-execute-phase', '7');
  rm(gap);
  const now = readFileSync(approval, 'utf8').match(/^spec: ([0-9a-f]{64})$/m)?.[1];
  write(plan, `---\nui_deviation_from: ${now}\n---\n\nAt 320px use three columns.\n`);
  blocked('a new change departs from the spec that was agreed last', 'gsd-execute-phase', '7');
  assert.ok(lastErr.includes('07-01-PLAN.md proposes a material change'), lastErr);
  const words = (what: string, more = '') => `---\nui_deviation_from: ${revision}\n---\n\n## Changes to the agreed screens\n\n${what}\n\n<tasks>\n${more}</tasks>\n`;
  write(plan, words('Two columns before, one column now.'));
  assert.equal(agree().status, 0);
  write(plan, words('Two columns before, one column now.', '- [x] Task 1\n'));
  allowed('the part in words counts, not what stands after it', 'gsd-execute-phase', '7');
  write(plan, words('Two columns before, three now.'));
  blocked('another change in that part asks again', 'gsd-execute-phase', '7');
  // written by gsdt-plan: the change has a part of its own, and only that part counts
  const table = (now: string, more = '') => `---\nui_deviation_from: ${revision}\n---\n\n${more}\n## Changes to the agreed screens\n\n| Task | Agreed | This plan |\n| --- | --- | --- |\n| 1 | two columns | ${now} |\n\n## Every proof\n\n${more}\n`;
  write(plan, table('one column'));
  assert.equal(agree().status, 0);
  write(plan, table('one column', 'a test more'));
  allowed('the same change in a plan mended elsewhere keeps its yes', 'gsd-execute-phase', '7');
  write(plan, table('no columns'));
  blocked('another change needs another yes', 'gsd-execute-phase', '7');
  // a phase from before: the plan's own mark, and a record with no word on changes
  write(plan, `---\nui_deviation_from: ${revision}\nui_deviation_resolved: true\n---\n\nAt 320px use one column.\n`);
  write(approval, readFileSync(approval, 'utf8').replace(/^changes: .*\n/m, ''));
  allowed('a phase under way with the older mark needs no second yes', 'gsd-execute-phase', '7');
  // no noted change: nothing in a plan ever asks
  write(plan, '---\nphase: 7\n---\n\nAt 320px use one column.\n');
  allowed('a plan with no noted change', 'gsd-execute-phase', '7');
  write(plan, '---\nphase: 7\n---\n\nAt 320px use nine columns.\n- [x] Task 1\n');
  allowed('whatever is edited in it', 'gsd-execute-phase', '7');
  rm(spec, plan, approval, review);
});

test('Claude sign-in errors keep strict execution blocked with session-specific guidance', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  touch(path.join(PDIR, '07-01-PLAN.md'));
  write(path.join(PDIR, '07-REVIEWS.md'), '## Claude Review\n\nNot logged in · Please run /login\n');
  blocked('login required', 'gsd-execute-phase', '7', { GSD_SESSION_PROVIDER: 'codex' });
  assert.match(lastErr, /claude auth status/);
  assert.doesNotMatch(lastErr, /delete it/);
});

test('flow = strict — execute-phase needs the cross-AI review', () => {
  // continues on the repo of the previous section (REPO / PDIR carry over)
  blocked('execute without REVIEWS is blocked', 'gsd-execute-phase', '7');
  allowed('execute --gaps-only skips it', 'gsd-execute-phase', '7 --gaps-only');
  const rev = path.join(PDIR, '07-REVIEWS.md');
  write(rev, '## Codex Review\n\nCodex review failed or returned empty output.\n');
  blocked('execute with a failed Codex review is blocked', 'gsd-execute-phase', '7');
  write(rev, '## Codex Review\n\n');
  blocked('execute with an empty Codex section is blocked', 'gsd-execute-phase', '7');
  write(rev, '## Codex Review\n\n## 07-01\nfinding\n\n---\n\n## Consensus Summary\n\nok\n');
  allowed('execute with ## plan sections in the review passes', 'gsd-execute-phase', '7');
  write(rev, '');
  blocked('execute with an empty REVIEWS (no reviewer section) is blocked', 'gsd-execute-phase', '7');
  write(rev, '# Reviews\nhand-written notes, no section\n');
  blocked('execute with a hand-written REVIEWS (no reviewer section) is blocked', 'gsd-execute-phase', '7');
  write(rev, '## Claude Review\n\nfindings\n');
  allowed('execute with one reviewer section (not the configured reviewer) passes', 'gsd-execute-phase', '7');
  // gsdt-plan's last look left a serious fault in the plan: written, not ready
  const plan = path.join(PDIR, '07-01-PLAN.md'), was = existsSync(plan) ? readFileSync(plan, 'utf8') : null;
  write(plan, '# Plan\n\n## Open: not ready to build\n\n- F4: an old name comes back\n\n## Every proof\n');
  blocked('execute waits for what the plan says is open', 'gsd-execute-phase', '7');
  assert.match(lastErr, /07-01-PLAN\.md still says what is open: an old name comes back/);
  allowed('a gap round after the build does not', 'gsd-execute-phase', '7 --gaps-only');
  write(plan, '# Plan\n\n## Every proof\n');
  allowed('execute with nothing open passes', 'gsd-execute-phase', '7');
  if (was === null) rm(plan); else write(plan, was);
});

test('flow = strict — secure-phase is the last gate', () => {
  blocked('secure without REVIEW is blocked', 'gsd-secure-phase', '7');
  touch(path.join(PDIR, '07-REVIEW.md'));
  blocked('secure without the test audit is blocked', 'gsd-secure-phase', '7');
  const val = path.join(PDIR, '07-VALIDATION.md');
  write(val, '---\nnyquist_compliant: false\n---\n');
  blocked("secure with the plan's draft VALIDATION is blocked", 'gsd-secure-phase', '7');
  const cfg = path.join(REPO, '.planning', 'config.json');
  write(cfg, '{"workflow":{"nyquist_validation":false}}');
  allowed('secure with nyquist_validation off passes', 'gsd-secure-phase', '7');
  rm(cfg);
  write(val, '---\nnyquist_compliant: true\n---\n');
  allowed('secure with REVIEW + audit, no screens, passes', 'gsd-secure-phase', '7');
  allowed('validate-phase itself is never gated', 'gsd-validate-phase', '7');
  touch(path.join(PDIR, '07-UI-SPEC.md'));
  blocked('secure with UI-SPEC but no UI-REVIEW is blocked', 'gsd-secure-phase', '7');
  touch(path.join(PDIR, '07-UI-REVIEW.md'));
  allowed('secure with UI-REVIEW passes', 'gsd-secure-phase', '7');
});

test('flow = strict — a recorded "screens: yes" holds the plan until the UI-SPEC and the yes', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  touch(path.join(PDIR, '07-CONTEXT.md'));
  allowed('no answer recorded: plan-phase passes', 'gsd-plan-phase', '7');
  assert.equal(gsdt('ui', ['screens', '7', 'yes', '--repo', REPO, '--by', 'the user']).status, 0);
  blocked('screens yes, no UI-SPEC → plan-phase blocked', 'gsd-plan-phase', '7');
  assert.ok(lastErr.includes('comes after the user\'s yes to the screens — the phase has screens (07-SCREENS.md) and no 07-UI-SPEC.md yet: /gsd-ui-phase first'), `…the why: ${lastErr}`);
  assert.ok(lastErr.includes('Run: gsdt-flow-next 7 and do the steps it names first (design-system and layout when open, then /gsd-ui-phase 7, then ui-agree)'), `…the way out: ${lastErr}`);
  write(path.join(PDIR, '07-UI-SPEC.md'), '# UI spec\n');
  blocked('a UI-SPEC, no yes → still blocked', 'gsd-plan-phase', '7');
  assert.ok(lastErr.includes('ui-agree is open: no 07-UI-AGREED.md'), lastErr);
  rm(path.join(PDIR, '07-UI-SPEC.md'));
  assert.equal(gsdt('ui', ['screens', '7', 'no', '--repo', REPO, '--by', 'the user']).status, 0);
  allowed('screens no → plan-phase passes', 'gsd-plan-phase', '7');
  assert.equal(gsdt('ui', ['screens', '7', 'yes', '--repo', REPO, '--by', 'the user']).status, 0);
  touch(path.join(PDIR, '07-01-PLAN.md'));
  allowed('a plan exists → never held to it', 'gsd-plan-phase', '7 --reviews');
});

test('flow = strict — execute: a REVIEWS.md with no reviewer section counts once the phase is past the review', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  touch(path.join(PDIR, '07-01-PLAN.md'));
  gitAt(REPO, '2026-01-01T10:00:00', 'add', '-A');
  gitAt(REPO, '2026-01-01T10:00:00', 'commit', '-q', '-m', 'plans');
  const rev = path.join(PDIR, '07-REVIEWS.md');
  write(rev, '# Reviews\nhand-written\n');
  blocked('no section, not committed, no SUMMARY → blocked', 'gsd-execute-phase', '7');
  gitAt(REPO, '2026-01-01T11:00:00', 'add', '-A');
  gitAt(REPO, '2026-01-01T11:00:00', 'commit', '-q', '-m', 'reviews');
  blocked('committed after the plans, no replan → blocked', 'gsd-execute-phase', '7');
  write(path.join(PDIR, '07-01-PLAN.md'), 'revised\n');
  gitAt(REPO, '2026-01-01T12:00:00', 'add', '-A');
  gitAt(REPO, '2026-01-01T12:00:00', 'commit', '-q', '-m', 'replan');
  allowed('a plan committed after it (the replan happened) → passes', 'gsd-execute-phase', '7');
  write(rev, '# Reviews\nnewer\n');
  gitAt(REPO, '2026-01-01T13:00:00', 'add', '-A');
  gitAt(REPO, '2026-01-01T13:00:00', 'commit', '-q', '-m', 'reviews again');
  blocked('a REVIEWS.md newer than every plan → blocked', 'gsd-execute-phase', '7');
  touch(path.join(PDIR, '07-01-SUMMARY.md'));
  allowed('a SUMMARY → passes', 'gsd-execute-phase', '7');
});

test('flow = strict — secure: a bare "## Validation Audit" heading is no audit, unless the phase is past validate', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  touch(path.join(PDIR, '07-REVIEW.md'));
  const val = path.join(PDIR, '07-VALIDATION.md');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit\n\n');
  blocked('a bare heading → blocked', 'gsd-secure-phase', '7');
  assert.ok(lastErr.includes('has a ## Validation Audit heading with nothing under it'), lastErr);
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit 2026-12-01\n\n| Metric | Count |\n|---|---|\n| Gaps found | 1 |\n');
  allowed('the heading and its table → passes', 'gsd-secure-phase', '7');
  write(val, '---\nnyquist_compliant: false\n---\n\n## Validation Audit\n');
  touch(path.join(PDIR, '07-SECURITY.md'));
  allowed('a bare heading in a phase past validate (07-SECURITY.md) → passes, as before', 'gsd-secure-phase', '7');
});

test('flow = strict — decimal phases and fresh claims', () => {
  mkrepo('strict', 'phase-7.1-fix', '7.1-fix');
  blocked('7.1 plan-phase without CONTEXT is blocked', 'gsd-plan-phase', '7.1');
  touch(path.join(PDIR, '7.1-CONTEXT.md'));
  allowed('7.1 plan-phase with CONTEXT passes', 'gsd-plan-phase', '7.1');
  mkrepo('strict', 'phase-8-new', '08-new');
  rmSync(PDIR, { recursive: true });
  blocked('missing phase dir cannot bypass discuss gate', 'gsd-plan-phase', '8');
  allowed('fresh phase can still discuss', 'gsd-discuss-phase', '8');
  allowed('GSD_SKIP_GUARD=1 bypasses', 'gsd-plan-phase', '8', { GSD_SKIP_GUARD: '1' });
  blocked('GSD_SKIP_GUARD=0 does not bypass', 'gsd-plan-phase', '8', { GSD_SKIP_GUARD: '0' });
});

test('flow = strict — zero-padded phase numbers (08/09 are not octal)', () => {
  mkrepo('strict', 'phase-8-pad', '08-pad');
  touch(path.join(PDIR, '08-CONTEXT.md'));
  allowed('plan-phase 08 in phase-8 worktree passes', 'gsd-plan-phase', '08');
  allowed('plan-phase 8 finds the 08-* dir', 'gsd-plan-phase', '8');
  mkrepo('strict', 'phase-09-legacy', '09-legacy');
  touch(path.join(PDIR, '09-CONTEXT.md'));
  allowed('phase from a phase-09-* branch pads correctly', 'gsd-plan-phase', '');
});

test('flow = strict — gsd-core decimal inserts are zero-padded (02.1)', () => {
  mkrepo('strict', 'phase-02.1-hotfix', '02.1-hotfix');
  blocked('02.1 plan-phase without CONTEXT is blocked', 'gsd-plan-phase', '02.1');
  touch(path.join(PDIR, '02.1-CONTEXT.md'));
  allowed('02.1 plan-phase with CONTEXT passes', 'gsd-plan-phase', '02.1');
  allowed('2.1 names the same phase as 02.1', 'gsd-plan-phase', '2.1');
  allowed('phase taken from a phase-02.1-* branch', 'gsd-discuss-phase', '');
  blocked('02.2 is still another phase', 'gsd-plan-phase', '02.2');
});

test('flow = strict — policy comes from the MAIN checkout, not the worktree copy', () => {
  mkrepo('', 'phase-7-thing', '07-thing'); // branch carries NO flow key
  git(REPO, 'add', '-A');
  git(REPO, 'commit', '-q', '-m', 'wt');
  const MAIN = REPO;
  const WT = path.join(tmp('wt'), 'wt');
  git(MAIN, 'checkout', '-q', 'develop');
  appendFileSync(path.join(MAIN, '.gsd.conf'), 'flow = strict\n'); // main turns it on later
  git(MAIN, 'worktree', 'add', '-q', WT, 'phase-7-thing');
  REPO = WT;
  PDIR = path.join(WT, '.planning', 'phases', '07-thing');
  mkdirSync(PDIR, { recursive: true });
  blocked('old worktree (no flow key in its .gsd.conf) is still gated', 'gsd-plan-phase', '7');
});

test('flow = strict — the older rules still fire first', () => {
  mkrepo('strict', 'phase-7-thing', '07-thing');
  blocked('wrong phase worktree is still blocked', 'gsd-plan-phase', '9');
});

test('install completion never bypasses strict gates', () => {
  write(path.join(REPO, '.gsd.conf'), 'base = develop\nflow = strict\ninstall = npm install\n');
  const status = path.join(REPO, '.gsd-install.status');
  write(status, 'ok\n');
  blocked('install ok still requires review', 'gsd-execute-phase', '7');
  write(path.join(PDIR, '07-REVIEWS.md'), '## Codex Review\n\nfindings\n');
  allowed('install ok and review permit execution', 'gsd-execute-phase', '7');
  mkdirSync(path.join(REPO, 'node_modules'), { recursive: true });
  write(status, 'running\n');
  blocked('partial node_modules cannot bypass running install', 'gsd-execute-phase', '7');
  write(status, 'fail\n');
  blocked('node_modules cannot bypass failed install', 'gsd-execute-phase', '7');
  write(status, 'ok\n');
  blocked('review in wrong phase is blocked', 'gsd-review', '--phase 9 --codex');
  blocked('flow in wrong phase is blocked', 'gsd-flow', '9');
  blocked('…by its skill name gsdt-flow too', 'gsdt-flow', '9');
  blocked('…and by its pre-0.8.0 name gsdw-flow', 'gsdw-flow', '9');
  blocked('a plugin-namespaced skill (gsd-core:gsd-review) is guarded', 'gsd-core:gsd-review', '--phase 9 --codex');
  blocked('omitted phase still enforces discuss gate', 'gsd-plan-phase', '');
  git(REPO, 'checkout', '-q', '-b', 'agent-untrusted');
  blocked('agent branch name alone is not an exemption', 'gsd-execute-phase', '7');
});

test('nested workers retain phase checks', () => {
  git(REPO, 'checkout', '-q', 'phase-7-thing');
  git(REPO, 'add', '.');
  git(REPO, 'commit', '-qm', 'artifacts');
  const PARENT = REPO;
  const NESTED = path.join(PARENT, '.claude', 'worktrees', 'worker');
  git(PARENT, 'worktree', 'add', '-q', '-b', 'agent-nested', NESTED);
  REPO = NESTED;
  PDIR = path.join(REPO, '.planning', 'phases', '07-thing');
  allowed('nested worker in same repository inherits phase', 'gsd-execute-phase', '7');
  blocked('nested worker cannot target another phase', 'gsd-execute-phase', '9');
  rm(path.join(PDIR, '07-REVIEWS.md'));
  blocked('nested worker still requires strict review', 'gsd-execute-phase', '7');
});

test('ui_gates — warn (default) never blocks', () => {
  mkrepo('', 'phase-5-shop', '05-shop');
  allowed('ui-phase without DESIGN/LAYOUT passes', 'gsd-ui-phase', '5');
  allowed('ui-review without SHOTS passes', 'gsd-ui-review', '5');
});

test('ui_gates = strict — ui-phase needs the design system and a chosen layout', () => {
  appendFileSync(path.join(REPO, '.gsd.conf'), 'ui_gates = strict\n');
  blocked('no DESIGN.md → blocked', 'gsd-ui-phase', '5');
  assert.ok(lastErr.includes('DESIGN.md'), `…the message names DESIGN.md: ${lastErr}`);
  const design = path.join(REPO, '.planning', 'design', 'DESIGN.md');
  write(design, '# Design\n<!-- gsd:design-stub -->\n');
  blocked('stub DESIGN.md → blocked', 'gsd-ui-phase', '5');
  write(design, '# Design\ntokens\n');
  blocked('filled DESIGN.md, no LAYOUT → blocked', 'gsd-ui-phase', '5');
  write(path.join(PDIR, '05-LAYOUT.md'), 'user: a shopper\ntasks: none a page to read\nsketch: .planning/sketches/001-shop\npages: /\n');
  const readme = path.join(REPO, '.planning', 'sketches', '001-shop', 'README.md');
  write(readme, '---\nwinner: null\n---\n');
  blocked('sketch without a winner → blocked', 'gsd-ui-phase', '5');
  write(readme, '---\nwinner: A\n---\n');
  allowed('design + the user + chosen sketch + pages → allowed', 'gsd-ui-phase', '5');
  write(path.join(PDIR, '05-LAYOUT.md'), 'sketch: .planning/sketches/001-shop\npages: /\n');
  blocked('no user:, no job → blocked', 'gsd-ui-phase', '5');
  assert.ok(lastErr.includes('the user, the jobs'), `…the message names the user and the jobs: ${lastErr}`);
  write(path.join(PDIR, '05-LAYOUT.md'), 'sketch: skip one button\n');
  blocked('sketch: skip <reason> alone, before the UI-SPEC → blocked (skip drops only the sketch)', 'gsd-ui-phase', '5');
  write(path.join(PDIR, '05-LAYOUT.md'), 'user: a shopper\ntasks: none a page to read\nsketch: skip one button\npages: /\n');
  allowed('sketch: skip <reason> with the user, the jobs and pages → allowed', 'gsd-ui-phase', '5');
});

test('ui_gates = strict — ui-review follows the check and the look and precedes approval', () => {
  const blockedWhy = (label: string, text: string): void => {
    const r = gsdt('worktree-guard', ['--command', 'gsd-ui-review', '--phase', '5', '--repo', REPO]);
    assert.ok(r.status === 2 && r.out.includes(text), `${label}: exit ${r.status}: ${r.out}`);
  };
  blockedWhy('no UI-CHECK.md → blocked, run gsdt-ui check', 'Run: gsdt-ui check 5');
  write(path.join(PDIR, '05-SHOTS.md'), 'taken: now\n');
  blockedWhy('0.3.x SHOTS.md alone → still blocked', 'never checked');
  rm(path.join(PDIR, '05-SHOTS.md'));
  uiFixCheck(PDIR, '05', 'failed');
  blockedWhy('a failed check → blocked', 'the check found 2 problem');
  uiFixCheck(PDIR, '05', 'passed', 'cap1', '0000000000000000000000000000000000000000');
  blockedWhy('code changed after the check → blocked', 'the code or 05-LAYOUT.md changed after the last check');
  uiFixCheck(PDIR, '05', 'passed');
  blockedWhy('check passed, no look → blocked', 'Run: gsdt-ui look 5');
  uiFixLook(PDIR, '05', 'cap1', 'ok', 'R1 R2');
  blockedWhy('a look with rules deleted → blocked', 'lines without an answer');
  uiFixLook(PDIR, '05');
  allowed('complete check and look allow review before approval', 'gsd-ui-review', '5');
  uiFixApproval(PDIR, '05', 'cap0');
  allowed('approval from an older capture allows a review of the current pictures', 'gsd-ui-review', '5');
  rm(path.join(PDIR, '05-UI-APPROVAL.md'));
  write(path.join(PDIR, '05-UI-CHECK.md'), '---\nstatus: skipped\nskipped: no browser here\n---\n');
  allowed('a skipped check permits review before the approval decision', 'gsd-ui-review', '5');
  allowed('other commands are not UI-gated', 'gsd-plan-phase', '5');
  rm(path.join(PDIR, '05-UI-CHECK.md'), path.join(PDIR, '05-UI-LOOK.md'), path.join(PDIR, '05-UI-APPROVAL.md'));
  const r = gsdt('worktree-guard', ['--command', 'gsd-ui-review', '--phase', '5', '--repo', REPO], { env: { GSD_SKIP_GUARD: '1' } });
  assert.equal(r.status, 0, 'GSD_SKIP_GUARD=1 still escapes');
});

test('ui_gates = strict — verify-work needs the check and the look, not the approval', () => {
  const blockedWhy = (label: string, text: string): void => {
    const r = gsdt('worktree-guard', ['--command', 'gsd-verify-work', '--phase', '5', '--repo', REPO]);
    assert.ok(r.status === 2 && r.out.includes(text), `${label}: exit ${r.status}: ${r.out}`);
  };
  blockedWhy('no UI-CHECK.md → blocked, run gsdt-ui check', 'Run: gsdt-ui check 5');
  uiFixCheck(PDIR, '05', 'passed');
  blockedWhy('check passed, no look → blocked', 'Run: gsdt-ui look 5');
  uiFixLook(PDIR, '05');
  allowed('check + look, no approval yet → allowed', 'gsd-verify-work', '5');
  rm(path.join(PDIR, '05-UI-CHECK.md'), path.join(PDIR, '05-UI-LOOK.md'), path.join(PDIR, '05-LAYOUT.md'));
  allowed('a phase without screens → allowed', 'gsd-verify-work', '5');
});

// ── rule 0 ───────────────────────────────────────────────────────────────────
// gg <payload> [extra guard args] → exit code; no project dir in the env, so the payload's cwd
// decides, as in a user hook
const gg = (payload: string, ...extra: string[]): number => guardRun(['--global', ...extra], payload).status;
const gis = (label: string, got: number, want: number): void => assert.equal(got, want, `${label}: expected ${want}, got ${got}: ${lastErr}`);
const upe = (cmd: string, cwd: string): string =>
  JSON.stringify({ hook_event_name: 'UserPromptExpansion', expansion_type: 'slash_command', command_name: cmd, command_args: '', cwd, prompt: `/${cmd}` });
const skl = (skill: string, cwd: string): string => JSON.stringify({ tool_name: 'Skill', tool_input: { skill, args: '' }, cwd });
const BARE = tmp('bare');
git(BARE, 'init', '-q', '-b', 'main');

/** A PATH that holds only these tools (symlinks to the real ones), where symlinks exist. */
function pathWith(tools: string[]): string {
  const dir = tmp('toolpath');
  const where = (c: string): string | null => {
    for (const d of (process.env.PATH ?? '').split(path.delimiter)) {
      const p = path.join(d, c);
      try {
        accessSync(p, constants.X_OK);
        return p;
      } catch {
        // not in this dir
      }
    }
    return null;
  };
  for (const c of tools) {
    const p = c === 'node' ? process.execPath : where(c);
    if (p) symlinkSync(p, path.join(dir, c));
  }
  return dir;
}
/** The bash launcher (bin/gsdt-worktree-guard) with an exact PATH: the hook's own entry on POSIX. */
function guardBin(args: string[], input: string, pathVar: string, e: Extra = {}): Run {
  const r = run(path.join(PKG, 'bin', 'gsdt-worktree-guard'), args, { input, fullEnv: { ...env(e), PATH: pathVar } });
  lastErr = r.stderr;
  return r;
}

test('rule 0 — /gsd-new-project only after gsdt-init (--global = the user-level hook)', () => {
  gis('typed /gsd-new-project in a repo without .gsd.conf → blocked', gg(upe('gsd-new-project', BARE)), 2);
  assert.ok(lastErr.includes('Run gsdt-init'), `…and says to run gsdt-init: ${lastErr}`);
  gis('the namespaced /gsd:new-project → blocked too', gg(upe('gsd:new-project', BARE)), 2);
  gis('the Skill tool calling gsd-ingest-docs → blocked', gg(skl('gsd-ingest-docs', BARE)), 2);
  gis('…in its plugin form gsd-core:gsd-ingest-docs → blocked', gg(skl('gsd-core:gsd-ingest-docs', BARE)), 2);
  mkdirSync(path.join(BARE, 'src'), { recursive: true });
  gis('a subdirectory of that repo → blocked', gg(upe('gsd-new-project', path.join(BARE, 'src'))), 2);
  gis('other GSD commands in a non-toolkit repo → allowed', gg(upe('gsd-plan-phase', BARE)), 0);
  gis('non-GSD commands → allowed', gg(upe('review', BARE)), 0);
  gis('an unreadable payload → allowed (fails open)', gg('not json'), 0);
  // a hook an older release left in ~/.gemini: its payload is not read any more
  gis('an old Gemini activate_skill payload → allowed (Gemini is gone)', gg('{"tool_name":"activate_skill","tool_input":{"name":"gsd-new-project"}}'), 0);
  gis('GSD_SKIP_GUARD=1 escapes', guardRun(['--global'], upe('gsd-new-project', BARE), { GSD_SKIP_GUARD: '1' }).status, 0);
  write(path.join(BARE, '.gsd.conf'), 'install = none\n');
  gis('after gsdt-init (.gsd.conf) → allowed', gg(upe('gsd-new-project', BARE)), 0);
  mkrepo('', 'phase-7-thing', '07-thing');
  gis('--global skips the phase rules (plan-phase on a phase branch)', gg(upe('gsd-plan-phase', REPO)), 0);
  allowed('the repo hook: new-project in a set-up repo passes', 'gsd-new-project', '');
  rm(path.join(BARE, '.gsd.conf')); // the next section runs without it
});

// A PATH without jq (and without Python): the guard reads the payload itself, including the cwd. It
// needs node, which is linked in. (The bash launcher, with an exact PATH of symlinks: POSIX only.)
test('rule 0 — a PATH without jq', { skip: WIN && 'builds a PATH of symlinked tools to run the bash launcher: symlinks need privileges on Windows' }, () => {
  const NOJQ = pathWith(['bash', 'cat', 'dirname', 'sed', 'head', 'grep', 'git', 'tr', 'awk', 'env', 'readlink', 'node']);
  gis('no jq, no python: the guard reads the cwd of the payload too → blocked', guardBin(['--global'], upe('gsd-new-project', BARE), NOJQ).status, 2);
});

test('rule 0 — gsdt-flow / gsdw-flow are the guard\'s gsd-flow', () => {
  // the flow skill by both names (gsdw-flow: a session started before 0.8.0) is the guard's gsd-flow:
  // feature work, so blocked on the base branch of a set-up repo, and blocked in a phase worktree for
  // another phase
  mkrepo('', 'phase-7-thing', '07-thing');
  git(REPO, 'checkout', '-q', 'develop');
  const viaRepo = (skill: string, args: string): number =>
    guardRun([], JSON.stringify({ tool_name: 'Skill', tool_input: { skill, args } }), { CLAUDE_PROJECT_DIR: REPO }).status;
  for (const fs of ['gsdt-flow', 'gsdw-flow']) {
    gis(`the guard treats ${fs} as gsd-flow: feature work on the base → blocked`, viaRepo(fs, '7'), 2);
    assert.ok(lastErr.includes('is feature work'), `…as gsd-flow (${fs}) and says so: ${lastErr}`);
  }
  git(REPO, 'checkout', '-q', 'phase-7-thing');
  for (const fs of ['gsdt-flow', 'gsdw-flow']) {
    gis(`${fs} for another phase in a phase worktree → blocked (gsd-flow)`, viaRepo(fs, '9'), 2);
    gis(`${fs} for the matching phase → allowed`, viaRepo(fs, '7'), 0);
  }
});

// no node on PATH: the guard cannot read anything, so it blocks (fail closed); the user-level
// --global hook lets it through like an unreadable payload. (The bash launcher's own fallback.)
test('rule 0 — no node on PATH', { skip: WIN && 'builds a PATH of symlinked tools to run the bash launcher: symlinks need privileges on Windows' }, () => {
  const NONODE = pathWith(['bash', 'cat', 'dirname', 'sed', 'head', 'grep', 'git', 'tr', 'awk', 'env', 'readlink']);
  const payload = skl('gsd-plan-phase', REPO);
  gis('no node: the guard blocks (exit 2)', guardBin([], payload, NONODE).status, 2);
  assert.ok(lastErr.includes('needs Node.js'), `…and says it needs Node.js: ${lastErr}`);
  gis('no node: --global lets it through (exit 0, silent)', guardBin(['--global'], payload, NONODE).status, 0);
  assert.equal(lastErr, '', '…without a word');
  gis('no node: GSD_SKIP_GUARD=1 still escapes', guardBin([], payload, NONODE, { GSD_SKIP_GUARD: '1' }).status, 0);
});

test('rule 0b — GSD skills that clash with the worktree model (set-up repos)', () => {
  mkrepo('', 'phase-7-thing', '07-thing');
  const says = (text: string, label: string): void => assert.ok(lastErr.includes(text), `…${label}: ${lastErr}`);
  blocked('/gsd-autonomous is blocked', 'gsd-autonomous', '');
  says('gsdt-start', 'and names gsdt-start instead');
  blocked('/gsd-manager is blocked', 'gsd-manager', '');
  blocked('/gsd-workspace is blocked', 'gsd-workspace', '--new feature');
  blocked('/gsd-workstreams is blocked', 'gsd-workstreams', 'create x');
  blocked('/gsd-phase (add) is blocked', 'gsd-phase', 'checkout flow');
  says('gsdt-start -n', 'and names gsdt-start -n');
  blocked('/gsd-phase --insert is blocked', 'gsd-phase', '--insert 7 hotfix');
  says('gsdt-start --insert', 'and names gsdt-start --insert');
  blocked('/gsd-phase --remove is blocked', 'gsd-phase', '--remove 9');
  says('renumbers', 'and says why');
  git(REPO, 'checkout', '-q', 'develop');
  allowed('/gsd-phase --edit on the base passes', 'gsd-phase', '--edit 7');
  blocked('…but --remove with --edit is still blocked', 'gsd-phase', '--remove 3 --edit');
  blocked('…and --edit --insert is still blocked', 'gsd-phase', '--edit --insert 3 x');
  blocked('/gsd-autonomous on the base is blocked too', 'gsd-autonomous', '');
  allowed('GSD_SKIP_GUARD=1 escapes', 'gsd-autonomous', '', { GSD_SKIP_GUARD: '1' });
  git(REPO, 'checkout', '-q', 'phase-7-thing');
  blocked('/gsd-phase --edit off the base is blocked (rule 1)', 'gsd-phase', '--edit 7');
  gis('--global: typed /gsd-autonomous in a set-up repo → blocked', gg(upe('gsd-autonomous', REPO)), 2);
  git(REPO, 'checkout', '-q', 'develop');
  gis('--global: typed feature work on the base of a set-up repo → blocked (all rules apply)', gg(upe('gsd-discuss-phase', REPO)), 2);
  gis('--global: /gsd-autonomous in a repo without .gsd.conf → allowed', gg(upe('gsd-autonomous', BARE)), 0);
});

// Codex's UserPromptSubmit hook (gsdt-setup --agent codex): the typed text in `prompt`; a first word
// $gsd-x or /gsd-x is the command, the rest its args. Anything else passes.
const cdx = (prompt: unknown, cwd: string): string =>
  JSON.stringify({ session_id: 's', transcript_path: null, cwd, hook_event_name: 'UserPromptSubmit', model: 'gpt-5', permission_mode: 'default', turn_id: 't', prompt });

test('milestone hooks run a deep read-only audit before archival in managed base checkouts', () => {
  const repo = tmp('milestone');
  git(repo, 'init', '-q', '-b', 'main');
  write(path.join(repo, '.gsd.conf'), 'base = main\n');
  const prose = 'Retain every customer exception when importing records.';
  const plan = '.planning/phases/01-one/01-PLAN.md';
  write(path.join(repo, plan), prose);
  write(path.join(repo, '.planning/PROJECT.md'), prose);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'milestone');
  for (const input of [cdx('$gsd-complete-milestone v1.0', repo), upe('gsd-complete-milestone', repo),
    skl('gsd-core:gsd-complete-milestone', repo)]) {
    const result = guardRun(['--global'], input);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /gsdt-compact.*before milestone[^]*1 repeated passage/);
    assert.match(result.stdout, /gsdt-compact --deep --verbose/);
    assert.doesNotMatch(result.stdout, /--apply|--auto|Retain every customer/);
  }
  const skill = { ...JSON.parse(skl('gsd-complete-milestone', repo)), hook_event_name: 'PreToolUse' };
  const preTool = guardRun(['--global'], JSON.stringify(skill));
  const context = JSON.parse(preTool.stdout).hookSpecificOutput;
  assert.equal(context.hookEventName, 'PreToolUse');
  assert.match(context.additionalContext, /1 repeated passage/);
  assert.equal(readFileSync(path.join(repo, plan), 'utf8'), prose);
  assert.equal(git(repo, 'status', '--porcelain').stdout, '');
  for (const input of [cdx('$gsd-audit-milestone', repo), upe('gsd-complete-milestone', BARE),
    cdx('explain $gsd-complete-milestone', repo)]) {
    assert.equal(guardRun(['--global'], input).stdout, '');
  }
  write(path.join(repo, 'CLAUDE.md'), 'old project rules');
  const blocked = guardRun(['--global'], cdx('$gsd-complete-milestone v1.0', repo));
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /gsdt-migrate --instructions/);
  assert.equal(blocked.stdout, '');
  rm(path.join(repo, 'CLAUDE.md'));
  git(repo, 'checkout', '-qb', 'phase-1-one');
  assert.equal(guardRun(['--global'], cdx('$gsd-complete-milestone', repo)).stdout, '');
});

test('Codex prompts — rule 0 outside a set-up repo, every rule inside one, the rest passes', () => {
  const B = tmp('cdxbare');
  git(B, 'init', '-q', '-b', 'main');
  gis('$gsd-new-project before gsdt-init → blocked', gg(cdx('$gsd-new-project', B)), 2);
  assert.match(lastErr, /^BLOCKED: \$gsd-new-project needs the gsd-toolkit setup first/, `names the $ form: ${lastErr}`);
  assert.ok(lastErr.includes('Run gsdt-init'), lastErr);
  gis('/gsd-ingest-docs typed in Codex → blocked', gg(cdx('/gsd-ingest-docs docs/', B)), 2);
  gis('leading blank lines are skipped', gg(cdx('\n  $gsd-new-project', B)), 2);
  gis('plain words → allowed', gg(cdx('set up a new project please', B)), 0);
  gis('a skill named later in the text → allowed', gg(cdx('what does $gsd-new-project do?', B)), 0);
  gis('gsdt-start\'s launch sentence → allowed', gg(cdx('Use the gsdt-flow skill to drive phase 3. Start by running gsdt-flow-next 3 and obey every reported gate.', B)), 0);
  gis('gsdt-start\'s launch line (the skill call first) outside a set-up repo → allowed', gg(cdx('$gsdt-flow 3 — drive phase 3: start by running gsdt-flow-next 3 and obey every reported gate.', B)), 0);
  gis('another phase command outside a set-up repo → allowed (rule 0 only)', gg(cdx('$gsd-plan-phase 3', B)), 0);
  gis('$gsd-new-project-ish name is not gsd-new-project → allowed', gg(cdx('$gsd-new-projects', B)), 0);
  gis('a prompt that is not text → allowed (fails open)', gg(cdx(42, B)), 0);
  gis('no prompt at all → allowed (fails open)', gg(JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: B })), 0);
  gis('an unreadable payload → allowed', gg('{"hook_event_name":"UserPromptSubmit",'), 0);
  // inside a set-up repo: every rule
  mkrepo('strict', 'phase-3-thing', '03-thing');
  gis('$gsd-plan-phase 3 with no CONTEXT (flow = strict) → blocked', gg(cdx('$gsd-plan-phase 3', REPO)), 2);
  assert.match(lastErr, /^BLOCKED \(flow = strict\): \$gsd-plan-phase 3 needs 03-CONTEXT\.md/, lastErr);
  assert.match(lastErr, /Run: \$gsd-discuss-phase 3 /, `the skill to run instead is named the $ way: ${lastErr}`);
  gis('plain words in a set-up repo → allowed', gg(cdx('how is phase 3 going?', REPO)), 0);
  gis('$gsd-plan-phase for another phase in this worktree → blocked', gg(cdx('$gsd-plan-phase 4', REPO)), 2);
  touch(path.join(PDIR, '03-CONTEXT.md'));
  gis('…with CONTEXT → allowed', gg(cdx('$gsd-plan-phase 3', REPO)), 0);
  git(REPO, 'checkout', '-q', 'develop');
  gis('$gsdt-flow 3 on the base → blocked (it is gsd-flow)', gg(cdx('$gsdt-flow 3', REPO)), 2);
  assert.match(lastErr, /\$gsdt-flow is feature work/, lastErr);
  assert.ok(lastErr.includes('.gsd/INSTRUCTIONS.md'), `a path keeps its slash: ${lastErr}`);
  gis('$gsd-autonomous in a set-up repo → blocked (rule 0b)', gg(cdx('$gsd-autonomous', REPO)), 2);
  gis('$gsd-progress → allowed', gg(cdx('$gsd-progress', REPO)), 0);
  // a Claude payload's texts keep the / form
  gis('Claude: typed /gsdt-flow 3 on the base → blocked', gg(upe('gsdt-flow', REPO)), 2);
  assert.match(lastErr, /\/gsdt-flow is feature work/, lastErr);
});

test('legacy root CLAUDE.md blocks phase work in every provider', () => {
  mkrepo('', 'phase-7-thing', '07-thing');
  const legacy = path.join(REPO, 'CLAUDE.md');
  write(legacy, '# Legacy project instructions\n');
  const subdir = path.join(REPO, 'src');
  mkdirSync(subdir);
  const paths = [
    ['Claude Skill hook', () => guardRun([], skl('gsd-plan-phase', subdir), { GSD_SESSION_PROVIDER: 'claude' })],
    ['Claude prompt expansion hook', () => guardRun(['--global'], upe('gsdt-flow', subdir), { GSD_SESSION_PROVIDER: 'claude' })],
    ['Codex prompt hook', () => guardRun(['--global'], cdx('$gsd-execute-phase 7', subdir), { GSD_SESSION_PROVIDER: 'codex', CLAUDE_PROJECT_DIR: BARE })],
    ['explicit command', () => guardRun(['--command', 'gsd-plan-phase', '--phase', '7', '--repo', subdir], '', { GSD_SESSION_PROVIDER: 'codex' })],
  ] as const;
  for (const [label, invoke] of paths) {
    const result = invoke();
    assert.equal(result.status, 2, label);
    assert.match(result.stderr, /CLAUDE\.md/, label);
    assert.match(result.stderr, /gsdt-migrate --instructions/, label);
  }
  for (const command of ['gsd-new-project', 'gsd-ingest-docs', 'gsd-phase --edit 7']) {
    const result = guardRun(['--global'], cdx('$' + command, subdir));
    assert.equal(result.status, 2, command);
    assert.match(result.stderr, /gsdt-migrate --instructions/, command);
  }
  gis('normal prompts still pass', gg(cdx('what is next?', subdir)), 0);
  gis('progress remains available', gg(cdx('$gsd-progress', subdir)), 0);
  gis('explicit bypass still passes', guardRun(['--global'], cdx('$gsd-plan-phase 7', subdir), { GSD_SKIP_GUARD: '1' }).status, 0);
  const unconfigured = tmp('legacy-unconfigured');
  git(unconfigured, 'init', '-q', '-b', 'main');
  write(path.join(unconfigured, 'CLAUDE.md'), '# Other repository instructions\n');
  gis('global hook leaves unconfigured repositories alone', gg(cdx('$gsd-plan-phase 7', unconfigured)), 0);
  rm(legacy);
  for (const [label, invoke] of paths) assert.equal(invoke().status, 0, label);
});

test('BLOCKED texts name /gsdt-flow, the skill that exists, not /gsd-flow', () => {
  mkrepo('', 'phase-7-thing', '07-thing');
  git(REPO, 'checkout', '-q', 'develop'); // the base branch: feature work is refused here
  for (const skill of ['gsdt-flow', 'gsdw-flow']) {
    blocked(`${skill} on the base branch`, skill, '7');
    assert.match(lastErr, /\/gsdt-flow is feature work/, `${skill}: names /gsdt-flow: ${lastErr}`);
    assert.doesNotMatch(lastErr, /\/gsd-flow/, `${skill}: never /gsd-flow: ${lastErr}`);
  }
});

test('/gsd-verify-work on the base branch only for a merged phase that was never marked complete (doctor T027)', () => {
  mkrepo('', 'phase-7-thing', '07-thing');
  write(path.join(PDIR, '07-01-PLAN.md'), 'x\n');
  write(path.join(PDIR, '07-01-SUMMARY.md'), 'x\n');
  write(path.join(REPO, '.planning', 'ROADMAP.md'), '# Roadmap\n\n- [ ] **Phase 7: Thing**\n- [ ] **Phase 8: Next**\n');
  git(REPO, 'checkout', '-q', 'develop');
  blocked('phase 7 still has its branch: verify it in the worktree', 'gsd-verify-work', '7');
  git(REPO, 'branch', '-q', '-D', 'phase-7-thing');
  allowed('merged, every plan ran, row not ticked → allowed on the base', 'gsd-verify-work', '7');
  allowed('…zero-padded too', 'gsd-verify-work', '07');
  blocked('phase 8 (no plans ran) is still feature work', 'gsd-verify-work', '8');
  blocked('other feature work on phase 7 stays blocked', 'gsd-plan-phase', '7');
  gis('--global: typed /gsd-verify-work 7 → allowed', gg(JSON.stringify({ hook_event_name: 'UserPromptExpansion', expansion_type: 'slash_command', command_name: 'gsd-verify-work', command_args: '7', cwd: REPO, prompt: '/gsd-verify-work 7' })), 0);
  write(path.join(REPO, '.planning', 'ROADMAP.md'), '# Roadmap\n\n- [x] **Phase 7: Thing**\n');
  blocked('once ticked, back to the rule', 'gsd-verify-work', '7');
});
