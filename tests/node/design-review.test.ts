import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { gsdt, git, tmp, write } from './g1-helpers.ts';
import { uiFixCheck, uiFixLook } from './ui-fixture.ts';
import { uiCheckState, uiCodeState, uiGate, uiInputsState } from '../../src/ui.ts';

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
  const finding = 'D1 | high | /rooms | Edit row 1 | editor at end | asked: R1; lost place | use dialog | ';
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
test('design review: each finding says whether this phase caused it; what it did not cause goes to a list, not into the design', () => {
  const { file, call } = setup();
  const review = file('DESIGN-REVIEW');
  call('validate');
  complete(review);
  const base = readFileSync(review,'utf8');
  assert.match(base, /^marks: asked, side effect, next door$/m);
  const later = 'later | outside: the form lost its text before; to-do: .planning/todos/pending/form.md';
  const row = (severity: string, impact: string, end: string): string => `D1 | ${severity} | /rooms | leave the form | empty again | ${impact} | keep it | ${end}`;
  const put = (text: string, r: string) => {
    write(review,text.replace('findings: none','findings: listed')+r+'\n');
    return call('validate');
  };
  for (const r of [
    row('medium','asked: R3, the name must stay; typed again','fixed | tried again, it stays'),
    row('medium','side effect: the new link stands on the form; typed again','fixed | link taken off, tried again'),
    row('medium','next door: every link did this before; typed again',later),
    row('low','next door: a wish; nicer',later),
    row('low','asked: R3; hard to see','open | on the list'),
    row('medium','next door: every link did this before; typed again','accepted | owner: Mona: put it in, we need it'),
  ]) assert.equal(put(base,r).status,0,r);
  for (const [r, why] of [
    [row('medium','typed again','fixed | tried again'), /D1 needs a mark in its impact cell/],
    [row('low','typed again','open | on the list'), /D1 needs a mark/],
    [row('medium','asked: ; typed again','fixed | tried again'), /D1 needs a mark/],
    [row('medium','asked:','fixed | tried again'), /D1 needs a mark/],
    [row('medium','asked: R3','fixed | tried again'), /D1 needs a mark/],
    [row('medium','asked: R3; TODO','fixed | tried again'), /D1 needs a mark/],
    [row('medium','next door: it was so before; typed again','fixed | tried again'), /D1 is next door.*later.*owner/],
    [row('low','next door: it was so before; typed again','open | for the build'), /D1 is next door/],
    [row('medium','next door: it was so before; typed again','later | not now'), /D1 needs outside:/],
    [row('medium','asked: R3; typed again',later), /D1 is asked.*never later/],
    [row('medium','side effect: the new link; typed again',later), /D1 is a side effect.*never later/],
    [row('critical','next door: it was so before; anybody can read it',later), /D1 is critical/],
    [row('medium','asked: R3; typed again','open | two rounds, still lost'), /D1 is open/],
  ] as const) {
    const got = put(base,r);
    assert.equal(got.status,1,r);
    assert.match(got.out,why,r);
  }
  // the line itself: once and as it was printed, or not there at all
  const line = 'marks: asked, side effect, next door';
  for (const bad of ['marks:', 'marks: TODO', `${line}\n${line}`, ` ${line}`, `- ${line}`, `Marks: asked, side effect, next door`]) {
    const got = put(base.replace(line,bad),row('medium','typed again','fixed | tried again'));
    assert.equal(got.status,1,bad);
    assert.match(got.out,/one line `marks: /,bad);
  }
  // a review from before the marks: as it was, and no way to put a finding off
  const old = base.replace(/^marks: .*\n/m,'');
  assert.equal(put(old,row('medium','typed again','fixed | tried again')).status,0);
  assert.equal(put(old,row('medium','typed again',later)).status,1);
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
  const row = 'D1 | medium | /rooms | Edit room | focus lost | asked: R1; keyboard navigation requires restart | restore focus | accepted | owner: Hana: defer until keyboard rollout\n';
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

test('a moves: line in the layout says nothing about the design: no review is made again', () => {
  const { file, call } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  assert.equal(call('validate').status, 0);
  const layout = readFileSync(file('LAYOUT'), 'utf8');
  write(file('LAYOUT'), layout + 'moves: /rooms | .when | time after "Saved"\n');
  assert.equal(call('validate').status, 0);
  write(file('LAYOUT'), layout + 'pages: /other\n');
  assert.equal(call('validate').status, 1);
});

test('a moves: line does not make the audit old by itself', () => {
  const { repo, dir, file, call } = setup();
  const check = (): void => { uiFixCheck(dir, '05', 'passed', 'cap1', uiInputsState(repo, dir, '05')); uiFixLook(dir, '05'); };
  check(); call('audit'); complete(file('UX-AUDIT'));
  assert.equal(inspectReview(repo, dir, '05', 'audit').problem, '');
  const layout = readFileSync(file('LAYOUT'), 'utf8');
  write(file('LAYOUT'), layout + 'moves: /rooms | .when | time after "Saved"\n'); check();
  assert.equal(inspectReview(repo, dir, '05', 'audit').problem, '');
  write(file('LAYOUT'), layout + 'main_button: none\n'); check();
  assert.match(inspectReview(repo, dir, '05', 'audit').problem, /changed: layout, code/);
});

test('after secure one full audit is enough for a retest; a changed job in the layout still asks for a full one', () => {
  const { repo, dir, file, call } = setup();
  const check = (cap: string): void => { uiFixCheck(dir, '05', 'passed', cap, uiInputsState(repo, dir, '05')); uiFixLook(dir, '05', cap); };
  const problem = (): string => inspectReview(repo, dir, '05', 'audit').problem;
  check('cap1'); call('audit'); complete(file('UX-AUDIT'));
  check('cap2');
  write(file('SECURITY'), '---\nthreats_open: 0\n---\n');
  assert.match(problem(), /full review/, 'no full audit is named');
  rmSync(file('SECURITY'));
  write(file('UX-AUDIT'), readFileSync(file('UX-AUDIT'), 'utf8').replace(/^capture: .*$/m, (l) => `${l}\nfull: cap1`));
  assert.match(problem(), /full review/, 'before secure: as ever');
  write(file('SECURITY'), '---\nthreats_open: 0\n---\n');
  assert.match(problem(), /changed: capture; retest/);
  write(file('LAYOUT'), readFileSync(file('LAYOUT'), 'utf8') + 'main_button: none\n'); check('cap3');
  assert.match(problem(), /full review/, 'the layout holds the steps of each job');
});

test('before secure: one full audit is enough for a retest when only code changed and the pictures are the same', () => {
  const { repo, dir, file, call } = setup();
  const check = (cap: string): void => { uiFixCheck(dir, '05', 'passed', cap, uiInputsState(repo, dir, '05')); uiFixLook(dir, '05', cap); };
  const problem = (): string => inspectReview(repo, dir, '05', 'audit').problem;
  check('cap1'); call('audit'); complete(file('UX-AUDIT'));
  write(repo + '/app.js', '2\n'); check('cap1');
  assert.match(problem(), /changed: code; full review/, 'no full audit is named');
  write(file('UX-AUDIT'), readFileSync(file('UX-AUDIT'), 'utf8').replace(/^capture: .*$/m, (l) => `${l}\nfull: cap1`));
  assert.match(problem(), /changed: code; retest/);
  check('cap2');
  assert.match(problem(), /changed: capture, code; full review/, 'a changed picture asks as before');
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

test('a capture line that does not match the check, with the inputs unchanged: full review, no input named', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  uiFixLook(dir, '05');
  call('audit');
  const f = file('UX-AUDIT');
  complete(f);
  assert.equal(inspectReview(repo, dir, '05', 'audit').problem, '');
  const good = readFileSync(f, 'utf8');
  const noSource = (t: string) => t.split('\n').filter(l => !l.startsWith('source:')).join('\n');
  const cases: Record<string, string> = {
    'no source lines, the capture line removed': noSource(good).replace(/^capture: cap1\n/m, ''),
    'the capture line twice': good.replace(/^capture: cap1$/m, 'capture: cap1\ncapture: cap1'),
    'a corrupt record and a wrong capture': good.replace(/^source: layout .*$/m, 'source: layout [not json').replace(/^capture: cap1$/m, 'capture: cap9'),
  };
  for (const [name, text] of Object.entries(cases)) {
    write(f, text);
    const p = inspectReview(repo, dir, '05', 'audit').problem;
    assert.match(p, /^stale review \(the capture line does not match the check; full review\)\. Retest changes before updating inputs: [0-9a-f]{64} and capture: cap1$/, name);
    assert.doesNotMatch(p, /changed:|added:|removed:/, name);
    assert.ok(!p.includes('|'), name);
  }
});

test('a passed check with no capture: run the screen check again first, no input named, nothing empty to copy', () => {
  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  write(file('UI-CHECK'), readFileSync(file('UI-CHECK'), 'utf8').replace(/^capture: cap1$/m, 'capture: '));
  assert.equal(uiCheckState(repo, dir, '05'), 'passed');
  uiFixLook(dir, '05');
  call('audit');
  const f = file('UX-AUDIT');
  complete(f);
  assert.match(readFileSync(f, 'utf8'), /^capture: ?$/m, 'the audit capture is empty too');
  const r = inspectReview(repo, dir, '05', 'audit');
  assert.equal(r.problem, 'stale review (the screen check recorded no capture; full review). Run gsdt-screens check 5 again before updating the audit');
  assert.doesNotMatch(r.problem, /changed:|added:|removed:|and capture:/);
  assert.ok(!r.problem.includes('|'));
  // the gate: with no check capture no look can be current (uiLookState), so it holds at that exact step, even
  // with a look written for the empty capture; the audit text above never opens a way past it
  write(file('UI-LOOK'), readFileSync(file('UI-LOOK'), 'utf8').replace(/^capture: cap1$/m, 'capture: '));
  assert.equal(uiGate(repo, dir, '05'), 'ui-look|stale|05-UI-LOOK.md describes older pictures', 'the gate stays open');
  // the commands: exit 1, the words to run the check, and no copy block (nothing to copy from an empty capture)
  for (const sub of ['audit', 'findings']) {
    const c = call(sub);
    assert.equal(c.status, 1, `${sub}: ${c.out}`);
    assert.match(c.out, /Run gsdt-screens check 5 again/, sub);
    assert.doesNotMatch(c.out, /^inputs: |^source: |replace inputs:/m, sub);
  }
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

// ── the look and the live audit on the same build (docs/plan-phase-speed.md §4) ──
import { uiFinishGate } from '../../src/ui.ts';
import { uiFixApproval } from './ui-fixture.ts';

const LOOK_BODY = ': run gsdt-rules skill gsdt-ux --part review and follow what it prints (run it again after a compact or a /clear): open every picture in 05-SHOTS/ and answer each line of 05-UI-LOOK.md (ok / fixed / bad / n/a — what you saw), then commit it. A walked job has ease lines (E1…): judge them from its pictures in order; E1 comes from a fresh helper that saw only the user, the job and the pictures (the file says what it gets; how to start one: gsdt-rules helper), never from you: if no helper can run, tell the user and stop. A bad line means: gsdt-ui repair 5 first (it counts the round, or says to stop), then fix the page and check again';
const LOOK_PREVIEW = 'after the check' + LOOK_BODY;
const LOOK_MISSING = 'nobody wrote down what the pictures show (no 05-UI-LOOK.md)' + LOOK_BODY;
const LOAD_AUDIT = '; for the audit, run gsdt-rules skill gsdt-design --part audit and follow what it prints (run it again after a compact or a /clear)';
/** the note with a required audit not yet current: the bad-line rule replaced, then the audit sentence */
const sameBuild = (note: string, audit: string): string => note.replace(/A bad line means: gsdt-ui repair 5 first .*$/, 'A bad line means: record it, finish both reports, run gsdt-ui repair 5 (it counts the round, or says to stop), then fix the page and check again')
  + `. This phase also needs a live audit: after a passed check, collect this look and ${audit} before changing the build${LOAD_AUDIT}`;
const NEW_AUDIT = "a fresh reviewer's full independent live audit of this same build (gsdt-screens audit 5)";
const OLD_AUDIT = 'bring the live audit up to date on this same build (gsdt-screens audit 5; its part says when it must be a full one)';
/** the note of one step in the --all preview (undefined = the step is not listed) */
function stepNote(repo: string, step: string): string | undefined {
  const all = gsdt('flow-next', ['5', '--repo', repo, '--all']).out;
  const block = all.split(/^(?=step=)/m).find(b => b.startsWith('step=' + step + '\n'));
  return block === undefined ? undefined : /^note=(.*)$/m.exec(block)?.[1] ?? '';
}
const noReview = (file: (n: string) => string) => write(file('LAYOUT'), readFileSync(file('LAYOUT'), 'utf8').replace('design-review: required\n', ''));

test('the look note asks for the live audit of the same build only with a required review, an open look and no current audit', () => {
  const plain = setup();
  noReview(plain.file);
  assert.equal(stepNote(plain.repo, 'ui-look'), LOOK_PREVIEW, 'no review required, check open: byte for byte');
  uiFixCheck(plain.dir, '05');
  assert.equal(stepNote(plain.repo, 'ui-look'), LOOK_MISSING, 'no review required, look open: byte for byte');

  const { repo, dir, file, call } = setup();
  uiFixCheck(dir, '05');
  assert.equal(stepNote(repo, 'ui-look'), sameBuild(LOOK_MISSING, NEW_AUDIT), 'required, look open, no audit');
  assert.ok(!stepNote(repo, 'ui-look')!.includes('A bad line means: gsdt-ui repair'), 'no contradiction');
  call('audit');
  assert.equal(stepNote(repo, 'ui-look'), sameBuild(LOOK_MISSING, OLD_AUDIT), 'required, look open, an incomplete audit');
  complete(file('UX-AUDIT'));
  assert.equal(inspectReview(repo, dir, '05', 'audit').problem, '');
  assert.equal(stepNote(repo, 'ui-look'), LOOK_MISSING, 'required, look open, the audit current: no sentence');
  uiFixCheck(dir, '05', 'passed', 'cap2');
  assert.match(inspectReview(repo, dir, '05', 'audit').problem, /^stale review/);
  assert.equal(stepNote(repo, 'ui-look'), sameBuild(LOOK_MISSING, OLD_AUDIT), 'required, look open, a stale audit');
  uiFixCheck(dir, '05');
  unlinkSync(file('UX-AUDIT'));
  uiFixLook(dir, '05');
  assert.equal(stepNote(repo, 'ui-look'), undefined, 'the look complete: no look step');
  assert.match(stepNote(repo, 'ux-audit') ?? '', /missing 05-UX-AUDIT\.md/);
});

test('a real bad look line with a required audit: one order — record, finish the look and the audit on this build, then fix', () => {
  const OLD_BAD = '05-UI-LOOK.md has a line marked bad — fix the page, then check again';
  const plain = setup();
  noReview(plain.file);
  uiFixCheck(plain.dir, '05');
  uiFixLook(plain.dir, '05', '', 'bad');
  assert.match(uiGate(plain.repo, plain.dir, '05'), /^ui-look\|bad\|/);
  assert.equal(stepNote(plain.repo, 'ui-look'), OLD_BAD + LOOK_BODY, 'no review required: byte for byte');

  const { repo, dir } = setup();
  uiFixCheck(dir, '05');
  uiFixLook(dir, '05', '', 'bad');
  const gate = uiGate(repo, dir, '05');
  assert.equal(gate, `ui-look|bad|${OLD_BAD}`, "uiGate's answer is unchanged");
  const note = stepNote(repo, 'ui-look') ?? '';
  const audit = note.indexOf('This phase also needs a live audit');
  assert.ok(audit > 0, note);
  assert.ok(!note.slice(0, audit).includes('fix the page, then check again'), note);
  assert.equal(note, sameBuild('05-UI-LOOK.md has a line marked bad — record the bad lines, finish the look and the live audit on this build, then fix the page and check again' + LOOK_BODY, NEW_AUDIT));
});

test('under --all with the check still open, the previewed look note says after a passed check, never now', () => {
  const { repo } = setup();
  const note = stepNote(repo, 'ui-look') ?? '';
  assert.equal(note, sameBuild(LOOK_PREVIEW, NEW_AUDIT));
  assert.ok(note.includes('after a passed check'));
  for (const a of [NEW_AUDIT, OLD_AUDIT]) assert.doesNotMatch(sameBuild('', a), /\bnow\b/i);
});

test('an audit recorded while the look is open counts once the look completes, with every input current', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  uiFixCheck(dir, '05');
  assert.equal(call('audit').status, 1);
  complete(file('UX-AUDIT'));
  assert.match(uiGate(repo, dir, '05'), /^ui-look\|missing/);
  uiFixLook(dir, '05');
  assert.equal(inspectReview(repo, dir, '05', 'audit').problem, '');
  assert.match(uiGate(repo, dir, '05'), /^ui-approve\|/);
  assert.equal(stepNote(repo, 'ux-audit'), undefined, 'the flow moves past ux-audit');
  assert.equal(stepNote(repo, 'ui-look'), undefined);
});

test('the owner test and the strict finish need both the look and the audit; the ordinary finish only warns', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  const brief = () => gsdt('accept', ['run', '5', '--repo', repo, '--print-brief']);
  const finish = () => uiFinishGate(repo, 'phase-5-shop', repo);
  const warn = () => {
    write(repo + '/.gsd.conf', 'ui_gates = warn\n');
    const r = finish();
    write(repo + '/.gsd.conf', 'ui_gates = strict\n');
    return r;
  };
  uiFixCheck(dir, '05');
  uiFixApproval(dir, '05');
  // only the look complete
  uiFixLook(dir, '05');
  assert.notEqual(brief().status, 0);
  assert.match(brief().out, /gsdt-screens audit 5 — missing 05-UX-AUDIT\.md/);
  assert.equal(finish().ok, false);
  assert.match(finish().stderr, /ui_gates = strict.*missing 05-UX-AUDIT\.md/);
  assert.equal(warn().ok, true);
  assert.match(warn().stderr, /^⚠ .*missing 05-UX-AUDIT\.md — next: gsdt-screens audit 5/);
  // only the audit complete
  unlinkSync(file('UI-LOOK'));
  call('audit');
  complete(file('UX-AUDIT'));
  assert.notEqual(brief().status, 0);
  assert.match(brief().out, /gsdt-ui look 5.* — nobody wrote down/);
  assert.equal(finish().ok, false);
  assert.match(finish().stderr, /ui_gates = strict.*no 05-UI-LOOK\.md/);
  assert.equal(warn().ok, true);
  assert.match(warn().stderr, /^⚠ .*no 05-UI-LOOK\.md.* — next: gsdt-ui look 5/);
  // both complete, all else in place
  uiFixLook(dir, '05');
  assert.equal(uiGate(repo, dir, '05'), '');
  assert.deepEqual(finish(), { ok: true, stderr: '' });
  const b = brief();
  assert.equal(b.status, 0, b.out);
  assert.match(b.stdout, /You are the business owner of phase 5/);
  assert.doesNotMatch(b.out, /✖ gsdt-accept: (gsdt-ui|gsdt-screens) /, b.out);
});

test('a new capture after both reports makes both stale; an unresolved medium finding holds the gate', () => {
  const { repo, dir, file, call } = setup();
  call('validate');
  complete(file('DESIGN-REVIEW'));
  uiFixCheck(dir, '05');
  call('audit');
  complete(file('UX-AUDIT'));
  uiFixLook(dir, '05');
  uiFixApproval(dir, '05');
  assert.equal(uiGate(repo, dir, '05'), '');
  uiFixCheck(dir, '05', 'passed', 'cap2');
  assert.match(uiGate(repo, dir, '05'), /^ui-look\|stale/);
  assert.match(inspectReview(repo, dir, '05', 'audit').problem, /^stale review \(changed: capture; full review\)/);
  uiFixLook(dir, '05', 'cap2');
  assert.match(uiGate(repo, dir, '05'), /^ux-audit\|open\|stale review/);
  assert.equal(uiFinishGate(repo, 'phase-5-shop', repo).ok, false);
  retested(repo, dir, 'audit', file('UX-AUDIT'));
  const clean = readFileSync(file('UX-AUDIT'), 'utf8');
  write(file('UX-AUDIT'), clean.replace('findings: none', 'findings: listed') + 'U1 | medium | /rooms | edit twice | shot 3 | repeated friction | keep the row | open | pending\n');
  assert.match(uiGate(repo, dir, '05'), /^ux-audit\|open\|U1 is open \(medium\)/);
  assert.equal(uiFinishGate(repo, 'phase-5-shop', repo).ok, false);
  assert.match(gsdt('accept', ['run', '5', '--repo', repo, '--print-brief']).out, /gsdt-screens audit 5 — U1 is open/);
  assert.match(call('findings').out, /U1 .*medium.*repeated friction/);
});
