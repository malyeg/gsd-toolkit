// The late steps first, then one check round, then the yes (docs/plan-late-screens.md, piece 2), black box:
// src/late.ts lateScreens through gsdt-flow-next and the guard. Throwaway repos with a throwaway HOME.
// Run: node --test tests/node/late-steps.test.ts
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { lateScreens } from '../../src/late.ts';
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
  assert.equal(step(p.wt), 'code-review', 'the mend came after the review');
  write(p.f('REVIEW'), '---\nstatus: clean\n---\nthe mend is fine\n'); p.save();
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
  assert.equal(lateScreens(p.wt, p.pd, '05'), true);
  p.look();
  assert.equal(lateScreens(p.wt, p.pd, '05'), false, 'a check that is current waits for nothing');
  write(p.f('LAYOUT'), 'design-review: required\nuser: staff\nsketch: skip x\npages: /\ntasks: none owner agreed\n'); p.look(); old('audit');
  assert.equal(lateScreens(p.wt, p.pd, '05'), false, 'a live audit that is missing');
  write(p.f('LAYOUT'), 'user: staff\nsketch: skip x\npages: /\ntasks: none owner agreed\n');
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

test('code changed after secure is reviewed again, only its files, before the next round and the yes', () => {
  const p = phase('again');
  late(p);
  write(path.join(p.wt, 'app.js'), '3\n'); write(path.join(p.wt, 'tests/a.test.js'), '1\n'); write(path.join(p.wt, 'README.md'), '# Shop\n\nNew.\n'); p.save('a mend after secure');
  let o = next(p.wt);
  assert.equal(vals(o, 'step')[0], 'code-review', o);
  assert.equal(vals(o, 'run')[0], '/gsd-code-review 5 --files=app.js', 'not the tests, not the docs');
  write(p.f('REVIEW'), '---\nstatus: clean\nreviewed: 2027-01-02T10:00:00Z\n---\nthe change is fine\n'); p.save('reviewed again');
  o = next(p.wt);
  assert.equal(vals(o, 'step')[0], 'secure', o);
  assert.match(vals(o, 'note')[0] ?? '', /look only at app\.js and say/, 'not the tests');
  write(p.f('SECURITY'), '---\nthreats_open: 0\n---\nfine, also app.js\n'); p.save('secured again');
  assert.equal(step(p.wt), 'ui-check', 'then one round');
  p.look(); p.save('the round');
  assert.equal(step(p.wt), 'ui-approve', 'the reports of the round are no code');
});

test('what a late review finds is mended although an older list of fixes is there', () => {
  const p = phase('oldfix');
  write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-01T10:00:00Z\n---\nCR-01\n'); write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-01T11:00:00Z\n---\nfixed\n'); p.save('review and fix');
  late(p);
  assert.equal(step(p.wt), 'ui-approve', 'the fixes of that review count');
  write(path.join(p.wt, 'app.js'), '3\n'); p.save('a mend after secure');
  write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-02T10:00:00Z\n---\nCR-01 a new one\n'); p.save('reviewed again');
  assert.deepEqual([step(p.wt), vals(next(p.wt), 'run')[0]], ['code-review', '/gsd-code-review 5 --fix']);
  write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-02T11:00:00Z\n---\nfixed too\n'); p.save('its fixes');
  assert.equal(step(p.wt), 'secure', 'mended: on to security');
});

test('the first pass stays as it was: a review newer than its list of fixes, before secure, asks for nothing new', () => {
  const p = phase('firstpass');
  write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-01T10:00:00Z\n---\nfixed\n'); p.save('fix');
  write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-01T11:00:00Z\n---\nCR-01\n'); p.save('a second review');
  late(p);
  assert.equal(step(p.wt), 'ui-approve');
});

test('a report of security that is not committed yet, or is gone: no late review before it is there', () => {
  const p = phase('loose');
  write(path.join(p.wt, 'app.js'), '2\n'); write(p.f('VALIDATION'), VALIDATION); p.save('mend');
  write(p.f('SECURITY'), '---\nthreats_open: 0\n---\nfine\n');
  assert.equal(step(p.wt), 'ui-check', 'git does not know yet what it saw');
  p.save('secured');
  assert.equal(step(p.wt), 'code-review', 'now it does');
  rmSync(p.f('SECURITY')); p.save('taken out');
  const steps = all(p.wt);
  assert.deepEqual([steps.filter((x) => x === 'secure').length, steps.includes('code-review')], [1, false], steps.join(' '));
});

test('only a phase whose screens are checked has late reviews', () => {
  const p = phase('none');
  late(p);
  write(path.join(p.wt, 'app.js'), '3\n'); p.save('a mend after secure');
  assert.equal(step(p.wt), 'code-review');
  const quiet = (why: string, ...a: string[]): void => { const s = vals(next(p.wt, '--all', ...a), 'step'); assert.ok(!s.includes('code-review') && !s.includes('secure'), `${why}: ${s.join(' ')}`); };
  write(path.join(p.wt, '.gsd.conf'), 'base = develop\ninstall = none\nui_gates = off\n'); write(path.join(p.main, '.gsd.conf'), 'base = develop\ninstall = none\nui_gates = off\n');
  quiet('ui_gates = off');
  for (const d of [p.wt, p.main]) write(path.join(d, '.gsd.conf'), 'base = develop\ninstall = none\n');
  assert.equal(step(p.wt), 'code-review');
  git(p.main, 'merge', '-q', '--no-edit', 'phase-5-shop');
  write(path.join(p.wt, 'app.js'), '4\n'); p.save('more work on a landed phase');
  quiet('its visual review is on the base branch');
});

test('no screens: no late reviews', () => {
  const p = phase('plain');
  for (const x of ['UI-SPEC', 'LAYOUT', 'UI-CHECK', 'UI-LOOK', 'UI-REVIEW', 'ACCEPTANCE', 'ACCEPTANCE-TESTS']) rmSync(p.f(x), { force: true });
  write(p.f('SCREENS'), 'screens: no\nby: test\n'); late(p);
  write(path.join(p.wt, 'app.js'), '3\n'); p.save('a mend after secure');
  const s = all(p.wt);
  assert.ok(!s.includes('code-review') && !s.includes('secure'), s.join(' '));
});

test('after two late reviews the owner is asked, and told what nobody reviewed: no endless loop', () => {
  const p = phase('twice');
  late(p);
  for (const i of [1, 2]) {
    write(path.join(p.wt, 'app.js'), `mend ${i}\n`); p.save(`mend ${i}`);
    assert.equal(step(p.wt), 'code-review', `round ${i}`);
    rmSync(p.f('REVIEW')); p.save('the foreman takes the old one away: no review');
    write(p.f('REVIEW'), `---\nstatus: clean\n---\nfine ${i}\n`); p.save(`review ${i}`);
    write(p.f('SECURITY'), `---\nthreats_open: 0\n---\nfine ${i}\n`); p.save(`security ${i}`);
  }
  write(path.join(p.wt, 'app.js'), 'mend 3\n'); p.save('mend 3'); p.look(); p.save('the round');
  const o = next(p.wt);
  assert.equal(vals(o, 'step')[0], 'ui-approve', o);
  assert.match(o, /app\.js changed after the last review .*nobody reviewed/);
  assert.match(o, /one more round, a to-do, or leave it/);
  assert.equal(gsdt('ui', ['repair', '5', '--repo', p.wt, '--by', 'Mona: look at it once more']).status, 0); p.save('the owner spoke');
  assert.equal(step(p.wt), 'code-review', 'the count starts again');
});

test('a no to the screens counts as a repair round', () => {
  const p = phase('no');
  late(p);
  assert.match(next(p.wt), /gsdt-ui repair 5 --by "<who: their words>"/);
  const asked = (...by: string[]) => gsdt('ui', ['repair', '5', '--repo', p.wt, ...by]);
  assert.notEqual(asked().status, 0, 'nothing is open and nobody said no');
  const r = asked('--by', 'Mona: the button is too small');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Mona: the button is too small/);
  assert.match(readFileSync(p.f('UI-ROUNDS'), 'utf8'), /^repair: 1 \|.*Mona: the button is too small/m);
});
