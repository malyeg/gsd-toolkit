// The limits on repeating checks (docs/plan-loop-limits.md): repairs, later findings, the retest, the late agreement, gap rounds.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { gsdt, git, run, tmp, write } from './g1-helpers.ts';
import { uiFixAccept, uiFixAll, uiFixCheck, uiFixLook } from './ui-fixture.ts';
import { inspectReview } from '../../src/design-review.ts';
import { agreeWaits, gapRounds, putOffItems, repairsUsed, uiAgreeLate } from '../../src/ui-loop.ts';
import { uiAgree, uiApprovalState, uiFinishGate, uiGate, uiLookState, uiNewSinceYes } from '../../src/ui.ts';

const read = (f: string): string => readFileSync(f, 'utf8');

function fill(file: string): void {
  const said: Record<string, string> = {
    reviewer: 'independent tester', patterns: 'Inline name change kept the row visible.', scale: 'Tried a filtered list of 200 items.',
    recovery: 'Cancel restored focus to the pencil.', visual: 'At 375px the action stays clear.', context: 'Another site kept its own filters.',
    access: 'Keyboard Tab reached both fields.', exploration: 'Opened a second item from a filtered page and went back.', findings: 'none',
  };
  write(file, read(file).replace(/^(\w+): *$/gm, (s, k: string) => (said[k] ? `${k}: ${said[k]}` : s)));
}

/** a phase whose plan is built and verified, with a passed check, a complete look and a complete audit */
function built(review = true) {
  const repo = tmp('loops');
  const dir = repo + '/.planning/phases/05-shop';
  const file = (name: string): string => `${dir}/05-${name}.md`;
  const ui = (sub: string, ...args: string[]) => gsdt('ui', [sub, '5', '--repo', repo, ...args]);
  const next = (...args: string[]): string => gsdt('flow-next', ['5', '--repo', repo, ...args]).out;
  git(repo, 'init', '-q', '-b', 'develop');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(repo, 'checkout', '-q', '-b', 'phase-5-shop');
  write(repo + '/.planning/design/DESIGN.md', '# Style\n');
  write(repo + '/.planning/config.json', '{"workflow":{"tdd_mode":true}}');
  write(repo + '/.gsd.conf', 'ui_gates = strict\nreview_provider = codex\n');
  write(file('CONTEXT'), '# Decisions\n');
  write(file('SPEC'), 'Edit rooms\n');
  write(file('UI-SPEC'), 'Use a dialog\n');
  write(file('LAYOUT'), `${review ? 'design-review: required\n' : ''}user: staff\nsketch: skip owner agreed\npages: /, /cart\ntasks: none owner agreed\n`);
  if (review) {
    ui('validate');
    fill(file('DESIGN-REVIEW'));
    const spec = inspectReview(repo, dir, '05', 'validate').template.match(/^spec: .*$/m)![0];
    write(file('DESIGN-REVIEW'), read(file('DESIGN-REVIEW')).replace(/^spec: .*$/m, spec).replace('comparison: pending', 'comparison: the dialog of the design is kept'));
  }
  assert.equal(ui('agree', '--by', 'owner: yes').status, 0);
  write(file('REVIEWS'), '# reviews\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'reviewed');
  write(file('01-PLAN'), '---\nphase: 5\n---\n# plan\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan', '--date', '2030-01-01T00:00:00Z');
  write(file('01-SUMMARY'), '# done\n');
  write(file('VERIFICATION'), '---\nstatus: passed\n---\n');
  const capture = (cap: string, verdict = 'ok', code = ''): void => {
    uiFixCheck(dir, '05', 'passed', cap, code);
    uiFixLook(dir, '05', cap, verdict);
  };
  capture('cap1');
  /** bring the audit to the current check and give it these rows */
  const audit = (...rows: string[]): void => {
    if (!existsSync(file('UX-AUDIT'))) { ui('audit'); fill(file('UX-AUDIT')); }
    const now = inspectReview(repo, dir, '05', 'audit');
    const head = read(file('UX-AUDIT')).split('## Findings')[0]!
      .replace(/^source: .*\n/gm, '').replace(/^inputs: .*$/m, [`inputs: ${now.inputs}`, ...now.record].join('\n'))
      .replace(/^capture: .*$/m, now.template.match(/^capture: .*$/m)![0]).replace(/^spec: .*$/m, now.template.match(/^spec: .*$/m)![0])
      .replace(/^findings: .*$/m, `findings: ${rows.length ? 'listed' : 'none'}`);
    write(file('UX-AUDIT'), `${head}## Findings\n\n${rows.join('\n')}\n`);
  };
  if (review) audit();
  return { repo, dir, file, ui, next, capture, audit };
}
const row = (id: string, severity: string, end: string): string => `${id} | ${severity} | /rooms | edit | shot 2 | lost draft | warn | ${end}`;
/** a row of a design review: its impact cell begins with a mark */
const drow = (id: string, severity: string, end: string): string => row(id, severity, end).replace('| lost draft |', '| asked: R1; lost draft |');
const LATER = 'later | outside: the form is from phase 2; to-do: .planning/todos/draft.md';

test('later: a real finding that is not this phase\'s work does not block, a critical one does', () => {
  const p = built();
  assert.match(uiGate(p.repo, p.dir, '05'), /^ui-approve\|/);
  p.audit(row('U1', 'high', LATER), row('U2', 'medium', 'fixed | retested on cap1'));
  assert.match(uiGate(p.repo, p.dir, '05'), /^ui-approve\|/);
  for (const bad of ['later | not ours', 'later | outside: old form', 'later | to-do: x.md', 'later | outside: ; to-do: x.md', 'later | outside: tbd; to-do: x.md']) {
    p.audit(row('U1', 'high', bad));
    assert.match(uiGate(p.repo, p.dir, '05'), /^ux-audit\|.*U1 needs outside:/, bad);
  }
  p.audit(row('U1', 'critical', LATER));
  assert.match(uiGate(p.repo, p.dir, '05'), /^ux-audit\|.*U1 is critical/);
  const f = p.file('DESIGN-REVIEW');
  write(f, read(f).replace('findings: none', 'findings: listed') + row('D1', 'high', LATER) + '\n');
  assert.match(p.ui('validate').out, /malformed|later/, 'a design review has no later');
  assert.equal(p.ui('validate').status, 1);
});

test('a bad look line: the owner\'s word or a to-do settles it, and it stays written as bad', () => {
  const p = built(false);
  p.capture('cap1', 'bad');
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'bad');
  const settle = (end: string): void => write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/seen in the picture.*$/gm, `seen in the picture${end}`));
  settle('; owner: Mona: fine for now');
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'complete');
  settle('; outside: the header is from phase 2; to-do: .planning/todos/h.md');
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'complete');
  for (const end of ['; owner: Mona', '; owner: : fine', '; outside: old', '; to-do: x']) {
    settle(end);
    assert.equal(uiLookState(p.repo, p.dir, '05'), 'bad', end);
  }
});

test('what was put off is shown to the owner and bound to the yes', () => {
  const p = built();
  p.audit(row('U1', 'high', LATER), row('U9', 'low', LATER));
  write(p.file('UI-APPROVAL'), '---\nstatus: approved\ncapture: cap1\nby: t\n---\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale', 'the yes did not cover U1');
  assert.match(uiGate(p.repo, p.dir, '05'), /^ui-approve\|stale\|.*put off/);
  write(p.file('UI-APPROVAL'), '---\nstatus: waived\nreason: owner: no look\n---\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale', 'a waiver too');
  assert.equal(p.ui('approve', '--waive', 'owner: no look').status, 0);
  assert.equal(uiApprovalState(p.dir, '05'), 'waived');
  p.audit(row('U9', 'low', LATER));
  write(p.file('UI-APPROVAL'), '---\nstatus: approved\ncapture: cap1\nby: t\n---\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok', 'a low one needs no new yes; an older approval stands');
});

test('repair: both reports first, one line per build, the third needs the owner, a yes ends the count', () => {
  const p = built();
  write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/^- R3: .*$/m, '- R3: '));
  p.audit(row('U1', 'high', 'open | pending'));
  let r = p.ui('repair');
  assert.equal(r.status, 1);
  assert.match(r.out, /finish the look/);
  assert.ok(!existsSync(p.file('UI-ROUNDS')));
  p.capture('cap1', 'bad');
  r = p.ui('repair');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /U1/);
  assert.match(r.out, /R1/);
  assert.equal(repairsUsed(p.dir, '05'), 1);
  assert.equal(p.ui('repair').status, 0, 'the same build again');
  assert.equal(repairsUsed(p.dir, '05'), 1);

  p.capture('cap2');
  r = p.ui('repair');
  assert.equal(r.status, 1);
  assert.match(r.out, /audit/, 'the audit is for the older build');
  p.audit(row('U1', 'high', 'fixed | retested'), row('U2', 'medium', 'open | pending'));
  assert.doesNotMatch(p.next(), /^stop=.+$/m);
  assert.equal(p.ui('repair').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 2);
  assert.doesNotMatch(p.next(), /^stop=.+$/m, 'this build may still be repaired');

  p.capture('cap3');
  p.audit(row('U3', 'medium', 'open | pending'));
  assert.match(p.next(), /^step=ux-audit$/m);
  assert.match(p.next(), /^stop=.*2 repair rounds.*U3/m);
  r = p.ui('repair');
  assert.equal(r.status, 1);
  assert.match(r.out, /U3/);
  assert.equal(repairsUsed(p.dir, '05'), 2);
  assert.match(uiGate(p.repo, p.dir, '05'), /^ux-audit\|/, 'the limit never closes the step');
  assert.equal(p.ui('repair', '--by', 'Mona: one more').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 3);
  assert.match(read(p.file('UI-ROUNDS')), /Mona: one more/);
  assert.doesNotMatch(p.next(), /^stop=.+$/m);

  p.capture('cap4');
  p.audit();
  assert.equal(p.ui('repair').status, 1, 'nothing is open');
  assert.equal(p.ui('approve', '--waive', 'owner: ok').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 0);
});

test('repair: names the agreed files of the phase, and says that a changed test is a warning', () => {
  const p = built(false);
  p.capture('cap1', 'bad');
  const said = (): string => p.ui('repair').out.replace(/\s+/g, ' ');
  assert.match(said(), /Keep what was agreed in 05-UI-SPEC\.md, 05-SPEC\.md, 05-CONTEXT\.md: /);
  assert.match(said(), /a test that has to change to pass is a warning/);
  rmSync(p.file('SPEC'));
  assert.match(said(), /Keep what was agreed in 05-UI-SPEC\.md, 05-CONTEXT\.md, the phase in ROADMAP\.md: /);
  rmSync(p.file('UI-SPEC'));
  assert.match(said(), /Keep what was agreed in 05-CONTEXT\.md, the phase in ROADMAP\.md: /);
  rmSync(p.file('CONTEXT'));
  assert.match(said(), /Keep what was agreed in the phase in ROADMAP\.md: /);
});

test('at the limit an unanswered look and a stale audit go on without the owner', () => {
  const p = built();
  write(p.file('UI-ROUNDS'), 'repair: 1 | 2026-01-01 | c1 | x | - | U1\nrepair: 2 | 2026-01-01 | c2 | x | - | U2\n');
  uiFixCheck(p.dir, '05', 'passed', 'cap9');
  assert.match(p.next(), /^step=ui-look$/m);
  assert.doesNotMatch(p.next(), /^stop=.+$/m);
  uiFixLook(p.dir, '05', 'cap9');
  assert.match(p.next(), /^step=ux-audit$/m);
  assert.doesNotMatch(p.next(), /^stop=.+$/m);
  uiFixLook(p.dir, '05', 'cap9', 'bad');
  assert.doesNotMatch(p.next(), /^stop=.+$/m, 'the audit of this build is not done: gsdt-ui repair would refuse');
  p.audit();
  assert.match(p.next(), /^stop=.*2 repair rounds/m);
});

test('a repair nobody recorded is recorded by the next check, also when the check cannot run', () => {
  const p = built();
  uiFixCheck(p.dir, '05', 'passed', 'cap1', 'other-code');
  uiFixLook(p.dir, '05', 'cap1', 'bad');
  const r = p.ui('check');
  assert.notEqual(r.status, 0, 'no app here');
  assert.equal(repairsUsed(p.dir, '05'), 1);
  assert.match(read(p.file('UI-ROUNDS')), /not asked first/);
  p.ui('check');
  assert.equal(repairsUsed(p.dir, '05'), 1);
});

test('a full audit twice, then a retest; any other change asks for a full review', () => {
  const p = built();
  const full = (...caps: string[]): void => write(p.file('UX-AUDIT'), read(p.file('UX-AUDIT')).replace(/^full: .*\n/gm, '').replace(/^capture: .*$/m, (s) => [s, ...caps.map((c) => `full: ${c}`)].join('\n')));
  const why = (): string => inspectReview(p.repo, p.dir, '05', 'audit').problem;
  full('cap1');
  uiFixCheck(p.dir, '05', 'passed', 'cap2', 'c2');
  assert.match(why(), /full review/);
  full('cap1', 'cap1');
  assert.match(why(), /full review/, 'the same build twice is one');
  full('cap0', 'cap1');
  assert.match(why(), /changed: capture, code; retest\)/);
  assert.doesNotMatch(why(), /full review/);
  write(p.file('SPEC'), 'Edit rooms and floors\n');
  assert.match(why(), /full review/);
  write(p.file('SPEC'), 'Edit rooms\n');
  write(p.file('UX-AUDIT'), read(p.file('UX-AUDIT')).replace(/^source: .*\n/m, ''));
  assert.match(why(), /full review/, 'no valid record');
});

test('the yes to the screens waits for the design review, not the other way round', () => {
  const p = built();
  assert.equal(agreeWaits(p.repo, p.dir, '05'), '');
  write(p.file('UI-SPEC'), 'Use a dialog. The button says Save.\n');
  assert.match(agreeWaits(p.repo, p.dir, '05'), /UI specification/, 'a yes now would be thrown away: gsdt-ui agree refuses it');
  assert.equal(p.ui('agree', '--by', 'owner: yes').status, 1);
  write(p.repo + '/.gsd.conf', 'ui_gates = off\n');
  assert.equal(agreeWaits(p.repo, p.dir, '05'), '');
});

test('changed words after the build are agreed once, just before the yes', () => {
  const p = built();
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, 'nothing changed: nothing to put off');
  write(p.file('UI-SPEC'), 'Use a dialog. The button says Save.\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true);
  p.audit();
  const steps = p.next('--all').match(/^step=.*$/gm)!.map((s) => s.slice(5));
  assert.ok(steps.indexOf('verify-work') < steps.indexOf('design-validate'), steps.join(' '));
  assert.ok(steps.indexOf('design-validate') < steps.indexOf('ui-agree') && steps.indexOf('ui-agree') < steps.indexOf('ui-approve'), steps.join(' '));
  assert.match(p.ui('approve', '--waive', 'owner: ok').out, /validate|findings/);
  // gsdt-accept is not held by it: it goes on to its own needs
  assert.doesNotMatch(gsdt('accept', ['run', '5', '--repo', p.repo]).out, /screens validate/);

  const f = p.file('DESIGN-REVIEW');
  const clean = read(f);
  write(f, clean.replace('findings: none', 'findings: listed') + drow('D1', 'high', 'fixed | retested the row') + '\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true, 'a mended one is no reason');
  write(f, clean.replace('findings: none', 'findings: listed') + drow('D1', 'high', 'open | pending') + '\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, 'an open finding is never put off');
  assert.match(p.next(), /^step=design-validate$/m);
  write(f, clean);
  for (const [name, text] of [['VERIFICATION', '---\nstatus: gaps_found\n---\n'], ['02-PLAN', '---\nphase: 5\n---\n'], ['SPEC', 'Edit floors\n']] as const) {
    const was = existsSync(p.file(name)) ? read(p.file(name)) : '';
    write(p.file(name), text);
    assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, name);
    if (was) write(p.file(name), was); else rmSync(p.file(name));
  }
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true);
});

test('an older fault found after the yes to the screens is shown to the owner, once', () => {
  const p = built();
  write(p.repo + '/.gsd.conf', 'ui_gates = strict\nreview_provider = codex\nacceptance = off\n');
  p.audit();
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  write(p.file('UAT'), '---\nstatus: complete\n---\n');
  write(p.file('REVIEW'), '---\nstatus: clean\n---\n');
  write(p.file('VALIDATION'), '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  write(p.file('SECURITY'), '---\nthreats_open: 0\n---\n');
  // the code first, then the reports: what comes in the commit of a report was not seen by it
  git(p.repo, 'add', '-A', '--', '.', ':(exclude).planning'); git(p.repo, 'commit', '-q', '--allow-empty', '-m', 'code');
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-qm', 'reports');
  const f = p.file('DESIGN-REVIEW'), clean = read(f), first = read(p.file('UI-AGREED'));
  const door = (id: string, severity: string): string => row(id, severity, LATER).replace('| lost draft |', '| next door: the same without this phase; two bills |');
  const rows = (...r: string[]): void => write(f, clean.replace('findings: none', 'findings: listed') + r.join('\n') + '\n');
  assert.doesNotMatch(first, /^later:/m, 'nothing put off: the record is as it was');
  rows(door('D1', 'low'));
  assert.equal(p.ui('validate').status, 0);
  assert.equal(uiAgree(p.repo, p.dir, '05').open, false, 'a small one asks nobody');
  const step = (): string => p.next().match(/^step=.*$/m)![0], usual = step();
  assert.notEqual(usual, 'step=ui-agree');

  rows(door('D1', 'low'), door('D2', 'high'));
  assert.equal(p.ui('validate').status, 0);
  assert.match(uiAgree(p.repo, p.dir, '05').why, /put off.*DESIGN-REVIEW/);
  let got = p.next();
  assert.match(got, /^step=ui-agree$/m);
  assert.match(got, /^note=.*D2, high.*two bills/m, 'the owner is told which');
  assert.doesNotMatch(got, /D1, low/);
  rows(door('D2', 'high').replace('two bills', 'two\tbills "Fish"'));
  const json = JSON.parse(gsdt('flow-next', ['5', '--repo', p.repo, '--json']).stdout) as object;
  assert.match(JSON.stringify(json), /two\\tbills/, 'a tab in a finding keeps the JSON whole');
  rows(door('D1', 'low'), door('D2', 'high'));
  assert.match(p.ui('approve', '--waive', 'owner: ok').out, /put off/);
  assert.equal(p.ui('agree', '--by', 'owner: later').status, 0);
  assert.match(read(p.file('UI-AGREED')), /^later: [0-9a-f]{64}$/m);
  assert.equal(step(), usual, 'asked once');

  // after the last yes too, and then not round in a circle
  assert.equal(p.ui('approve', '--waive', 'owner: ok').status, 0);
  const done = step();
  assert.doesNotMatch(done, /ui-agree/);
  rows(door('D2', 'high'), door('D3', 'medium'));
  got = p.next();
  assert.match(got, /^step=ui-agree$/m);
  assert.equal(p.ui('agree', '--by', 'owner: later too').status, 0);
  assert.equal(step(), done);
  // the spec that was agreed is still that spec: before the plan the step is the same
  rmSync(p.file('01-PLAN')); rmSync(p.file('01-SUMMARY')); rmSync(p.file('VERIFICATION'));
  assert.equal(uiAgree(p.repo, p.dir, '05').state, 'ok');
  rows(door('D2', 'high'));
  assert.match(p.next(), /^step=ui-agree$/m, 'asked before the plan, so gsdt-plan sees an agreed spec');
});

test('approve refuses while the changed words are not agreed', () => {
  const p = built(false);
  write(p.file('UI-SPEC'), 'Other words\n');
  const r = p.ui('approve', '--waive', 'owner: ok');
  assert.equal(r.status, 1);
  assert.match(r.out, /agree/);
  assert.equal(p.ui('agree', '--by', 'Mona: yes').status, 0);
  assert.equal(p.ui('approve', '--waive', 'owner: ok').status, 0);
});

for (const note of ['', '     # Flag for tracking']) test(`gap rounds are counted by the reports they answer, and the third is the owner's${note === '' ? '' : ', also with the note of gsd-core\'s template behind the mark'}`, () => {
  const p = built(false);
  const commit = (m: string): void => { git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', m); };
  const report = (status: string, k: number): void => { write(p.file('VERIFICATION'), `---\nstatus: ${status}\n---\nrun ${k}\n`); commit(`report ${k}`); };
  const plan = (id: string, one = true): void => {
    write(p.file(`${id}-PLAN`), `---\nphase: 5\ngap_closure: true${note}\n---\n`);
    if (one) commit(`plan ${id}`);
    write(p.file(`${id}-SUMMARY`), '# done\n');
  };
  report('passed', 0);
  plan('02'); // made after UAT
  report('gaps_found', 1);
  assert.equal(gapRounds(p.repo, p.dir, '05'), 0);
  assert.match(p.next(), /^run=\/gsd-plan-phase 5 --gaps$/m);
  plan('03'); plan('04'); // one round, two commits
  assert.equal(gapRounds(p.repo, p.dir, '05'), 1);
  report('gaps_found', 2);
  assert.match(p.next(), /^run=\/gsd-plan-phase 5 --gaps$/m);
  plan('05', false);
  assert.equal(gapRounds(p.repo, p.dir, '05'), 2, 'a plan not committed yet counts');
  commit('all');
  report('gaps_found', 3);
  assert.equal(gapRounds(p.repo, p.dir, '05'), 2);
  const o = p.next();
  assert.match(o, /^step=gaps$/m);
  assert.doesNotMatch(o, /^run=.+$/m);
  assert.match(o, /^stop=.*2 gap rounds/m);
  // the owner's way on is in the words, also for a phase that is past the limit already when the toolkit is updated
  const stop = (): void => assert.match(p.next(), /^stop=.*One more round: \/gsd-plan-phase 5 --gaps, then \/gsd-execute-phase 5 --gaps-only\. Leave it out of this phase: .*to-do/m);
  stop();
  plan('06'); report('gaps_found', 4);
  assert.equal(gapRounds(p.repo, p.dir, '05'), 3);
  stop();
  plan('07'); report('gaps_found', 5);
  assert.equal(gapRounds(p.repo, p.dir, '05'), 4);
  stop();
  // one more round: planned, built, checked; nothing holds it
  write(p.file('08-PLAN'), `---\nphase: 5\ngap_closure: true${note}\n---\n`); commit('plan 08');
  assert.match(p.next(), /^step=execute$/m);
  write(p.file('08-SUMMARY'), '# done\n'); report('passed', 6);
  assert.doesNotMatch(p.next(), /^step=gaps$/m);
});

test('code review: the sheet shown before a finding was put off does not cover it', () => {
  const p = built();
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  uiFixAll(p.dir, '05');
  rmSync(p.file('UI-APPROVAL'));
  p.audit();
  assert.equal(p.ui('sheet').status, 0);
  p.audit(row('U1', 'high', LATER));
  const r = p.ui('approve');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /again/);
  assert.match(p.ui('sheet').out, /U1/);
  assert.equal(p.ui('approve').status, 0);
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
});

test('code review: a duplicate answer too short to count hides nothing', () => {
  const p = built(false);
  const f = p.file('UI-LOOK');
  write(f, read(f).replace(/^- R1: .*$/m, '- R1: bad — clipped | text; outside: old layout; to-do: followup.md\n- R1: ok — x'));
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'complete');
  assert.equal(putOffItems(p.dir, '05').length, 1);
});

test('code review: only a changed specification is agreed late', () => {
  const p = built();
  const f = p.file('DESIGN-REVIEW');
  const clean = read(f);
  write(f, clean.replace(/^comparison: .*$/m, 'comparison: pending'));
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, 'the comparison was never written');
  write(p.file('UI-SPEC'), 'Other words\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false);
  write(f, clean);
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true);
  rmSync(p.file('UI-AGREED'));
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, 'an older phase with no agreement');
  rmSync(p.file('UI-SPEC'));
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false);
});

test('code review: a repair needs every audit row in order, and a real word from the owner', () => {
  const p = built();
  p.audit(row('U1', 'high', 'open | pending'), row('U2', 'high', 'fixed | pending'));
  assert.equal(p.ui('repair').status, 1);
  assert.equal(repairsUsed(p.dir, '05'), 0);
  write(p.file('UI-ROUNDS'), 'repair: 1 | 2026-01-01 | c1 | x | - | U1\nrepair: 2 | 2026-01-01 | c2 | x | - | U2\n');
  p.audit(row('U1', 'high', 'open | pending'));
  assert.notEqual(p.ui('repair', '--by', '|').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 2);
  p.audit();
  assert.notEqual(p.ui('approve', '--waive', '  ').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 2);
});

test('code review: a finding of an older audit is not counted against a build nobody audited', () => {
  const p = built();
  p.audit(row('U1', 'high', 'open | pending'));
  assert.equal(p.ui('repair').status, 0);
  uiFixCheck(p.dir, '05', 'passed', 'cap2', 'other-code');
  p.ui('check');
  assert.equal(repairsUsed(p.dir, '05'), 1);
});

test('code review: gap rounds in a phase folder with letters outside ASCII', () => {
  const repo = tmp('loops-u');
  git(repo, 'init', '-q', '-b', 'develop');
  const dir = repo + '/.planning/phases/05-shop-é';
  for (const k of [1, 2]) {
    write(`${dir}/05-VERIFICATION.md`, `---\nstatus: gaps_found\n---\n${k}\n`);
    git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'report');
    write(`${dir}/05-0${k + 1}-PLAN.md`, '---\ngap_closure: true\n---\n');
    git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'plan');
  }
  assert.equal(gapRounds(repo, dir, '05'), 2);
});

test('confirm round: the same pictures of other code were not audited', () => {
  const p = built();
  uiFixCheck(p.dir, '05', 'passed', 'cap1', 'code-a');
  p.audit(row('U1', 'high', 'open | pending'));
  write(p.file('UI-ROUNDS'), 'repair: 1 | 2026-01-01 | cap1 | code-a | - | U1\n');
  uiFixCheck(p.dir, '05', 'passed', 'cap1', 'code-b');
  p.ui('check');
  assert.equal(repairsUsed(p.dir, '05'), 1);
});

test('confirm round: a critical finding put off without its reason is not a finished audit', () => {
  const p = built();
  p.audit(row('U1', 'critical', 'later | pending'));
  assert.equal(p.ui('repair').status, 1);
  assert.equal(repairsUsed(p.dir, '05'), 0);
  p.audit(row('U1', 'critical', LATER));
  assert.equal(p.ui('repair').status, 0);
});

test('confirm round: the words that are kept are the words that are checked', () => {
  const p = built();
  write(p.file('UI-ROUNDS'), 'repair: 1 | 2026-01-01 | c1 | x | - | U1\nrepair: 2 | 2026-01-01 | c2 | x | - | U2\n');
  p.audit(row('U1', 'high', 'open | pending'));
  assert.notEqual(p.ui('repair', '--by', ' '.repeat(300) + 'X').status, 0);
  p.audit();
  assert.notEqual(p.ui('approve', '--waive', ' '.repeat(300) + 'X').status, 0);
  assert.equal(repairsUsed(p.dir, '05'), 2);
});

test('two rounds of mends in a design review, also after a new start: then a smaller cure or the owner', () => {
  const p = built();
  const f = p.file('DESIGN-REVIEW'), clean = read(f);
  const say = (state: string, ...rounds: string[]): string => {
    write(f, clean.replace('findings: none', [...rounds, 'findings: listed'].join('\n')) + drow('D1', 'high', state) + '\n');
    return p.ui('validate').out;
  };
  const one = 'round: 1 | the form is kept | lost on a language change', two = 'round: 2 | kept there too | typed letters are lost';
  assert.match(say('open | pending', one), /D1 is open \(high\)\. Fix and retest/);
  assert.match(say('open | pending', one, two), /D1 is open \(high\)\. Two rounds are used: take the mend back for a smaller cure, or ask the owner/);
  assert.doesNotMatch(p.next(), /Fix and retest medium or worse/);
  assert.equal(p.ui('validate').status, 1, 'never passed');
  // the sketch or the layout changed again: the review is stale, and the two rounds are still used
  const layout = read(p.file('LAYOUT'));
  write(p.file('LAYOUT'), layout + 'one more line\n');
  assert.match(p.ui('validate').out, /stale review.*Two rounds are used: take the mend back/);
  assert.doesNotMatch(p.next(), /Fix and retest medium or worse/);
  write(p.file('LAYOUT'), layout);
  say('fixed | the link is gone from the form', one, two, 'round: 3 | taken back: no link on the form | nothing lost');
  assert.equal(p.ui('validate').status, 0);
  assert.match(inspectReview(p.repo, p.dir, '05', 'validate').template, /round: <n> \| what was mended \| what the retest found/);
});

test('a serious finding about what a plan changes in the agreed screens goes to the planner, twice at most, then to the owner', () => {
  const p = built(), spec = p.file('UI-SPEC'), f = p.file('DESIGN-REVIEW'), plan = p.file('01-PLAN'), no = p.file('UI-NO');
  rmSync(p.file('01-SUMMARY')); rmSync(p.file('VERIFICATION'));
  const agreed = read(spec), clean = read(f), hash = read(p.file('UI-AGREED')).match(/^spec: (.*)$/m)![1];
  const save = (at: string): void => { git(p.repo, 'add', '-A'); assert.equal(run('git', ['-C', p.repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { env: { ...process.env, GIT_COMMITTER_DATE: at } }).status, 0); };
  write(p.file('REVIEWS'), `---\nphase: 5\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **LOW**: a word\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  save('2030-01-01T00:00:00Z');
  /** the planner writes a plan that changes the dialog; its change goes into the UI-SPEC, and the design review looks at it */
  const round = (n: number): void => {
    write(plan, `---\nphase: 5\nui_deviation_from: ${hash}\n---\n\n## Changes to the agreed screens\n\nA dialog before, now way ${n}.\n`);
    save(`2030-02-0${n}T00:00:00Z`);
    write(spec, `${agreed}Now way ${n}\n`);
    assert.match(p.next(), /^step=design-validate$/m);
    assert.match(p.next(), /leave a finding of medium or worse about that open/);
    const now = inspectReview(p.repo, p.dir, '05', 'validate').template.match(/^spec: .*$/m)![0];
    write(f, clean.replace(/^spec: .*$/m, now).replace('findings: none', 'findings: listed') + drow(`D${n}`, 'high', 'open | pending') + '\n');
  };
  round(1);
  assert.match(p.next(), /^step=design-validate$/m);
  assert.match(p.next(), /^then=.*gsdt-ui agree 5 --review-no/m);
  assert.match(p.next('--all'), /^step=design-validate$[\s\S]*^step=replan$[\s\S]*^step=ui-agree$[\s\S]*^step=execute$/m);
  assert.match(p.ui('agree', '--review-no').out, /not committed/);
  save('2030-02-01T01:00:00Z');
  assert.equal(p.ui('agree', '--review-no').status, 0);
  assert.equal(read(spec), agreed);
  assert.equal(read(f), clean, 'the review is the one that saw the agreed words');
  assert.match(read(no), /^by: the design review$[\s\S]*^- F201: D1, high, .*lost draft.*Remedy: warn$/m);
  assert.match(p.next(), /^step=replan$/m);
  assert.match(p.next(), /^note=.*F201: D1, high/m);
  round(2);
  save('2030-02-02T01:00:00Z');
  assert.equal(p.ui('agree', '--review-no').status, 0);
  assert.match(p.next(), /^note=.*F202: D2, high/m);
  // killed between its writes: the second time it finishes, and is no third round
  const kept = read(no);
  git(p.repo, 'checkout', 'HEAD', '--', spec, f);
  assert.match(p.next(), /^then=.*--review-no/m, 'the flow names the same command again, not the owner');
  assert.equal(p.ui('agree', '--review-no').status, 0);
  git(p.repo, 'checkout', 'HEAD', '--', f);
  assert.equal(p.ui('agree', '--review-no').status, 0, 'also when only the review is missing');
  assert.equal(read(f), clean);
  assert.equal(read(no), kept);
  assert.equal(read(spec), agreed);
  round(3);
  save('2030-02-03T01:00:00Z');
  assert.match(p.ui('agree', '--review-no').out, /2 rounds.*the user decides/);
  assert.match(p.next(), /^then=gsdt-ui agree 5 --no "/m);
  assert.match(p.next(), /^stop=.*show the user the open findings/m);
  assert.equal(p.ui('agree', '--no', 'owner: keep the dialog').status, 0);
  assert.match(p.next(), /^step=replan$/m);
  assert.match(p.next(), /keep the dialog/);
});

test('a gap plan changes the agreed screens while a plan is built: the yes and the no both have a way', () => {
  const p = built(), spec = p.file('UI-SPEC'), agreed = read(spec), hash = read(p.file('UI-AGREED')).match(/^spec: (.*)$/m)![1], f = p.file('DESIGN-REVIEW');
  write(p.file('REVIEWS'), `---\nphase: 5\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **LOW**: a word\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  write(p.file('02-PLAN'), `---\nphase: 5\ngap_closure: true\nui_deviation_from: ${hash}\n---\n\n## Changes to the agreed screens\n\nA dialog before, now a page.\n`);
  const save = (): void => { git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '--allow-empty', '-m', 'x', '--date', '2030-02-01T00:00:00Z'); };
  save();
  // the words go into the UI-SPEC and the review looks at them in one step: written at ui-agree, they only send the work back to the review
  assert.match(p.next(), /^step=design-validate$/m);
  assert.match(p.next(), /^run=gsdt-screens validate 5$/m);
  assert.match(p.next(), /^note=.*First write into 05-UI-SPEC\.md what the plan changes in the screens, nothing else/m);
  assert.match(p.next(), /^note=.*a fresh helper that did not write it \(gsdt-rules helper\) reviews that change.*Under comparison: say what was changed, from which plan, who wrote it, and that the user has not agreed to it yet/m);
  write(spec, agreed + 'Now a page\n');
  assert.match(p.next(), /^step=design-validate$/m, 'written, and not looked at yet');
  write(f, read(f).replace(/^spec: .*$/m, inspectReview(p.repo, p.dir, '05', 'validate').template.match(/^spec: .*$/m)![0]));
  save();
  assert.match(p.next(), /^then=gsdt-ui agree 5 --by .*--no "/m, 'both answers are named');
  assert.match(p.next(), /^step=ui-agree\nnote=.*nobody agreed to it yet.*A dialog before, now a page|^note=.*nobody agreed to it yet.*A dialog before, now a page/m, 'written into the spec is no yes');
  assert.equal(p.ui('agree', '--no', 'owner: keep the dialog').status, 0, p.ui('agree', '--no', 'owner: keep the dialog').out);
  save();
  assert.equal(read(spec), agreed);
  assert.match(p.next(), /^step=gaps\nrun=\/gsd-plan-phase 5 --gaps$/m, 'the job that plans the gaps hears it');
  assert.match(p.next(), /^note=.*keep the dialog.*05-02-PLAN\.md/m);
  assert.doesNotMatch(p.next(), /^note=.*05-01-PLAN\.md/m, 'a built plan stays as it is');
  assert.doesNotMatch(p.next('--all'), /^step=replan$/m);
  // a review newer than the plans: the replan is for a phase with nothing built, and gsdt-plan refuses it here
  write(p.file('REVIEWS'), read(p.file('REVIEWS')) + '\nlooked again\n');
  git(p.repo, 'add', '-A');
  process.env.GIT_COMMITTER_DATE = '2030-03-01T00:00:00Z';
  git(p.repo, 'commit', '-q', '-m', 'review');
  delete process.env.GIT_COMMITTER_DATE;
  assert.match(p.next(), /^step=gaps$/m, 'also with a newer review');
  write(p.file('02-SUMMARY'), '# done\n');
  assert.match(p.ui('agree', '--no', 'owner: no').out, /every plan of this phase is built/);
});

test('a gap plan changes the agreed screens, and the design review is not asked for now: ui-agree writes the change, and no review is paid', () => {
  const gapPlan = (p: ReturnType<typeof built>): void => {
    write(p.file('02-PLAN'), `---\nphase: 5\ngap_closure: true\nui_deviation_from: ${read(p.file('UI-AGREED')).match(/^spec: (.*)$/m)![1]}\n---\n\n## Changes to the agreed screens\n\nA dialog before, now a page.\n`);
    git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'gap plan');
  };
  const isAgree = (p: ReturnType<typeof built>): void => {
    assert.match(p.next(), /^step=ui-agree$/m, p.next());
    assert.match(p.next(), /^note=.*A dialog before, now a page.*change only the UI-SPEC: write into it what the plan changes/m);
    assert.doesNotMatch(p.next('--all').split(/^step=ui-agree$/m)[0]!, /^step=design-validate$/m);
  };
  // this phase never needed the review
  const none = built();
  rmSync(none.file('DESIGN-REVIEW'));
  write(none.file('LAYOUT'), read(none.file('LAYOUT')).replace('design-review: required\n', ''));
  gapPlan(none);
  isAgree(none);
  // the build changed DESIGN.md: the review comes once, after the last build
  const late = built();
  write(`${late.repo}/.planning/design/DESIGN.md`, `${read(`${late.repo}/.planning/design/DESIGN.md`)}\nA new token\n`);
  gapPlan(late);
  isAgree(late);
});

test('gsdt-ui agree --no, cut off in the middle of a file: the file is the old one, and the same words again finish it', { skip: process.platform === 'win32' }, () => {
  const p = built(), spec = p.file('UI-SPEC'), long = 'Use a dialog, and say what happens to the draft\n'.repeat(6000);
  rmSync(p.file('01-SUMMARY')); rmSync(p.file('VERIFICATION')); rmSync(p.file('DESIGN-REVIEW'));
  write(p.file('LAYOUT'), read(p.file('LAYOUT')).replace('design-review: required\n', ''));
  write(spec, long);
  assert.equal(p.ui('agree', '--by', 'owner: yes').status, 0);
  write(p.file('01-PLAN'), `---\nphase: 5\nui_deviation_from: ${read(p.file('UI-AGREED')).match(/^spec: (.*)$/m)![1]}\n---\n# plan\n`);
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'agreed');
  write(spec, 'a page now\n');
  git(p.repo, 'commit', '-q', '-am', 'the plan changes it');
  // no file may grow over 64 blocks: the write stops in the middle, as a kill would
  const cut = spawnSync('sh', ['-c', 'ulimit -f 64; exec "$@"', 'sh', process.execPath, path.join(import.meta.dirname, '../../src/launch.mjs'), 'ui', 'agree', '5', '--repo', p.repo, '--no', 'owner: keep it'], { encoding: 'utf8' });
  assert.notEqual(cut.status, 0);
  assert.equal(read(spec), 'a page now\n', 'whole or not at all');
  const again = p.ui('agree', '--no', 'owner: keep it');
  assert.equal(again.status, 0, again.out);
  assert.equal(read(spec), long);
  assert.equal(read(p.file('UI-NO')).match(/^## No/gm)?.length, 1);
  assert.deepEqual(readdirSync(p.dir).filter((n) => n.endsWith('.tmp')), []);
});

test('a finding of the design review with no plan that changes the screens stays what it was: mend and retest', () => {
  const p = built(), f = p.file('DESIGN-REVIEW');
  rmSync(p.file('01-SUMMARY')); rmSync(p.file('VERIFICATION'));
  write(f, read(f).replace('findings: none', 'findings: listed') + drow('D1', 'high', 'open | pending') + '\n');
  assert.match(p.next(), /Fix and retest medium or worse/);
  assert.match(p.ui('agree', '--review-no').out, /no plan changes the agreed screens/);
});

test('the design review before the build ends at the small points', () => {
  const p = built();
  const f = p.file('DESIGN-REVIEW');
  const clean = read(f);
  const rows = (...r: string[]): void => write(f, clean.replace('findings: none', 'findings: listed') + r.join('\n') + '\n');
  rows(drow('D1', 'low', 'open | pending'), drow('D2', 'suggestion', 'open | pending'), drow('D3', 'high', 'fixed | retested the row'));
  let r = p.ui('validate');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Only small findings are open \(D1, D2\)\. Stop changing the sketch/);
  rows(drow('D1', 'low', 'open | pending'), drow('D4', 'medium', 'open | pending'));
  r = p.ui('validate');
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.out, /Stop changing the sketch/);
  assert.match(p.next(), /^note=.*Fix and retest medium or worse.*only low or suggestion findings are open, stop changing the sketch/m);
  write(f, clean);
  assert.doesNotMatch(p.ui('validate').out, /Stop changing the sketch/);
  assert.match(gsdt('rules', ['skill', 'gsdt-design', '--part', 'validate']).stdout.replace(/\s+/g, ' '), /With only small findings open, stop: every change makes the review stale/);
});

/** the phase of built(), back in the middle of its build: one plan done, one to go, DESIGN.md changed by the build */
function building() {
  const p = built();
  rmSync(p.file('VERIFICATION'));
  write(p.file('02-PLAN'), '---\nphase: 5\n---\n# plan\n');
  const design = p.repo + '/.planning/design/DESIGN.md';
  write(design, '# Style\nSidePanel: 344 wide\n');
  const guard = (skill: string): number => gsdt('worktree-guard', [], {
    input: JSON.stringify({ tool_name: 'Skill', tool_input: { skill, args: '5' } }), env: { CLAUDE_PROJECT_DIR: p.repo },
  }).status;
  return { ...p, design, guard };
}

test('DESIGN.md changed by the build does not stop the build', () => {
  const p = building();
  assert.match(p.next(), /^step=execute$/m);
  assert.equal(p.guard('gsd-execute-phase'), 0);
  assert.equal(p.guard('gsd-plan-phase'), 0, 'a gap plan');
  const r = p.ui('validate');
  assert.equal(r.status, 1, 'the review is still open');
  assert.match(r.out, /changed: design system; the build changed it\)/);
  assert.match(r.out, /only the changed lines of DESIGN\.md/);
  assert.doesNotMatch(r.out, /full review/);
});

test('DESIGN.md changed before the build still asks for a full review first', () => {
  const p = building();
  rmSync(p.file('01-SUMMARY'));
  assert.match(p.next(), /^step=design-validate$/m);
  assert.equal(p.guard('gsd-execute-phase'), 2);
  assert.match(p.ui('validate').out, /changed: design system; full review\)/);
});

test('during the build only DESIGN.md can wait: any other change or an open point stops it', () => {
  const p = building();
  const f = p.file('DESIGN-REVIEW');
  const clean = read(f);
  const stops = (what: string): void => {
    assert.match(p.next(), /^step=design-validate$/m, what);
    assert.equal(p.guard('gsd-execute-phase'), 2, what);
  };
  for (const name of ['SPEC', 'LAYOUT', 'UI-SPEC']) {
    const was = read(p.file(name));
    write(p.file(name), was + 'one more line\n');
    stops(name);
    write(p.file(name), was);
  }
  write(f, clean.replace('findings: none', 'findings: listed') + drow('D1', 'high', 'fixed | retested the row') + '\n');
  assert.match(p.next(), /^step=execute$/m, 'a mended one stops nothing');
  write(f, clean.replace('findings: none', 'findings: listed') + drow('D1', 'high', 'open | pending') + '\n');
  stops('an open finding');
  write(f, clean.replace(/^source: .*\n/m, ''));
  stops('no valid record: what changed is not known');
  write(f, clean.replace(/^access: .*$/m, 'access:'));
  stops('an answer is missing');
  write(f, clean);
  assert.match(p.next(), /^step=execute$/m);
});

test('DESIGN.md is compared once after the build, before the yes, and the finish waits for it', () => {
  const p = building();
  write(p.file('02-SUMMARY'), '# done\n');
  assert.doesNotMatch(p.next(), /^step=design-validate$/m, 'the verification comes first');
  write(p.file('VERIFICATION'), '---\nstatus: gaps_found\n---\n');
  assert.match(p.next(), /^step=gaps$/m);
  write(p.file('VERIFICATION'), '---\nstatus: passed\n---\n');
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  p.audit();
  const steps = (): string[] => p.next('--all').match(/^step=.*$/gm)!.map((s) => s.slice(5));
  let s = steps();
  assert.ok(s.indexOf('verify-work') < s.indexOf('design-validate') && s.indexOf('design-validate') < s.indexOf('ui-approve'), s.join(' '));
  assert.equal(s.filter((x) => x === 'design-validate').length, 1, s.join(' '));
  assert.doesNotMatch(gsdt('accept', ['run', '5', '--repo', p.repo]).out, /screens validate/);
  const finish = uiFinishGate(p.repo, 'phase-5-shop', p.repo);
  assert.match(finish.stderr, /changed lines of DESIGN\.md/);
  assert.equal(finish.ok, false);
  assert.equal(p.ui('approve', '--waive', 'owner: ok').status, 1);

  // the words of the UI-SPEC changed too: both are compared at the same late step
  const spec = read(p.file('UI-SPEC'));
  write(p.file('UI-SPEC'), 'Use a dialog. The button says Save.\n');
  p.audit();
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true);
  s = steps();
  assert.ok(s.indexOf('verify-work') < s.indexOf('design-validate') && s.indexOf('design-validate') < s.indexOf('ui-agree'), s.join(' '));
  write(p.file('UI-SPEC'), spec);
  p.audit();

  const now = inspectReview(p.repo, p.dir, '05', 'validate');
  const f = p.file('DESIGN-REVIEW');
  write(f, read(f).replace(/^source: .*\n/gm, '').replace(/^inputs: .*$/m, [`inputs: ${now.inputs}`, ...now.record].join('\n')));
  assert.equal(p.ui('validate').status, 0);
  assert.ok(!steps().includes('design-validate'));
});

test('code review: DESIGN.md that waits is no dead end when a yes is due during the build', () => {
  const p = building();
  const spec = 'Use a dialog. The button says Save.\n';
  write(p.file('UI-SPEC'), spec);
  const f = p.file('DESIGN-REVIEW');
  const line = inspectReview(p.repo, p.dir, '05', 'validate').template.match(/^spec: .*$/m)![0];
  write(f, read(f).replace(/^spec: .*$/m, line));
  assert.match(p.next(), /^step=ui-agree$/m);
  const r = p.ui('agree', '--by', 'owner: yes');
  assert.equal(r.status, 0, r.out);
  assert.match(p.next(), /^step=execute$/m);
  // before the build it is refused, as ever
  rmSync(p.file('01-SUMMARY'));
  assert.equal(p.ui('agree', '--by', 'owner: yes').status, 1);
});

test('code review: only a real built plan starts the build, however its file is written', () => {
  const p = building();
  rmSync(p.file('01-SUMMARY'));
  write(p.file('notes-PLAN'), 'x\n');
  write(p.file('notes-SUMMARY'), 'x\n');
  assert.match(p.ui('validate').out, /full review/, 'not a plan');
  write(`${p.dir}/05-01-SUMMARY.md/keep`, 'x\n');
  assert.match(p.ui('validate').out, /full review/, 'a folder is no summary');
  rmSync(`${p.dir}/05-01-SUMMARY.md`, { recursive: true });
  write(`${p.dir}/05-01-summary.MD`, '# done\n');
  assert.match(p.ui('validate').out, /the build changed it/);
});

test('code review: the way to read the changed lines shows what is not committed too', () => {
  const p = building();
  write(p.file('02-SUMMARY'), '# done\n');
  write(p.file('VERIFICATION'), '---\nstatus: passed\n---\n');
  const cmd = p.next('--all').match(/git diff "\$\(git log[^)]*\)" -- \.planning\/design\/DESIGN\.md/)![0];
  assert.match(run('sh', ['-c', cmd], { cwd: p.repo }).out, /^\+SidePanel: 344 wide$/m);
});

test('confirm round: the late step counts the same built plans, and needs a UI specification', () => {
  const p = building();
  write(p.file('VERIFICATION'), '---\nstatus: passed\n---\n');
  write(p.file('UI-SPEC'), 'Use a dialog. The button says Save.\n');
  write(`${p.dir}/05-02-SUMMARY.md/keep`, 'x\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), false, 'a folder is no summary');
  rmSync(`${p.dir}/05-02-SUMMARY.md`, { recursive: true });
  write(`${p.dir}/05-02-summary.MD`, '# done\n');
  assert.equal(uiAgreeLate(p.repo, p.dir, '05'), true);

  const q = building();
  rmSync(q.file('UI-SPEC'));
  const f = q.file('DESIGN-REVIEW');
  write(f, read(f).replace(/^spec: .*$/m, 'spec: pending'));
  assert.match(q.next(), /^step=design-validate$/m, 'no specification yet: the review comes first');
  assert.match(q.ui('validate').out, /full review/);
});

/** a check that keeps a hash for each picture, as gsdt-ui check writes it */
function hashed(p: ReturnType<typeof built>, cap: string, home: string, cart: string): void {
  uiFixCheck(p.dir, '05', 'passed', cap);
  write(p.file('UI-CHECK'), `${read(p.file('UI-CHECK'))}\n## Picture hashes\n\n- home-375-aaaaaa.png | ${home}\n- cart-375-bbbbbb.png | ${cart}\n`);
}
/** the lines of one picture of the look */
const part = (p: ReturnType<typeof built>, page: string): string => read(p.file('UI-LOOK')).split(/^## /m).find((x) => x.startsWith(`${page} at `)) ?? '';

test('the look after a change judges only the pictures that changed; a bad or open line is never made good', () => {
  const p = built(false);
  rmSync(p.file('UI-LOOK'));
  hashed(p, 'cap1', 'h1', 'c1');
  assert.equal(p.ui('look').status, 0);
  write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/^- (R\d+|Q1): $/gm, '- $1: ok — $1 seen in the picture')
    .replace('- R1: ok — R1 seen in the picture', '- R1: bad — the title is cut off').replace('- R2: ok — R2 seen in the picture', '- R2: '));
  hashed(p, 'cap2', 'h1', 'c2');
  const r = p.ui('look');
  assert.equal(r.status, 0, r.out);
  assert.match(part(p, '/'), /^- R1: bad — the title is cut off$/m);
  assert.match(part(p, '/'), /^- R2: $/m);
  assert.match(part(p, '/'), /^- R3: ok — R3 seen in the picture$/m);
  assert.doesNotMatch(part(p, '/cart'), /^- (R\d+|Q1): \S/m, 'its picture changed');
  assert.match(part(p, '/cart'), /^ {2}was: ok — R3 seen in the picture$/m);
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'open');
  write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/^- (R\d+|Q1): $/gm, '- $1: ok — $1 seen again in the picture'));
  assert.equal(uiLookState(p.repo, p.dir, '05'), 'bad');
  // a check from before the hashes: every line is judged again, as ever
  uiFixCheck(p.dir, '05', 'passed', 'cap3');
  assert.equal(p.ui('look').status, 0);
  assert.doesNotMatch(read(p.file('UI-LOOK')), /^- (R\d+|Q1): \S/m);
});

test('a look whose ok lines are in the side file keeps them for a picture that did not change; a side file that was changed keeps nothing', () => {
  const p = built(false), side = p.file('UI-LOOK-ok'), conf = `${p.repo}/.gsd.conf`;
  write(conf, `${read(conf)}planning_max_kib = 16\n`);
  rmSync(p.file('UI-LOOK'));
  hashed(p, 'cap1', 'h1', 'c1');
  assert.equal(p.ui('look').status, 0);
  write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/^- (R\d+|Q1): $/gm, `- $1: ok — $1 seen in the picture ${'and so on '.repeat(200)}end`)
    .replace(/- R1: ok .*/, '- R1: bad — the title is cut off'));
  assert.match(p.ui('look').out, /ok line\(s\) moved/);
  assert.match(part(p, '/'), /^seen: [0-9a-f]{16}$/m, 'what it was judged on stays in the look');
  assert.doesNotMatch(read(p.file('UI-LOOK')), /^- R3: /m);
  assert.doesNotMatch(read(side), /^seen: /m);
  const [look, ok] = [read(p.file('UI-LOOK')), read(side)];

  hashed(p, 'cap2', 'h1', 'c2');
  assert.equal(p.ui('look').status, 0);
  assert.match(part(p, '/'), /^- R1: bad — the title is cut off$/m);
  assert.match(part(p, '/'), /^- R3: ok — R3 seen in the picture .*end$/m);
  assert.doesNotMatch(part(p, '/cart'), /^- (R\d+|Q1): \S/m, 'its picture changed');

  write(p.file('UI-LOOK'), look);
  write(side, ok.replace('R3 seen', 'R3 made up'));
  assert.equal(p.ui('look').status, 0);
  assert.doesNotMatch(read(p.file('UI-LOOK')), /^- (R\d+|Q1): \S/m, 'every line is judged again');
});

test('another chosen sketch, or another user, in the layout: every line of a page is judged again', () => {
  const p = built(false), layout = p.file('LAYOUT'), was = read(layout);
  assert.match(was, /^sketch: /m);
  rmSync(p.file('UI-LOOK'));
  hashed(p, 'cap1', 'h1', 'c1');
  assert.equal(p.ui('look').status, 0);
  const answered = read(p.file('UI-LOOK')).replace(/^- (R\d+|Q1): $/gm, '- $1: ok — $1 seen in the picture');
  for (const [now, kept] of [[was, true], [was.replace(/^sketch: .*$/m, 'sketch: skip another one was chosen'), false], [`user: somebody else, once a year\n${was.replace(/^user: .*\n/m, '')}`, false]] as const) {
    write(layout, was);
    hashed(p, 'cap1', 'h1', 'c1');
    write(p.file('UI-LOOK'), answered);
    write(layout, now);
    hashed(p, 'cap2', 'h1', 'c1');
    assert.equal(p.ui('look').status, 0);
    assert.equal(/^- R\d+: ok/m.test(part(p, '/')), kept, now);
  }
});

test('a walked job keeps its ease answers only while every one of its pictures is the same', () => {
  const p = built(false);
  rmSync(p.file('UI-LOOK'));
  const walked = (cap: string, second: string): void => {
    hashed(p, cap, 'h1', 'c1');
    write(p.file('UI-CHECK'), `${read(p.file('UI-CHECK'))}- task-0.png | s0\n- task-1.png | ${second}\n\n## Walks\n\n- T1 | 375 | Change the name | 1 | 3 | done\n\n## Walk shots\n\n- T1 | 375 | 0 | start / | task-0.png\n- T1 | 375 | 1 | click Save | task-1.png\n`);
  };
  walked('cap1', 'w1');
  assert.equal(p.ui('look').status, 0);
  write(p.file('UI-LOOK'), read(p.file('UI-LOOK')).replace(/^- (E\d+): $/gm, '- $1: ok — $1 seen in the walk'));
  walked('cap2', 'w1');
  assert.equal(p.ui('look').status, 0);
  assert.match(part(p, 'T1'), /^- E1: ok — E1 seen in the walk$/m);
  walked('cap3', 'w2');
  assert.equal(p.ui('look').status, 0);
  assert.doesNotMatch(part(p, 'T1'), /^- E\d+: \S/m);
});

/** the screens with their local pictures, shown to the owner and approved */
function approved() {
  const p = built(false);
  const shots = `${p.dir}/05-SHOTS`;
  write(`${shots}/.gitignore`, '*\n');
  const sheet = (taken: string): void => write(`${shots}/index.html`, `<p>${taken}</p><img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n`);
  sheet('monday');
  write(`${shots}/home-375-aaaaaa.png`, 'home\n');
  write(`${shots}/cart-375-bbbbbb.png`, 'cart\n');
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  assert.equal(p.ui('sheet').status, 0);
  const r = p.ui('approve');
  assert.equal(r.status, 0, r.out);
  const audit = (...rows: string[]): void => write(p.file('UX-AUDIT'), `# Audit\n\n## Findings\n\n${rows.join('\n')}\n`);
  return { ...p, shots, sheet, auditRows: audit };
}

test('the same pictures keep the yes to the screens, also with another sheet and another review', () => {
  const p = approved();
  p.sheet('tuesday');
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\nnew words\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  assert.equal(uiGate(p.repo, p.dir, '05'), '');
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
});

test('what was waived is one point, whatever it measures today; a mark is one point, whatever it held', () => {
  const p = approved(), base = read(p.file('UI-CHECK')), now = (...parts: string[]): void => write(p.file('UI-CHECK'), `${base}\n${parts.join('\n\n')}\n`);
  const waived = (words: string): string => `## Waived\n\n- ${words}`;
  const yes = (): void => { assert.equal(p.ui('sheet').status, 0); const r = p.ui('approve'); assert.equal(r.status, 0, r.out); };
  now(waived('C4 | / | 375 | .price | contrast 3.9:1, needs 4.5:1 — waived: Mona: fine, 2 weeks')); yes();
  now(waived('C4 | / | 375 | .price | contrast 4.1:1, needs 4.5:1 — waived: Mona: fine, 2 weeks'));
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
  for (const other of ['C4 | / | 768 | .price | contrast 3.9:1, needs 4.5:1 — waived: Mona: fine, 2 weeks', 'C4 | / | 375 | .price2 | contrast 3.9:1, needs 4.5:1 — waived: Mona: fine, 2 weeks',
    'C4 | / | 375 | .price | text is 9px — waived: Mona: fine, 2 weeks', 'C4 | / | 375 | .price | contrast 3.9:1, needs 4.5:1 — waived: Mona: fine, 3 weeks']) {
    now(waived(other)); assert.equal(uiNewSinceYes(p.dir, '05').length, 1, other);
  }
  // a yes from before: its key held the numbers
  const line = 'C4 | / | 375 | .price | contrast 3.9:1, needs 4.5:1 — waived: Mona: fine, 2 weeks', old = createHash('sha256').update(`Waived|${line}`).digest('hex').slice(0, 16);
  now(waived(line)); write(p.file('UI-APPROVAL'), read(p.file('UI-APPROVAL')).replace(/^listed: .*$/m, `listed: ${old}`));
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
  const mark = '/ | .nr | record number';
  now(`## Not compared\n\n- ${mark} — 2 places: #4711, #1200`); assert.match(uiNewSinceYes(p.dir, '05').join(), /changes by itself: .*2 places: #4711, #1200/); yes();
  now(`## Not compared\n\n- ${mark} — 1 place: #9`); assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
  now(`## Not compared\n\n- ${mark} — its page was not opened in this check`); assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
  now(`## Marked, but fitted nowhere\n\n- ${mark}`); assert.deepEqual(uiNewSinceYes(p.dir, '05'), []);
  now('## Marked, but fitted nowhere\n\n- / | .other | record number'); assert.match(uiNewSinceYes(p.dir, '05').join(), /fitted nowhere, so it is compared: .*other/);
  assert.match(read(p.file('UI-APPROVAL')), /^listed: /m);
});

test('a serious finding that a new visual review brings is a new point; a review with nothing new and nothing serious is none', () => {
  const p = approved(), review = (words: string): void => write(p.file('UI-REVIEW'), `---\ncapture: cap1\n---\n${words}\n`);
  for (const words of ['There are no BLOCKER findings.', 'No BLOCKER. Three WARNINGs, below.\n1. **WARNING: the label is faint**', '- BLOCKER: 0', '| BLOCKER | 0 |', '- Critical paths: all fine', '**Critical user flows:** ok', '| Critical paths | working |']) {
    review(words);
    assert.deepEqual(uiNewSinceYes(p.dir, '05'), [], words);
    assert.equal(uiApprovalState(p.dir, '05'), 'ok', words);
  }
  for (const words of ['1. **BLOCKER: "Save" cannot be reached by keyboard**', '- **W-V1 (BLOCKER, new):** the box hides "Sign out"', '| V-2 | critical | The total is cut off |', 'No other BLOCKER, but this BLOCKER: the text is gone', '- Critical paths: all fine but the payment', '- Critical paths: broken', '- Critical: all fine']) {
    review(words);
    assert.equal(uiNewSinceYes(p.dir, '05').length, 1, words);
    assert.equal(uiApprovalState(p.dir, '05'), 'stale', words);
    assert.match(uiGate(p.repo, p.dir, '05'), /^ui-approve\|stale\|something is on the sheet/, words);
  }
  // seen by the owner with a new yes: it is known, also under other words around it
  assert.equal(p.ui('sheet').status, 0);
  assert.equal(p.ui('approve').status, 0);
  p.sheet('wednesday');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
});

test('an audit row with the same number, screen and impact but another problem is a new point', () => {
  const p = approved(), was = row('U1', 'high', LATER);
  p.auditRows(was);
  assert.equal(p.ui('sheet').status, 0);
  assert.equal(p.ui('approve').status, 0);
  p.sheet('tuesday');
  const c = was.split('|');
  p.auditRows(c.map((x, i) => (i === 4 ? ' told in other words ' : x)).join('|'));
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), [], 'only the evidence was written anew');
  p.auditRows(c.map((x, i) => (i === 3 ? ' quite another thing to do ' : x)).join('|'));
  assert.equal(uiNewSinceYes(p.dir, '05').length, 1);
});

test('the yes to the screens never covers a new point, a changed picture or another capture', () => {
  const p = approved();
  p.sheet('tuesday');
  p.auditRows(row('U1', 'high', LATER));
  assert.equal(uiApprovalState(p.dir, '05'), 'stale');
  assert.match(uiGate(p.repo, p.dir, '05'), /^ui-approve\|stale\|.*put off/);
  assert.equal(uiNewSinceYes(p.dir, '05').length, 1);
  assert.match(uiNewSinceYes(p.dir, '05')[0]!, /U1/);
  assert.equal(p.ui('sheet').status, 0);
  assert.equal(p.ui('approve').status, 0);
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  // the same point once more, only its retest is told anew: nothing new
  p.auditRows(row('U1', 'high', LATER.replace('to-do: .planning/todos/draft.md', 'to-do: .planning/todos/draft.md ')));
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  // something that could not be checked any more is new too
  write(p.file('UI-CHECK'), `${read(p.file('UI-CHECK'))}\n## Not checked\n\n- C7 | / | * | no main button named\n`);
  assert.equal(uiApprovalState(p.dir, '05'), 'stale');
  uiFixCheck(p.dir, '05', 'passed', 'cap1');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  write(`${p.shots}/cart-375-bbbbbb.png`, 'another cart\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale', 'a changed picture');
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), [], 'then the whole screens are asked, not one point');
  write(`${p.shots}/cart-375-bbbbbb.png`, 'cart\n');
  write(`${p.shots}/more-375.png`, 'one more\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale', 'a picture more');
  rmSync(`${p.shots}/more-375.png`);
  uiFixCheck(p.dir, '05', 'passed', 'cap2');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale', 'another capture');
});

test('the owner test on the sheet says something else: the yes does not stay', () => {
  const p = built(false);
  const shots = `${p.dir}/05-SHOTS`;
  write(`${shots}/.gitignore`, '*\n');
  write(`${shots}/index.html`, '<body>\n<img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n</body>\n');
  write(`${shots}/home-375-aaaaaa.png`, 'home\n');
  write(`${shots}/cart-375-bbbbbb.png`, 'cart\n');
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\n');
  const result = { id: 'A1', verdict: 'pass' as const, name: 'Rename', saw: 'The new name', picture: '' };
  uiFixAccept(p.repo, p.dir, '05', { results: [result] });
  assert.equal(p.ui('sheet').status, 0);
  assert.equal(p.ui('approve').status, 0);
  write(`${shots}/index.html`, read(`${shots}/index.html`).replace('<body>', '<body>\n<p>later</p>'));
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  uiFixAccept(p.repo, p.dir, '05', { results: [{ ...result, verdict: 'unclear' as const }] });
  assert.equal(uiApprovalState(p.dir, '05'), 'stale');
});

test('the commit of the yes is gone (rebased, another clone): flow-next names the yes, and a new yes closes it', () => {
  const p = built(false);
  uiFixAll(p.dir, '05'); // the pictures too
  write(p.file('UI-REVIEW'), '---\ncapture: cap1\n---\nfine\n');
  const yes = (): void => { assert.equal(p.ui('sheet').status, 0); const r = p.ui('approve'); assert.equal(r.status, 0, r.out); };
  yes();
  const gate = (): string => uiGate(p.repo, p.dir, '05'), other = (): string => p.next('--all');
  assert.equal(gate(), '');
  assert.doesNotMatch(other(), /^step=ui-(look|approve)$/m);
  write(p.file('UI-APPROVAL'), read(p.file('UI-APPROVAL')).replace(/^built:.*$/m, `built: ${'a'.repeat(40)}`));
  assert.match(other(), /^step=ui-approve$/m);
  assert.doesNotMatch(other(), /^step=ui-look$/m);
  yes();
  assert.equal(gate(), '');
  assert.doesNotMatch(other(), /^step=ui-(look|approve)$/m);
});
