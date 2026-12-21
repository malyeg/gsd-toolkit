import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { test } from 'node:test';
import { gsdt, git, tmp, write } from './g1-helpers.ts';
import { uiFixCheck, uiFixLook } from './ui-fixture.ts';
import { uiCodeState, uiGate } from '../../src/ui.ts';

function setup() {
  const repo = tmp('design');
  const dir = repo + '/.planning/phases/05-shop';
  const file = (name: string) => dir + '/05-' + name + '.md';
  const call = (sub: string, ...args: string[]) => gsdt('ui', [sub, '5', '--repo', repo, ...args]);
  const next = () => gsdt('flow-next', ['5', '--repo', repo]).out;
  git(repo, 'init', '-q', '-b', 'develop');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(repo, 'checkout', '-q', '-b', 'phase-5-shop');
  write(repo + '/.planning/design/DESIGN.md', '# Style\n');
  write(repo + '/.planning/config.json', '{"workflow":{"tdd_mode":true}}');
  write(file('CONTEXT'), '# Decisions');
  write(file('SPEC'), 'Edit rooms');
  write(repo + '/.gsd.conf', 'ui_gates = strict\n');
  write(file('LAYOUT'), 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /rooms\n## Tasks\n### T1: Edit a room\nstart: /rooms\nbudget: 1\n- click: Edit\n');
  return { repo, dir, file, call, next };
}
function complete(file: string) {
  const observations: Record<string,string> = {
    reviewer: 'independent tester', patterns: 'Inline name change kept the row visible.',
    scale: 'Tried a filtered list of 200 items.', recovery: 'Cancel restored focus to the pencil.',
    visual: 'At 375px the action stays clear of the keyboard.', context: 'Selecting another site kept its own filters.',
    access: 'Keyboard Tab reached both fields and the label was announced.',
    exploration: 'Tried opening a second item from a filtered page and backing out. The selected row stayed visible.',
    findings: 'none',
  };
  write(file, readFileSync(file, 'utf8').replace(/^(\w+): *$/gm, (s,k)=> observations[k] ? k+': '+observations[k] : s));
}
test('new layouts request independent review before the UI spec, strict guard and agreement', () => {
  const { repo, file, call, next } = setup();
  const review = file('DESIGN-REVIEW');
  assert.match(next(), /^step=design-validate$/m);
  const guard = (cmd: string) => gsdt('worktree-guard',['--command',cmd,'--args','5','--repo',repo]);
  assert.match(guard('gsd-ui-phase').out, /gsdt-screens validate/);
  assert.equal(call('validate').status, 1);
  assert.ok(existsSync(review));
  assert.match(call('validate').out, /reviewer/);
  complete(review);
  assert.equal(call('validate').status, 0);
  assert.match(next(), /^step=ui-phase$/m);
  assert.equal(guard('gsd-ui-phase').status, 0);
  write(file('UI-SPEC'), 'Use a dialog');
  assert.match(next(), /^step=design-validate$/m);
  assert.match(call('agree','--by','owner: yes').out, /validate/);
  assert.match(guard('gsd-plan-phase').out, /validate/);
  const hash = call('validate').out.match(/spec: [a-f0-9]{64}/)?.[0];
  assert.ok(hash);
  write(review, readFileSync(review, 'utf8').replace('spec: pending', hash));
  assert.match(call('validate').out, /comparison/);
  assert.match(next(), /^step=design-validate$/m);
  write(review, readFileSync(review, 'utf8').replace('comparison: pending', 'comparison: C19 now keeps the short edit in the selected row dialog.'));
  assert.match(next(), /^step=ui-agree$/m);
  assert.equal(call('agree','--by','owner: yes').status,0);
  assert.match(next(), /^step=plan$/m);
  write(repo+'/.planning/design/DESIGN.md','updated');
  assert.match(next(), /^step=design-validate$/m);
  const before = readFileSync(review,'utf8');
  assert.match(call('validate').out,/stale/);
  assert.equal(readFileSync(review,'utf8'),before);
});
test('findings are read-only, reject placeholder evidence, malformed findings and unresolved risks', () => {
  const { file, call } = setup();
  const review = file('DESIGN-REVIEW');
  assert.match(call('findings').out,/missing/);
  assert.ok(!existsSync(review));
  call('validate');
  complete(review);
  const base = readFileSync(review,'utf8');
  const finding = 'D1 | high | /rooms | Edit row 1 | editor at end | lost place | use dialog | ';
  for (const row of [finding+'open | waiting', finding+'fixed | TODO', finding+'accepted | yes', 'D2 | misspelled', finding+'fixed | checked focus\ninvalid']) {
    write(review,base.replace('findings: none','findings: listed')+row+'\n');
    assert.equal(call('validate').status,1,row);
  }
  write(review,base.replace('findings: none','findings: listed')+finding+'fixed | rechecked row 1 after Save\n');
  assert.equal(call('validate').status,0);
  assert.match(call('findings').out,/D1 .*high.*lost place/);
  write(review,base.replace('independent tester','TODO'));
  assert.equal(call('validate').status,1);
});
test('live audit follows the look, binds to capture, and approval cannot dismiss an open high finding', () => {
  const { repo, dir, file, call } = setup();
  const audit = file('UX-AUDIT');
  assert.equal(call('audit').status,1);
  assert.ok(!existsSync(audit));
  uiFixCheck(dir,'05');
  uiFixLook(dir,'05');
  assert.match(uiGate(repo,dir,'05'),/^ux-audit\|/);
  assert.equal(call('audit').status,1);
  complete(audit);
  assert.match(uiGate(repo,dir,'05'),/^ui-approve\|/);
  const clean = readFileSync(audit, 'utf8');
  write(audit, clean.replace(/^exploration:.*$/m, 'exploration: pending'));
  assert.match(uiGate(repo, dir, '05'), /^ux-audit\|.*exploration/);
  write(audit,clean.replace('findings: none','findings: listed')+'U1 | high | /rooms | edit | shot 2 | lost draft | warn | open | pending\n');
  assert.match(uiGate(repo,dir,'05'),/^ux-audit\|.*U1/);
  assert.match(call('approve','--waive','owner does not want to view').out,/U1/);
  assert.ok(!existsSync(file('UI-APPROVAL')));
  write(audit,clean);
  uiFixCheck(dir,'05','passed','cap2');
  uiFixLook(dir,'05','cap2');
  assert.match(uiGate(repo,dir,'05'),/^ux-audit\|.*stale/);
});
test('default layout carries the review policy and old spec phases remain compatible', () => {
  const { file, call, next } = setup();
  write(file('LAYOUT'),'sketch: skip old\n');
  write(file('UI-SPEC'),'old');
  assert.match(next(),/^step=ui-agree$/m);
  assert.equal(call('agree','--by','owner: yes').status,0);
  unlinkSync(file('LAYOUT'));
  assert.equal(call('layout').status,0);
  assert.match(readFileSync(file('LAYOUT'),'utf8'),/^design-review: required$/m);
});

test('review steps load concise standalone instructions via the installed dispatcher', () => {
  for (const step of ['design-validate','ux-audit']) {
    const text = gsdt('rules', ['step',step]);
    assert.equal(text.status,0,text.out);
    assert.match(text.stdout,/fresh reviewer/);
  }
  assert.match(gsdt('rules',['skill','gsdt-design','--part','validate']).stdout,/Pick the pattern\n/);
});

test('sketch content changes reopen the review even with the same winner', () => {
  const { repo, file, call } = setup();
  const dir = repo+'/.planning/sketches/001-edit/';
  write(file('LAYOUT'),readFileSync(file('LAYOUT'),'utf8').replace('skip owner agreed','.planning/sketches/001-edit'));
  write(dir+'README.md','---\nwinner: A\n---\n');
  write(dir+'a/index.html','<dialog>Edit</dialog>');
  call('validate');
  complete(file('DESIGN-REVIEW'));
  assert.equal(call('validate').status,0);
  write(dir+'a/index.html','<table></table><form>Edit</form>');
  assert.match(call('validate').out,/stale/);
});
test('a live capture with unresolved findings cannot be waived by skipping a later check', () => {
  const { dir, file, call } = setup();
  uiFixCheck(dir,'05');
  call('audit');
  complete(file('UX-AUDIT'));
  write(file('UX-AUDIT'),readFileSync(file('UX-AUDIT'),'utf8').replace('findings: none','findings: listed')+'U1 | high | /rooms | edit | shot 2 | lost draft | warn | open | pending\n');
  uiFixCheck(dir,'05','skipped');
  assert.equal(call('approve','--waive','skip pictures').status,1);
  assert.ok(!existsSync(file('UI-APPROVAL')));
});
test('each professional reference loads only the selected guidance', () => {
  for (const [section, heading] of [['forms','Forms and task surfaces'],['visual','Visual quality'],['accessibility','Accessibility and internationalization'],['scenarios','Audit with realistic conditions'],['patterns','Reusable anti-patterns'],['usability','Interaction and usability']]) {
    const r = gsdt('rules',['skill','gsdt-design','--part',section!]);
    assert.equal(r.status,0,r.out);
    assert.ok(r.stdout.includes(heading!));
    assert.equal(r.stdout.match(/^## /gm)?.length,1);
  }
});

test('running acceptance directly respects both independent reviews before preparing the brief', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  uiFixLook(dir, '05');
  const brief = () => gsdt('accept', ['run', '5', '--repo', repo, '--print-brief']);
  assert.match(brief().out, /gsdt-screens validate/);
  call('validate');
  complete(file('DESIGN-REVIEW'));
  assert.match(brief().out, /gsdt-screens audit/);
  assert.ok(!existsSync(file('ACCEPTANCE')));
});

test('skipping a later check with an open audit sends the flow back to a fresh check', () => {
  const { repo, dir, call } = setup();
  uiFixCheck(dir, '05');
  call('audit');
  uiFixCheck(dir, '05', 'skipped');
  assert.match(uiGate(repo, dir, '05'), /^ui-check\|.*audit/i);
});

test('a finding requires substantive detail and an attributed decision for an exception', () => {
  const { call, file } = setup();
  call('validate');
  const review = file('DESIGN-REVIEW');
  complete(review);
  const base = readFileSync(review, 'utf8').replace('findings: none', 'findings: listed');
  const row = 'D1 | medium | /rooms | Edit room | focus lost | keyboard navigation requires restart | restore focus | accepted | owner: Hana: defer until keyboard rollout\n';
  for (const bad of [row.replace('Hana', 'TODO'), row.replace('defer until keyboard rollout', 'TBD'), row.replace('focus lost', 'TODO')]) {
    write(review, base + bad);
    assert.equal(call('validate').status, 1, bad);
  }
  write(review, base + row);
  assert.equal(call('validate').status, 0);
});

test('the flow explains the post-spec check and previews live review in order', () => {
  const { repo, file, call, next } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  assert.match(next(), /gsdt-screens validate 5.*before.*ui-agree/);
  const all = gsdt('flow-next', ['5', '--repo', repo, '--all']).out;
  const steps = Array.from(all.matchAll(/^step=(.+)$/gm), m => m[1]);
  assert.ok(steps.includes('ui-look'), all);
  assert.equal(steps[steps.indexOf('ui-look') + 1], 'ux-audit');
  assert.ok(steps.indexOf('ui-approve') > steps.indexOf('ux-audit'));
});

test('a changed build cannot reuse an earlier live audit for findings or a gallery waiver', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  write(repo + '/rooms.ts', 'export const dialog = true;');
  uiFixCheck(dir, '05', 'passed', 'cap1', uiCodeState(repo));
  call('audit');
  complete(file('UX-AUDIT'));
  assert.equal(call('findings').status, 0);
  write(repo + '/rooms.ts', 'export const dialog = false;');
  assert.match(call('findings').out, /stale/);
  assert.equal(call('approve', '--waive', 'No gallery needed').status, 1);
  assert.ok(!existsSync(file('UI-APPROVAL')));
});

test('skipping a check after a completed audit cannot reuse the old capture', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  call('audit');
  complete(file('UX-AUDIT'));
  uiFixCheck(dir, '05', 'skipped');
  assert.match(uiGate(repo, dir, '05'), /^ui-check\|.*audit/i);
});

test('walk height is optional and validated with a bounded integer per job', async () => {
  const { uiTasksText } = await import('../../src/ui.ts');
  const parse = (h: string) => uiTasksText('## Tasks\n### T1: Short phone\nstart: /\nat: 375\nbudget: 1\n' + h + '\n- press: Tab\n');
  assert.equal(parse('height: 667').tasks[0]?.height, 667);
  assert.equal(parse('').tasks[0]?.height, undefined);
  for (const h of ['0', '1000000', '667.5', 'auto', '667\nheight: 668']) assert.match(parse('height: ' + h).problems.join(' '), /height:/);
});

test('new usability questions reopen the look and audit even when picture bytes and question numbers match', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  uiFixLook(dir, '05');
  call('audit');
  complete(file('UX-AUDIT'));
  const original = readFileSync(file('UI-CHECK'), 'utf8');
  write(file('UI-CHECK'), original.replace('C2 | possible clipped text', 'C16 | filter reset'));
  assert.match(uiGate(repo, dir, '05'), /^ui-look\|stale/);
  assert.match(call('audit').out, /stale/);
  assert.equal(call('look').status, 0);
  const refreshed = readFileSync(file('UI-LOOK'), 'utf8');
  assert.match(refreshed, /asks \(C16\): filter reset/);
  assert.match(refreshed, /was: n\/a — the box scrolls/);
  assert.match(uiGate(repo, dir, '05'), /^ui-look\|open/);
  call('look');
  assert.equal(readFileSync(file('UI-LOOK'), 'utf8'), refreshed);
  write(file('UI-CHECK'), original);
  assert.match(uiGate(repo, dir, '05'), /^ui-look\|stale/);
});

// ── the source record: names what changed in a stale review (docs/design-review.md) ──
import { inspectReview } from '../../src/design-review.ts';
import { domainHash } from '../../src/domain.ts';

const sourceLines = (t: string) => t.replace(/\r\n/g, '\n').split('\n').filter(l => l.startsWith('source:'));
const recordHash = (t: string) => domainHash(JSON.stringify(sourceLines(t).map(l => JSON.parse(l.replace(/^source: \S+ /, '')))));
const inputsOf = (t: string) => /^inputs: (.*)$/m.exec(t.replace(/\r\n/g, '\n'))?.[1];
/** The reviewer's retest, by hand: the current inputs: and record replace the stored ones. */
function retested(repo: string, dir: string, kind: 'validate' | 'audit', f: string) {
  const r = inspectReview(repo, dir, '05', kind);
  const t = readFileSync(f, 'utf8').split('\n').filter(l => !l.startsWith('source:')).join('\n')
    .replace(/^inputs: .*$/m, ['inputs: ' + r.inputs, ...r.record].join('\n'))
    .replace(/^capture: .*$/m, () => 'capture: ' + (/^capture: (.*)$/m.exec(r.template)?.[1] ?? ''));
  write(f, t);
  assert.equal(inspectReview(repo, dir, '05', kind).problem, '', 'fresh after the retest');
}
const named = (problem: string) => /\((.*?)\)/.exec(problem)?.[1] ?? '';

test('the template carries a source record that reproduces its inputs, and a passing file without one still passes', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  const t = readFileSync(file('DESIGN-REVIEW'), 'utf8');
  assert.equal(sourceLines(t).length, 3, t);
  assert.equal(recordHash(t), inputsOf(t));
  assert.deepEqual(inspectReview(repo, dir, '05', 'validate').record, sourceLines(t));
  complete(file('DESIGN-REVIEW'));
  write(file('DESIGN-REVIEW'), readFileSync(file('DESIGN-REVIEW'), 'utf8').split('\n').filter(l => !l.startsWith('source:')).join('\n'));
  assert.equal(call('validate').status, 0);
  write(file('DESIGN-REVIEW'), readFileSync(file('DESIGN-REVIEW'), 'utf8').replace(/\n/g, '\r\n'));
  assert.equal(call('validate').status, 0, 'CRLF without a record');
});

test('a stale review without a usable record says full review and names nothing', () => {
  const { repo, dir, file, call, next } = setup();
  call('validate');
  const f = file('DESIGN-REVIEW');
  complete(f);
  const good = readFileSync(f, 'utf8');
  const lines = sourceLines(good);
  write(repo + '/.planning/design/DESIGN.md', '# Style\nnew colors\n');
  const variants: Record<string, string> = {
    none: good.split('\n').filter(l => !l.startsWith('source:')).join('\n'),
    altered: good.replace(lines[1]!, lines[1]!.replace(/[0-9a-f]"\]$/, 'x"]')),
    omitted: good.replace(lines[2]! + '\n', ''),
    duplicated: good.replace(lines[2]!, lines[2]! + '\n' + lines[2]!),
    reordered: good.replace(lines[0]!, 'TMP').replace(lines[1]!, lines[0]!).replace('TMP', lines[1]!),
    relabeled: good.replace(lines[2]!, lines[2]!.replace('source: design-system', 'source: requirements')),
    malformed: good.replace(lines[0]!, 'source: layout [not json'),
  };
  for (const [name, text] of Object.entries(variants)) {
    write(f, text);
    const r = call('validate');
    assert.equal(r.status, 1, name);
    assert.match(r.out, /stale review \(no per-input record; full review\)\. Retest changes before updating inputs: [0-9a-f]{64}/, name);
    assert.doesNotMatch(r.out, /changed:|added:|removed:/, name);
    assert.match(next(), /^step=design-validate$/m, name);
  }
});

test('a stale review names each changed, added and removed input by a fixed label', () => {
  const { repo, dir, file, call } = setup();
  const sk = '.planning/sketches/001 edit room';
  const sd = repo + '/' + sk + '/';
  write(file('LAYOUT'), readFileSync(file('LAYOUT'), 'utf8').replace('skip owner agreed', sk));
  write(sd + 'README.md', '---\nwinner: A\n---\n');
  write(sd + 'a/index.html', '<dialog>Edit</dialog>');
  write(sd + 'a/old.css', 'a{}');
  write(repo + '/.gitignore', 'scratch.html\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'sketch');
  const f = file('DESIGN-REVIEW');
  call('validate');
  complete(f);
  assert.ok(readFileSync(f, 'utf8').includes('001 edit room/a/index.html'), 'a path with spaces');
  assert.equal(call('validate').status, 0);
  const look = (expect: string, what: string) => {
    const p = inspectReview(repo, dir, '05', 'validate').problem;
    assert.match(p, /^stale review \(/, what);
    assert.match(p, /Retest changes before updating inputs: [0-9a-f]{64}/, what);
    assert.equal(named(p), expect, what);
    assert.ok(!p.includes('|'), what);
    retested(repo, dir, 'validate', f);
  };
  const ok = (what: string) => assert.equal(inspectReview(repo, dir, '05', 'validate').problem, '', what);
  write(sd + 'a/index.html', '<table></table>'); // tracked, edited, not committed
  look('changed: sketch; full review', 'edited sketch file');
  write(sd + 'a/new.js', 'x()'); // untracked
  look('added: sketch; full review', 'untracked sketch file');
  write(sd + 'scratch.html', 'ignored'); // ignored: not in the snapshot
  ok('an ignored sketch file');
  write(sd + 'a/shot.png', 'png'); // a file type the snapshot leaves out
  ok('a picture');
  unlinkSync(sd + 'a/new.js');
  look('removed: sketch; full review', 'deleted untracked sketch file');
  unlinkSync(sd + 'a/old.css'); // still in the index: its hash becomes empty
  look('changed: sketch; full review', 'deleted tracked sketch file');
  write(sd + 'README.md', '---\nwinner: A\n---\nredrawn\n'); // same winner label
  look('changed: sketch; full review', 'same winner');
  write(file('LAYOUT'), readFileSync(file('LAYOUT'), 'utf8') + 'pages: /rooms, /sites\n');
  look('changed: layout; full review', 'layout');
  write(file('SPEC'), 'Edit rooms and sites');
  look('changed: requirements; full review', 'requirements');
  unlinkSync(file('SPEC'));
  look('changed: requirements; full review', 'requirements removed (an empty value)');
  assert.ok(sourceLines(readFileSync(f, 'utf8')).some(l => /SPEC\.md",""\]$/.test(l)), 'an empty hash is kept');
  write(file('SPEC'), 'Edit rooms');
  look('changed: requirements; full review', 'requirements back');
  write(repo + '/.planning/design/DESIGN.md', '# Style\nnew\n');
  write(file('LAYOUT'), readFileSync(file('LAYOUT'), 'utf8') + 'url: http://localhost:3000\n');
  look('changed: layout, design system; full review', 'two at once');
  write(f, readFileSync(f, 'utf8').replace(/\n/g, '\r\n'));
  ok('CRLF');
  write(file('SPEC'), 'Edit rooms twice');
  look('changed: requirements; full review', 'CRLF stale');
});

test('the audit names capture, code and probes; the command prints the record to copy', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  uiFixLook(dir, '05');
  call('audit');
  const f = file('UX-AUDIT');
  complete(f);
  assert.equal(recordHash(readFileSync(f, 'utf8')), inputsOf(readFileSync(f, 'utf8')));
  assert.match(readFileSync(f, 'utf8'), /^source: capture "cap1"$/m);
  assert.equal(call('audit').status, 0);
  const check = file('UI-CHECK');
  const probe = '- Q2 | /rooms | 375 | C12 | the filter resets\n';
  write(check, readFileSync(check, 'utf8').replace('\n## Shots', probe + '\n## Shots'));
  uiFixLook(dir, '05');
  const p = inspectReview(repo, dir, '05', 'audit').problem;
  assert.equal(named(p), 'added: probes; full review');
  const out = call('audit');
  assert.equal(out.status, 1);
  const cur = inspectReview(repo, dir, '05', 'audit');
  for (const l of cur.record) assert.ok(out.stdout.split('\n').includes(l), 'record line printed: ' + l);
  assert.ok(!out.out.includes('the filter resets'), 'no content printed');
  retested(repo, dir, 'audit', f);
  write(check, readFileSync(check, 'utf8').replace(probe, ''));
  uiFixLook(dir, '05');
  assert.equal(named(inspectReview(repo, dir, '05', 'audit').problem), 'removed: probes; full review');
  retested(repo, dir, 'audit', f);
  uiFixCheck(dir, '05', 'passed', 'cap2', uiCodeState(repo));
  uiFixLook(dir, '05', 'cap2');
  assert.equal(named(inspectReview(repo, dir, '05', 'audit').problem), 'changed: capture, code; full review');
  const gate = uiGate(repo, dir, '05');
  assert.match(gate, /^ux-audit\|open\|stale review \(changed: capture, code; full review\)\. Retest changes/);
  assert.equal(gate.split('|').length, 3, 'the gate answer still splits on |');
  call('validate');
  complete(file('DESIGN-REVIEW'));
  const flow = gsdt('flow-next', ['5', '--repo', repo, '--all']).out;
  assert.match(flow, /^step=ux-audit\nrun=gsdt-screens audit 5\nthen=commit \S+\nnote=stale review \(changed: capture, code; full review\)\. Retest changes/m);
});

test('a stale spec keeps its own message, alone and with stale inputs', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  const f = file('DESIGN-REVIEW');
  complete(f);
  write(file('UI-SPEC'), 'Use a dialog');
  const specWords = /^Check the UI specification against the reviewed design before updating spec: [0-9a-f]{64}$/;
  assert.match(inspectReview(repo, dir, '05', 'validate').problem, specWords);
  write(file('SPEC'), 'Edit rooms and sites');
  const both = inspectReview(repo, dir, '05', 'validate').problem;
  assert.match(both, /^stale review \(changed: requirements; full review\)\. Retest changes before updating inputs: [0-9a-f]{64}\. Check the UI specification against the reviewed design before updating spec: [0-9a-f]{64}$/);
  assert.equal(call('validate').status, 1);
  const g = gsdt('worktree-guard', ['--command', 'gsd-plan-phase', '--args', '5', '--repo', repo]);
  assert.equal(g.status, 2);
  assert.match(g.out, /stale review/);
});
