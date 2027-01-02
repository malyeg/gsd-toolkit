// The late steps first, then one check round, then the yes (docs/plan-late-screens.md, piece 2), black box:
// src/late.ts lateScreens through gsdt-flow-next and the guard. Throwaway repos with a throwaway HOME.
// Run: node --test tests/node/late-steps.test.ts
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { uiFinishGate, uiGate, uiInputsState } from '../../src/ui.ts';
import { git, gsdt, tmp, touch, vals, write } from './g1-helpers.ts';
import { uiFixAccept, uiFixApproval, uiFixCheck, uiFixLook } from './ui-fixture.ts';

const VALIDATION = '---\nphase: 5\nstatus: complete\nnyquist_compliant: true\n---\n# Validation\n\n## Requirement to test map\n\n| Requirement | Test |\n|---|---|\n| R1 | tests/a.test.js |\n';
/** Phase 5 with screens: built, checked, looked at, tested as the owner, walked, reviewed. Open: validate, secure and the yes. */
function phase(name: string, conf = ''): { main: string; wt: string; pd: string; f: (n: string) => string; save: (m?: string) => void; look: (cap?: string) => void } {
  const main = tmp(name);
  git(main, 'init', '-q', '-b', 'develop');
  write(path.join(main, '.gsd.conf'), `base = develop\ninstall = none\n${conf}`);
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 5: Shop\n\n**Goal**: buy things\n');
  write(path.join(main, 'app.js'), '1\n');
  write(path.join(main, 'README.md'), '# Shop\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'plan');
  const wt = `${main}-phase-5`;
  git(main, 'worktree', 'add', '-q', '-b', 'phase-5-shop', wt);
  const pd = path.join(wt, '.planning/phases/05-shop'), f = (n: string): string => path.join(pd, `05-${n}.md`);
  for (const x of ['CONTEXT', 'UI-SPEC', '01-PLAN', '01-SUMMARY', 'REVIEWS', 'VERIFICATION']) touch(f(x));
  write(f('SPEC'), '# Requirements\n\n1. A thing can be bought.\n');
  write(f('LAYOUT'), 'user: staff\nsketch: skip x\npages: /\ntasks: none owner agreed\n');
  const save = (m = 'work'): void => { git(wt, 'add', '-A'); git(wt, 'commit', '-qm', m, '--allow-empty'); };
  save('built');
  const look = (cap = 'cap1'): void => { uiFixCheck(pd, '05', 'passed', cap, uiInputsState(wt, pd, '05')); uiFixLook(pd, '05', cap); uiFixAccept(wt, pd, '05', { capture: cap }); write(f('UI-REVIEW'), `---\ncapture: ${cap}\n---\nfine\n`); };
  look();
  write(f('UAT'), '---\nstatus: complete\n---\nwalked\n');
  write(f('REVIEW'), '---\nstatus: clean\n---\nfine\n');
  save('checked');
  return { main, wt, pd, f, save, look };
}
const next = (wt: string, ...a: string[]): string => gsdt('flow-next', ['5', '--repo', wt, ...a], { env: { GSD_TRACKER: undefined } }).stdout;
const step = (wt: string): string => vals(next(wt), 'step')[0] ?? '';
const all = (wt: string): string[] => vals(next(wt, '--all'), 'step');
const guard = (wt: string, cmd: string): { status: number; out: string } => { const r = gsdt('worktree-guard', ['--command', cmd, '--args', '5', '--repo', wt]); return { status: r.status, out: r.out }; };
const late = (p: ReturnType<typeof phase>): void => { write(p.f('VALIDATION'), VALIDATION); write(p.f('SECURITY'), '---\nthreats_open: 0\n---\nfine\n'); p.save('validated and secured'); };

test('the yes comes after validate and secure', () => {
  const p = phase('order');
  assert.equal(step(p.wt), 'validate', next(p.wt));
  assert.deepEqual(all(p.wt).filter((x) => x !== 'done' && x !== 'film'), ['validate', 'secure', 'ui-approve']);
  late(p);
  assert.equal(step(p.wt), 'ui-approve');
});

test('only code changed after a whole round: the screens wait until secure is done, then one round, then the yes', () => {
  const p = phase('waits');
  write(path.join(p.wt, 'app.js'), '2\n'); p.save('a late mend');
  assert.match(uiGate(p.wt, p.pd, '05'), /^ui-check\|stale/, 'the check is old all the same');
  assert.equal(step(p.wt), 'validate', next(p.wt));
  const steps = all(p.wt);
  assert.deepEqual(steps.slice(0, 2), ['validate', 'secure'], steps.join(' '));
  assert.ok(steps.indexOf('ui-check') > steps.indexOf('secure') && steps.indexOf('acceptance') > steps.indexOf('ui-look') && steps.indexOf('ui-approve') > steps.indexOf('acceptance'), steps.join(' '));
  assert.equal(steps.filter((x) => x === 'ui-check').length, 1, 'one round');
  write(p.f('VALIDATION'), VALIDATION); p.save();
  assert.equal(step(p.wt), 'secure');
  late(p);
  assert.equal(step(p.wt), 'ui-check', 'never done, and never the yes, with an old check');
  assert.equal(uiFinishGate(p.main, 'phase-5-shop', p.wt).ok, true, 'ui_gates = warn only warns');
});

test('a file that verify-work writes does not start the round by itself', () => {
  const p = phase('own');
  rmSync(p.f('UAT')); p.save();
  assert.equal(step(p.wt), 'verify-work');
  write(path.join(p.wt, 'README.md'), '# Shop\n\nHow to update it.\n'); write(p.f('UAT'), '---\nstatus: complete\n---\nwalked\n'); p.save('verify-work and its note');
  assert.equal(step(p.wt), 'validate');
  late(p);
  assert.equal(step(p.wt), 'ui-check', 'once, after secure');
});

test('what does not wait: a check that failed, an open look, a changed layout, changed requirements, an owner test of other pictures', () => {
  const p = phase('first');
  const old = (m: string): void => { write(path.join(p.wt, 'app.js'), `${m}\n`); p.save(m); };
  uiFixCheck(p.pd, '05', 'failed', 'cap1', uiInputsState(p.wt, p.pd, '05')); old('failed');
  assert.equal(step(p.wt), 'ui-check', 'a check that failed');
  p.look(); uiFixLook(p.pd, '05', 'cap0'); old('look');
  assert.equal(step(p.wt), 'ui-check', 'a look at older pictures');
  p.look(); write(p.f('UI-LOOK'), readFileSync(p.f('UI-LOOK'), 'utf8').replace(/: ok — .*/, ': bad — too small')); old('bad');
  assert.equal(step(p.wt), 'ui-check', 'a bad line');
  p.look(); uiFixAccept(p.wt, p.pd, '05', { capture: 'cap0' }); old('accept');
  assert.equal(step(p.wt), 'ui-check', 'an owner test of other pictures');
  p.look(); write(p.f('SPEC'), '# Requirements\n\n1. Another thing.\n'); old('spec');
  assert.equal(step(p.wt), 'ui-check', 'changed requirements');
  write(p.f('SPEC'), '# Requirements\n\n1. A thing can be bought.\n'); p.look(); write(p.f('LAYOUT'), 'user: staff\nsketch: skip x\npages: /, /new\ntasks: none owner agreed\n'); old('layout');
  assert.equal(step(p.wt), 'ui-check', 'a changed layout');
  p.look(); old('code');
  write(p.f('UAT'), '---\nstatus: complete\n---\nwalked again\n'); p.save();
  assert.equal(step(p.wt), 'validate', 'only code');
  rmSync(p.f('UI-CHECK')); p.save();
  assert.equal(step(p.wt), 'ui-check', 'no check');
});

test('the guard lets the steps before secure run while the screens wait, and nothing more', () => {
  const p = phase('guard', 'ui_gates = strict\nflow = strict\n');
  write(path.join(p.wt, 'app.js'), '2\n'); p.save();
  for (const c of ['gsd-verify-work', 'gsd-ui-review']) assert.equal(guard(p.wt, c).status, 0, `${c}: ${guard(p.wt, c).out}`);
  assert.equal(uiFinishGate(p.main, 'phase-5-shop', p.wt).ok, false, 'the finish refuses an old check');
  uiFixLook(p.pd, '05', 'cap0'); p.save();
  for (const c of ['gsd-verify-work', 'gsd-ui-review']) assert.notEqual(guard(p.wt, c).status, 0, c);
});

test('a phase under way: a yes that holds is not asked again because the order changed', () => {
  const p = phase('underway');
  uiFixApproval(p.pd, '05', 'cap1');
  p.save('the yes');
  assert.deepEqual(all(p.wt).filter((x) => x !== 'done' && x !== 'film'), ['validate', 'secure']);
  late(p);
  assert.ok(!['ui-check', 'ui-approve'].includes(step(p.wt)), step(p.wt));
});
