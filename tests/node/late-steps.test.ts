// The late steps first, then one check round, then the yes (docs/plan-late-screens.md, piece 2), black box:
// src/late.ts lateScreens through gsdt-flow-next and the guard. Throwaway repos with a throwaway HOME.
// Run: node --test tests/node/late-steps.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { lateScreens, lateWords } from '../../src/late.ts';
import { codeAfterReview } from '../../src/proof.ts';
import { uiFinishGate, uiGate, uiInputsState } from '../../src/ui.ts';
import { LAUNCH, git, gitAt, gsdt, tmp, touch, vals, write } from './g1-helpers.ts';
import { uiFixAccept, uiFixAll, uiFixApproval, uiFixCheck, uiFixLook } from './ui-fixture.ts';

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
  assert.equal(step(p.wt), 'secure', 'git does not know yet what it saw: commit it');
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
  assert.match(vals(o, 'stop')[0] ?? '', /Nobody reviewed app\.js: .*Tell the user before the yes.*\/gsd-code-review 5 --files=app\.js/);
  const r = gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']);
  assert.deepEqual([r.status, /the yes to the screens is open itself/.test(r.out)], [1, true], r.out);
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

/** the code changes and both reports are made again, each in a commit of its own; `found` = the review finds something */
const review = (p: ReturnType<typeof phase>, n: string, found = false): void => { write(p.f('REVIEW'), `---\nstatus: ${found ? 'issues_found' : 'clean'}\n---\n${n}\n`); p.save(`review ${n}`); };
const secure = (p: ReturnType<typeof phase>, n: string): void => { write(p.f('SECURITY'), `---\nthreats_open: 0\n---\n${n}\n`); p.save(`security ${n}`); };
const mend = (p: ReturnType<typeof phase>, t: string, file = 'app.js'): void => { write(path.join(p.wt, file), `${t}\n`); p.save(`mend ${t}`); };

test('a yes that holds does not hide files that nobody reviewed: the owner is asked about them alone, and the yes stays as it was', () => {
  const p = phase('held');
  late(p); uiFixApproval(p.pd, '05', 'cap1'); p.save('the yes');
  for (const i of ['1', '2']) { mend(p, `m${i}`); assert.equal(step(p.wt), 'code-review', i); review(p, i); secure(p, i); p.look(); p.save('round'); assert.ok(!['code-review', 'secure', 'ui-approve'].includes(step(p.wt)), step(p.wt)); }
  mend(p, '3'); p.look(); p.save('round');
  const o = next(p.wt), was = readFileSync(p.f('UI-APPROVAL'), 'utf8');
  assert.equal(vals(o, 'step')[0], 'ui-approve', o);
  assert.match(vals(o, 'stop')[0] ?? '', /the screens did not change.*only.*app\.js/);
  assert.equal(vals(o, 'then')[0], 'gsdt-ui approve 5 --left "<who: their words>"');
  const r = gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']);
  assert.equal(r.status, 0, r.out);
  const now = readFileSync(p.f('UI-APPROVAL'), 'utf8');
  assert.equal(now.replace(/^left(_by)?: .*\n/gm, ''), was, 'only the files let go are added');
  p.save('let go');
  assert.ok(!['code-review', 'secure', 'ui-approve'].includes(step(p.wt)), step(p.wt));
  const words = (): string[] => lateWords(p.main, p.wt, p.pd, '05');
  assert.deepEqual(words(), ['not reviewed, left by the owner: app.js']);
  mend(p, '4');
  assert.ok(!words().some((x) => x.includes('left by the owner')), `another app.js than the one let go: ${words().join()}`);
  assert.equal(step(p.wt), 'code-review', 'changed again: not that file any more');
});

test('files let go before stay let go when others are', () => {
  const p = phase('more');
  late(p); uiFixApproval(p.pd, '05', 'cap1'); p.save('the yes');
  const leave = (): void => { p.look(); p.save('round'); const r = gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']); assert.equal(r.status, 0, r.out); p.save('let go'); };
  for (const i of ['1', '2']) { mend(p, `m${i}`); review(p, i); secure(p, i); }
  mend(p, 'm3'); leave();
  for (const i of ['3', '4']) { mend(p, `n${i}`, 'pay.js'); review(p, i); secure(p, i); }
  mend(p, 'n5', 'pay.js'); leave();
  assert.match(readFileSync(p.f('UI-APPROVAL'), 'utf8'), /^left: \["app\.js@[0-9a-f]{12}","pay\.js@[0-9a-f]{12}"\]$/m);
});

test('a phase without screens has no late words at its finish', () => {
  const p = phase('noscreens');
  late(p); mend(p, 'm1');
  assert.match(lateWords(p.main, p.wt, p.pd, '05').join(), /app\.js/);
  for (const x of ['UI-SPEC', 'LAYOUT']) rmSync(p.f(x));
  assert.deepEqual(lateWords(p.main, p.wt, p.pd, '05'), []);
});

test('a later line in the fix list does not cover code that came after the fixes', () => {
  const p = phase('fixlist');
  const list = (more: string): void => write(p.f('REVIEW-FIX'), `---\nfixed_at: 2027-01-01T11:00:00Z\n---\nCR-01 fixed.${more}\n`);
  write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-01T10:00:00Z\n---\n### CR-01: wrong sum\n\n**File:** `app.js:1`\n'); p.save('review');
  write(`${p.wt}/app.js`, 'fixed\n'); p.save('the fix'); list(''); p.save('the fix list');
  late(p);
  assert.notEqual(step(p.wt), 'code-review', 'the fixes themselves are no new code');
  mend(p, 'new', 'pay.js');
  assert.equal(step(p.wt), 'code-review');
  list(' Also mended pay.js'); p.save('noted in the fix list');
  assert.equal(step(p.wt), 'code-review', 'pay.js was not reviewed');
});

for (const status of ['clean', 'skipped']) test(`a ${status} review has no fixes: the fix list of an older one covers nothing after it`, () => {
  const p = phase(`oldlist-${status}`);
  const list = (more: string): void => write(p.f('REVIEW-FIX'), `CR-01 fixed.${more}\n`);
  write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-01T10:00:00Z\n---\n### CR-01: wrong sum\n\n**File:** `app.js:1`\n'); p.save('review');
  mend(p, 'the fix'); list(''); p.save('the fix list'); late(p);
  mend(p, 'm1'); write(p.f('REVIEW'), `---\nstatus: ${status}\nreviewed: 2027-01-02T12:00:00Z\n---\nfine\n`); p.save('the newest review'); secure(p, '1');
  mend(p, 'new', 'pay.js'); list(' Also mended pay.js'); p.save('a line in the old list');
  assert.match(next(p.wt), /^run=\/gsd-code-review 5 --files=pay\.js$/m);
  secure(p, '2');
  assert.match(next(p.wt), /^run=\/gsd-code-review 5 --files=pay\.js$/m);
});

test('every file that a yes lets go is named, also more than six', () => {
  const p = phase('many'), files = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `m${i}.js`);
  const all = (x: string): void => { for (const f of files) write(`${p.wt}/${f}`, `${x}\n`); p.save(x); };
  late(p); uiFixApproval(p.pd, '05', 'cap1'); p.save('the yes');
  for (const i of ['1', '2']) { all(`mend ${i}`); review(p, i); secure(p, i); }
  all('mend 3'); p.look(); p.save('round');
  const names = (text: string, where: string): void => { for (const f of files) assert.ok(text.includes(f), `${where}: ${f} in ${text}`); };
  const next = gsdt('flow-next', ['5', '--repo', p.wt]).out;
  assert.match(next, /^step=ui-approve$/m, next);
  names(next.split('\n').find((x) => x.startsWith('stop=')) ?? '', 'the question');
  names(lateWords(p.main, p.wt, p.pd, '05').join(), 'the finish and the proof');
  const yes = gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave them']); assert.equal(yes.status, 0, yes.out);
  names(readFileSync(p.f('UI-APPROVAL'), 'utf8'), 'the yes');
  p.save('let go');
  names(lateWords(p.main, p.wt, p.pd, '05').join(), 'let go, at the finish');
});

test('a file that is only not committed: commit it or take it out, before any review', () => {
  const p = phase('stray');
  late(p);
  write(path.join(p.wt, 'my notes.js'), 'x\n'); write(path.join(p.wt, 'notes.md'), 'x\n'); write(path.join(p.wt, 'docs/how.md'), 'x\n');
  const r = next(p.wt);
  assert.match(r, /^then=.*commit it or take it out/m, r);
  assert.doesNotMatch(r, /^run=/m);
  assert.match(r, /my notes\.js/);
  assert.doesNotMatch(r, /how\.md/, 'a text about the project is no such file');
  assert.match(lateWords(p.main, p.wt, p.pd, '05').join(), /my notes\.js/, 'the finish still says it');
  for (const x of ['my notes.js', 'notes.md', 'docs/how.md']) rmSync(path.join(p.wt, x));
  assert.equal(step(p.wt), 'ui-approve');
  write(path.join(p.wt, 'pay.js'), 'x\n'); p.save('new code');
  assert.match(next(p.wt), /^run=\/gsd-code-review 5 --files=pay\.js$/m);
});

test('a phase without screens: a test folder is no new code, as before', () => {
  const p = phase('plainphase');
  for (const x of ['UI-SPEC', 'LAYOUT', 'UI-CHECK', 'UI-LOOK', 'UI-REVIEW', 'ACCEPTANCE', 'ACCEPTANCE-TESTS']) rmSync(p.f(x), { force: true });
  write(p.f('SCREENS'), 'screens: no\nby: t\n'); late(p);
  for (const f of ['src/test/java/PayTest.java', 'tests/helpers.ts']) write(path.join(p.wt, f), 'x\n');
  p.save('tests');
  const product = (): string[] => codeAfterReview(p.main, p.wt, p.pd, '05', true).product;
  assert.deepEqual(product(), []);
  mend(p, 'real', 'pay.js');
  assert.deepEqual(product(), ['pay.js']);
  write(path.join(p.wt, 'pay.js'), 'again\n'); write(p.f('REVIEW'), '---\nstatus: clean\n---\nwith code\n'); p.save('review and code');
  assert.deepEqual(product(), []);
});

test('the security check is asked for a new date, and one more review names no file the shell would read', () => {
  const p = phase('words');
  late(p); uiFixApproval(p.pd, '05', 'cap1'); p.save('the yes');
  mend(p, 'm1'); review(p, '1');
  assert.match(next(p.wt), /^note=.*new date and time.*05-SECURITY\.md/m, next(p.wt));
  secure(p, '1'); mend(p, 'm2'); review(p, '2'); secure(p, '2');
  for (const f of ['a b.js', 'c,d.js', '$(x).js', 'ok.js']) write(path.join(p.wt, f), 'x\n');
  p.save('m3'); p.look(); p.save('round');
  const stop = next(p.wt).split('\n').find((x) => x.startsWith('stop=')) ?? '';
  assert.match(stop, /one more review: \/gsd-code-review 5 --files=ok\.js[ ,;.]/, stop);
  const rest = stop.split('Not in --files')[1] ?? '';
  for (const f of ['a b.js', 'c,d.js', '$(x).js']) assert.ok(rest.includes(f), `${f}: ${stop}`);
});

test('the files left at a yes stay left until they change', () => {
  const p = phase('left');
  late(p);
  for (const i of ['1', '2']) { mend(p, `m${i}`); review(p, i); secure(p, i); }
  mend(p, '3'); p.look(); p.save('round');
  assert.equal(step(p.wt), 'ui-approve');
  uiFixApproval(p.pd, '05', 'cap1');
  assert.equal(gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']).status, 0); p.save('the yes');
  assert.ok(!['code-review', 'secure', 'ui-approve'].includes(step(p.wt)), next(p.wt));
});

test('what a late review finds is open whatever the dates say', () => {
  for (const how of ['no date', 'an older date', 'both reports in one commit', 'its fixes came before security', 'the old fixes changed in its commit']) {
    const p = phase('lost');
    write(p.f('REVIEW'), '---\nstatus: issues_found\nreviewed: 2027-01-01T10:00:00Z\n---\nCR-01\n'); p.save('review');
    if (how !== 'its fixes came before security') { write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-01T11:00:00Z\n---\nfixed\n'); p.save('fix'); }
    else write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-01T11:00:00Z\n---\nfixed\n');
    late(p);
    mend(p, '3');
    write(p.f('REVIEW'), `---\nstatus: issues_found\n${how === 'an older date' ? 'reviewed: 2027-01-01\n' : ''}---\nCR-02 a serious one\n`);
    if (how === 'both reports in one commit') write(p.f('SECURITY'), '---\nthreats_open: 0\n---\nalso app.js\n');
    if (how === 'the old fixes changed in its commit') write(p.f('REVIEW-FIX'), '---\nfixed_at: 2027-01-01T11:00:00Z\n---\nfixed.\n');
    p.save('reviewed again');
    assert.deepEqual([step(p.wt), vals(next(p.wt), 'run')[0]], ['code-review', '/gsd-code-review 5 --fix'], how);
  }
});

test('code in the commit of a report, or not committed, was not seen', () => {
  const p = phase('same');
  late(p);
  write(path.join(p.wt, 'app.js'), '2\n'); write(p.f('REVIEW'), '---\nstatus: clean\n---\nfine 2\n'); p.save('the review and more code');
  assert.equal(step(p.wt), 'code-review', 'the report and the code in one commit');
  const s = phase('same2'); late(s);
  write(path.join(s.wt, 'pay.js'), '2\n'); write(s.f('SECURITY'), '---\nthreats_open: 0\n---\nfine 2\n'); s.save('security and more code'); review(s, '2');
  assert.equal(step(s.wt), 'secure', 'the code came with the report of security');
  const q = phase('open'); late(q);
  write(path.join(q.wt, 'new.js'), '1\n');
  assert.equal(step(q.wt), 'code-review', 'a file that git does not know yet');
});

test('a report of security that is not committed is named until it is', () => {
  const p = phase('loosesec');
  write(p.f('VALIDATION'), VALIDATION); write(path.join(p.wt, 'app.js'), '2\n'); p.save('mend');
  write(p.f('SECURITY'), '---\nthreats_open: 0\n---\nfine\n'); p.look();
  const o = next(p.wt);
  assert.equal(vals(o, 'step')[0], 'secure', o);
  assert.match(vals(o, 'note')[0] ?? '', /commit it/);
});

test('only a real test and a real text need no late review', () => {
  for (const f of ['requirements.txt', 'CMakeLists.txt', 'prompts/system.md', 'content/terms.md', 'app/tests/page.tsx', 'src/test/app.js', 'specs/api.json', 'test_mode.js', 'test_mode.py', 'public/test-page.html', 'docs/list.txt']) {
    const p = phase('kind'); late(p); mend(p, 'x', f);
    assert.equal(step(p.wt), 'code-review', f);
  }
  const p = phase('plainkind'); late(p);
  for (const f of ['README.md', 'CHANGELOG.md', 'LICENSE', 'docs/a/how.md', 'src/app.test.js', 'pay_test.go', 'tests/test_pay.py']) mend(p, 'x', f);
  p.look(); p.save('round');
  assert.equal(step(p.wt), 'ui-approve');
});

let year = 35;
/** a commit that is surely newer than all before it */
const later = (wt: string, m: string): void => { git(wt, 'add', '-A'); gitAt(wt, `20${year++}-01-01T00:00:00Z`, 'commit', '-qm', m); };

test('verify-work does not open again over unclear lines that the last walk had', () => {
  const p = phase('unclear');
  const unclear = (id: string, saw = 'not on a screen'): void => uiFixAccept(p.wt, p.pd, '05', { capture: 'cap1', results: [{ id: 'A1', verdict: 'pass', name: 'Buys', saw: 'seen', picture: 'a1-2.png' }, { id, verdict: 'unclear', name: 'Mail', saw, picture: '' }] });
  unclear('A2'); p.save('owner test'); write(p.f('UAT'), '---\nstatus: complete\n---\nasked\n'); p.save('uat');
  late(p);
  unclear('A2', 'no screen shows a mail'); later(p.wt, 'the owner test again, the same line in other words');
  assert.ok(!all(p.wt).includes('verify-work'), next(p.wt, '--all'));
  unclear('A3'); later(p.wt, 'a new unclear line');
  assert.ok(all(p.wt).includes('verify-work'));
});

test('what came from the base branch is not the phase\'s to review', () => {
  const p = phase('basework');
  late(p);
  write(path.join(p.main, 'base.js'), '1\n'); git(p.main, 'add', '-A'); git(p.main, 'commit', '-qm', 'work of others');
  git(p.wt, 'merge', '-q', '--no-edit', 'develop');
  const steps = all(p.wt);
  assert.deepEqual(steps.filter((x) => x === 'code-review' || x === 'secure'), [], next(p.wt));
});

test('the fixes of a late review are no new code for it, but security sees them', () => {
  const p = phase('fixes');
  late(p); mend(p, 'm1'); review(p, '1', true);
  assert.equal(vals(next(p.wt), 'run')[0], '/gsd-code-review 5 --fix');
  mend(p, 'fixed'); write(p.f('REVIEW-FIX'), '---\nstatus: all_fixed\n---\nCR\n'); p.save('the fixes');
  assert.equal(step(p.wt), 'secure');
});

test('the limit is for reviews: security still sees what it did not see, and its files are named with the others', () => {
  const p = phase('limit');
  late(p); mend(p, 'm1'); review(p, '1'); secure(p, '1'); mend(p, 'm2'); review(p, '2');
  assert.equal(step(p.wt), 'secure', 'two late reviews, and nothing is left for a third');
  mend(p, 'm3', 'pay.js'); p.look(); p.save('round');
  assert.match(vals(next(p.wt), 'stop')[0] ?? '', /Nobody reviewed pay\.js, app\.js:/);
});

test('an old review with another word in it is no new review: its date and time stayed', () => {
  const p = phase('word'), put = (at: string, t: string): void => { write(p.f('REVIEW'), `---\nstatus: clean\nreviewed: ${at}\n---\n${t}\n`); p.save(t); };
  put('2027-01-01T10:00:00Z', 'fine'); late(p); mend(p, 'm1'); put('2027-01-01T10:00:00Z', 'fine.');
  const o = next(p.wt);
  assert.equal(vals(o, 'step')[0], 'code-review', o);
  assert.match(vals(o, 'note')[0] ?? '', /new date and time in its reviewed: line/);
  put('2027-01-01T12:00:00Z', 'fine too');
  assert.equal(step(p.wt), 'secure');
  // a day alone cannot tell
  const q = phase('day'), day = (t: string): void => { write(q.f('REVIEW'), `---\nstatus: clean\nreviewed: 2027-01-01\n---\n${t}\n`); q.save(t); };
  day('fine'); late(q); mend(q, 'm1'); day('looked at it again');
  assert.equal(step(q.wt), 'secure');
});

/** three mends after the yes, the third one reviewed by nobody */
const third = (name: string, conf = ''): ReturnType<typeof phase> => {
  const p = phase(name, conf);
  late(p); uiFixAll(p.pd, '05'); p.look(); p.save('the yes');
  for (const i of ['1', '2']) { mend(p, `m${i}`); review(p, i); secure(p, i); }
  mend(p, 'm3'); p.look(); p.save('round');
  return p;
};

test('the finish names the files before it merges, refuses nothing for them, and the proof never calls them reviewed', () => {
  for (const asked of [false, true]) {
    const p = third(asked ? 'finleft' : 'finopen', 'film = off\ntest = none\n');
    if (asked) { assert.equal(gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']).status, 0); p.save('let go'); }
    const words = asked ? 'not reviewed, left by the owner: app.js' : 'not reviewed, and the owner was not asked: app.js';
    const proof = gsdt('list', ['5', '--json'], { cwd: p.main }).stdout;
    assert.ok((JSON.parse(proof) as { notTested: string[] }).notTested.some((x) => x.startsWith(words)), proof);
    const r = spawnSync('sh', ['-c', `"${process.execPath}" "${LAUNCH}" wt-finish 5 2>&1`], { cwd: p.main, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout);
    assert.ok(r.stdout.includes(words) && r.stdout.indexOf(words) < r.stdout.indexOf('▶ merging'), r.stdout);
  }
});

test('the yes at the sheet lets the files go too, and the sheet names them', () => {
  const p = phase('sheet');
  late(p);
  for (const i of ['1', '2']) { mend(p, `m${i}`); review(p, i); secure(p, i); }
  mend(p, 'm3'); uiFixAll(p.pd, '05'); rmSync(p.f('UI-APPROVAL')); p.look(); p.save('round');
  const sheet = gsdt('ui', ['sheet', '5', '--repo', p.wt]);
  assert.match(sheet.out, /nobody reviewed them — tell the user at the yes:\n {2}- app\.js\n/);
  const yes = gsdt('ui', ['approve', '5', '--repo', p.wt]);
  assert.equal(yes.status, 0, yes.out);
  assert.match(yes.out, /nobody reviewed app\.js: with this yes it stays as it is/);
  assert.match(readFileSync(p.f('UI-APPROVAL'), 'utf8'), /^left: \["app\.js@[0-9a-f]{12}"\]$/m);
  p.save('the yes');
  assert.ok(!all(p.wt).includes('ui-approve'), next(p.wt));
  // nothing waits: no word is written
  const none = gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', 'Mona: leave it']);
  assert.deepEqual([none.status, /no file that nobody reviewed/.test(none.out)], [1, true], none.out);
  assert.equal(gsdt('ui', ['approve', '5', '--repo', p.wt, '--left', '…']).status, 64, 'no words');
});
