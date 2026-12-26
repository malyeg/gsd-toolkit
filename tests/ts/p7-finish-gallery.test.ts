import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { uiFixAccept } from '../node/ui-fixture.ts';
import { uiCodeState } from '../../src/ui.ts';
import { captureDigest } from '../../src/capture.ts';
import { envFor } from './p6-helpers.ts';
import { commitAll, fin, git, makeSide, phase, runStep, tools, write, type Side } from './p7-helpers.ts';

const phasePath = '.planning/phases/01-catalog';
const galleryFiles = {
  'index.html': Buffer.from('<img src="home-375.png"><img src="accept/a1-1.png">\n'),
  'home-375.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQVDIGAACuAGcVHqFfAAAAAElFTkSuQmCC', 'base64'),
  'accept/a1-1.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPomLkKAAN4AcwrREGbAAAAAElFTkSuQmCC', 'base64'),
};

function runUI(side: Side, cwd: string, ...args: string[]) {
  return spawnSync(path.join(side.pkg, 'bin/gsdt-ui'), args, {
    cwd,
    env: envFor(side),
    encoding: 'utf8',
  });
}

function ui(side: Side, cwd: string, ...args: string[]): string {
  const result = runUI(side, cwd, ...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function project(t: TestContext) {
  const side = makeSide('new', { conf: 'install = none\ntest = none\nui_gates = strict\n' });
  t.after(() => rmSync(side.root, { recursive: true, force: true }));
  tools(side);
  const worktree = phase(side, '1', 'catalog', {
    'app.css': 'body { color: black; }\n',
    '.planning/design/DESIGN.md': '- R1: Readable headings\n',
    [`${phasePath}/01-UI-SPEC.md`]: '# Catalog\n',
    [`${phasePath}/01-UI-REVIEW.md`]: '---\ncapture: cap1\n---\n\n# Visual review\n',
    [`${phasePath}/01-UI-CHECK.md`]: '---\nstatus: passed\ncapture: cap1\n---\n\n## Shots\n\n- / | 375 | home-375.png\n',
    [`${phasePath}/01-UI-LOOK.md`]: '---\ncapture: cap1\n---\n\n## / at 375px\n\n- R1: ok — The catalog heading is readable on a phone.\n',
  });
  const gallery = path.join(worktree, phasePath, '01-SHOTS');
  write(path.join(gallery, '.gitignore'), '*\n');
  for (const [name, content] of Object.entries(galleryFiles)) {
    const file = path.join(gallery, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return { side, worktree, gallery };
}

function legacyApproval(worktree: string): void {
  rmSync(path.join(worktree, phasePath, '01-UI-REVIEW.md'));
  write(path.join(worktree, phasePath, '01-UI-APPROVAL.md'), '---\nstatus: approved\ncapture: cap1\nby: Owner\napproved: 2026-12-13\n---\n');
  commitAll(worktree, 'approve the UI using the legacy record');
}

function assertGallery(sheet: string): void {
  for (const [name, content] of Object.entries(galleryFiles)) {
    assert.deepEqual(readFileSync(path.join(path.dirname(sheet), name)), content, name);
  }
}

test('the sheet shown for approval is readable after finish removes the worktree', (t) => {
  const { side, worktree } = project(t);
  const sheet = ui(side, worktree, 'sheet', '1');
  assertGallery(sheet);
  const approvalOutput = ui(side, worktree, 'approve', '1');
  const approval = readFileSync(path.join(worktree, phasePath, '01-UI-APPROVAL.md'), 'utf8');
  commitAll(worktree, 'approve the UI');
  const result = runStep(side, fin(['1']));
  assert.equal(result.rc, 0, result.err);
  assert.equal(existsSync(worktree), false);
  assert.match(git(side.origin, 'show', 'main:app.css'), /color: black/);
  assertGallery(sheet);
  assert.ok(approvalOutput.includes(sheet), approvalOutput);
  const archiveRef = /^gallery: (.+)$/m.exec(approval)?.[1];
  assert.ok(archiveRef);
  assert.equal(path.isAbsolute(archiveRef), false);
  assert.equal(path.join(side.R, '.git', archiveRef), path.normalize(sheet));
  assert.equal(ui(side, side.R, 'sheet', '1'), sheet);
  assert.doesNotMatch(git(side.origin, 'ls-tree', '-r', '--name-only', 'main'), /01-SHOTS\/|\.png$/m);
});

test('strict finish and PR refuse a material plan deviation despite approval of the screenshots', (t) => {
  const { side, worktree } = project(t);
  ui(side, worktree, 'agree', '1', '--by', 'Owner: use two columns');
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  const pd = path.join(worktree, phasePath);
  const agreement = readFileSync(path.join(pd, '01-UI-AGREED.md'), 'utf8');
  const revision = agreement.match(/^spec: ([0-9a-f]{64})$/m)?.[1];
  assert.ok(revision);
  const plan = path.join(pd, '01-01-PLAN.md');
  write(plan, `---\nui_deviation_from: ${revision}\n---\n\nUse one column at 320px.\n`);
  commitAll(worktree, 'record an unresolved UI deviation');
  for (const args of [['1'], ['1', '--pr']]) {
    const result = runStep(side, fin(args));
    assert.equal(result.rc, 1, result.out + result.err);
    assert.match(result.err, /open UI agreement step.*01-01-PLAN\.md proposes a material change/);
  }
  write(path.join(pd, '01-UI-SPEC.md'), 'Use one column at 320px.\n');
  write(plan, `---\nui_deviation_from: ${revision}\nui_deviation_resolved: true\n---\n\nUse one column at 320px.\n`);
  commitAll(worktree, 'align the plan and spec');
  for (const args of [['1'], ['1', '--pr']]) {
    const result = runStep(side, fin(args));
    assert.equal(result.rc, 1, result.out + result.err);
    assert.match(result.err, /open UI agreement step.*01-UI-SPEC\.md changed after the user agreed it/);
  }
  // the yes without the mark in the plan, and work on the plan after it: the finish has nothing against the agreement
  write(plan, `---\nui_deviation_from: ${revision}\n---\n\nUse one column at 320px.\n`);
  ui(side, worktree, 'agree', '1', '--by', 'Owner: one column');
  write(plan, `---\nui_deviation_from: ${revision}\n---\n\nUse one column at 320px.\n- [x] Task 1\n`);
  write(path.join(pd, '01-02-PLAN.md'), '---\ngap_closure: true\n---\n\nA gap plan.\n');
  commitAll(worktree, 'work on the plan after the yes');
  const last = runStep(side, fin(['1']));
  assert.doesNotMatch(last.err, /UI agreement/, last.err);
});

test('a legacy approval survives an interrupted archive and retries through cleanup', (t) => {
  const { side, worktree, gallery } = project(t);
  legacyApproval(worktree);
  const previousMain = git(side.origin, 'rev-parse', 'main');
  const archiveRoot = path.join(side.R, '.git', 'gsdt-galleries');
  write(archiveRoot, 'obstructed archive directory');

  const interrupted = runStep(side, fin(['1']));
  assert.notEqual(interrupted.rc, 0, interrupted.out + interrupted.err);
  assert.match(interrupted.err, /gallery|archive/i);
  assertGallery(path.join(gallery, 'index.html'));
  assert.equal(git(side.origin, 'rev-parse', 'main'), previousMain);
  rmSync(archiveRoot);

  const retry = runStep(side, fin(['1']));
  assert.equal(retry.rc, 0, retry.err);
  assert.equal(existsSync(worktree), false);
  assert.equal(git(side.origin, 'rev-parse', 'main'), git(side.R, 'rev-parse', 'main'));
  const archivedSheet = ui(side, side.R, 'sheet', '1');
  assertGallery(archivedSheet);
  assert.ok(retry.out.includes(archivedSheet), retry.out);
});

test('finish reuses the legacy archive when cleanup stopped after removing the worktree', {
  skip: process.platform === 'win32' && 'a PATH stub named git is not run on Windows',
}, (t) => {
  const { side, worktree } = project(t);
  legacyApproval(worktree);
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const stub = write(path.join(side.stub, 'git'), `#!/bin/sh
case " $* " in
  *" branch -d phase-1-catalog "*)
    echo "interrupted branch cleanup" >&2
    exit 1 ;;
esac
exec "${realGit}" "$@"
`, 0o755);

  const interrupted = runStep(side, fin(['1']));
  assert.notEqual(interrupted.rc, 0, interrupted.out + interrupted.err);
  assert.match(interrupted.err, /interrupted branch cleanup/);
  assert.equal(existsSync(worktree), false);
  assert.equal(git(side.origin, 'rev-parse', 'main'), git(side.R, 'rev-parse', 'main'));
  assert.match(git(side.R, 'branch', '--list', 'phase-1-catalog'), /phase-1-catalog/);
  const archivedSheet = ui(side, side.R, 'sheet', '1');
  assertGallery(archivedSheet);
  rmSync(stub);

  const retry = runStep(side, fin(['1']));
  assert.equal(retry.rc, 0, retry.err);
  assert.equal(git(side.R, 'branch', '--list', 'phase-1-catalog'), '');
  assertGallery(archivedSheet);
  assert.equal(ui(side, side.R, 'sheet', '1'), archivedSheet);
});

test('approval refuses changed image bytes from the native capture', (t) => {
  const { side, worktree, gallery } = project(t);
  const phaseDir = path.join(worktree, phasePath);
  const check = path.join(phaseDir, '01-UI-CHECK.md');
  const look = path.join(phaseDir, '01-UI-LOOK.md');
  const capture = captureDigest(gallery, ['home-375.png']).slice(0, 12);
  write(check, readFileSync(check, 'utf8').replace('capture: cap1', `capture: ${capture}\nrunner: playwright`));
  write(look, readFileSync(look, 'utf8').replace('capture: cap1', `capture: ${capture}`));
  write(path.join(phaseDir, '01-UI-REVIEW.md'), `---\ncapture: ${capture}\n---\n`);
  const reviewedSheet = ui(side, worktree, 'sheet', '1');
  assertGallery(reviewedSheet);

  writeFileSync(path.join(gallery, 'home-375.png'), galleryFiles['accept/a1-1.png']);
  const rejected = runUI(side, worktree, 'approve', '1');
  assert.notEqual(rejected.status, 0, rejected.stdout);
  assert.match(rejected.stderr, /pictures do not match capture/);
  assert.equal(existsSync(path.join(phaseDir, '01-UI-APPROVAL.md')), false);
  assertGallery(reviewedSheet);
});

test('an updated acceptance walk must be shown again before approval', (t) => {
  const { side, worktree, gallery } = project(t);
  const originalSheet = ui(side, worktree, 'sheet', '1');
  const changedWalk = galleryFiles['home-375.png'];
  writeFileSync(path.join(gallery, 'accept/a1-1.png'), changedWalk);

  const rejected = runUI(side, worktree, 'approve', '1');
  assert.notEqual(rejected.status, 0, rejected.stdout);
  assert.match(rejected.stderr, /gallery changed since it was shown/);
  assert.equal(existsSync(path.join(worktree, phasePath, '01-UI-APPROVAL.md')), false);

  const updatedSheet = ui(side, worktree, 'sheet', '1');
  assert.notEqual(updatedSheet, originalSheet);
  assert.deepEqual(readFileSync(path.join(path.dirname(updatedSheet), 'accept/a1-1.png')), changedWalk);
  assert.ok(ui(side, worktree, 'approve', '1').includes(updatedSheet));
  assertGallery(originalSheet);
});

test('a failed new check never presents the previously approved gallery as its sheet', (t) => {
  const { side, worktree, gallery } = project(t);
  const approvedSheet = ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  write(path.join(worktree, phasePath, '01-LAYOUT.md'), 'sketch: skip fixture\npages: /\nurl: http://localhost:{port:x}\n');

  const check = runUI(side, worktree, 'check', '1');
  assert.equal(check.status, 2, check.stdout + check.stderr);
  assert.match(check.stderr, /bad .*port.*slot/);
  assert.equal(existsSync(path.join(gallery, 'index.html')), false);

  const sheet = runUI(side, worktree, 'sheet', '1');
  assert.equal(sheet.status, 1, sheet.stdout + sheet.stderr);
  assert.match(sheet.stderr, /no sheet yet/);
  assert.equal(sheet.stdout, '');
  assertGallery(approvedSheet);
});

test('approval requires a sheet shown after the visual review of this capture', (t) => {
  const { side, worktree, gallery } = project(t);
  const phaseDir = path.join(worktree, phasePath);
  const review = path.join(phaseDir, '01-UI-REVIEW.md');
  rmSync(review);
  const preview = ui(side, worktree, 'sheet', '1');
  assertGallery(preview);
  const beforeReview = runUI(side, worktree, 'approve', '1');
  assert.match(beforeReview.stderr, /visual review has not been done/);
  write(review, '---\ncapture: cap1\n---\n');
  const withoutShowing = runUI(side, worktree, 'approve', '1');
  assert.match(withoutShowing.stderr, /reviewed gallery has not been shown/);
  assert.equal(ui(side, worktree, 'sheet', '1'), preview);
  assert.ok(ui(side, worktree, 'approve', '1').includes(preview));

  for (const name of ['01-UI-CHECK.md', '01-UI-LOOK.md']) {
    const file = path.join(phaseDir, name);
    write(file, readFileSync(file, 'utf8').replace('capture: cap1', 'capture: cap2'));
  }
  writeFileSync(path.join(gallery, 'home-375.png'), galleryFiles['accept/a1-1.png']);
  const updatedPreview = ui(side, worktree, 'sheet', '1');
  assert.notEqual(updatedPreview, preview);
  assert.match(runUI(side, worktree, 'approve', '1').stderr, /visual review describes older pictures/);
  write(review, '---\ncapture: cap2\n---\n');
  assert.match(runUI(side, worktree, 'approve', '1').stderr, /gallery changed since it was shown/);
  assert.equal(ui(side, worktree, 'sheet', '1'), updatedPreview);
  assert.ok(ui(side, worktree, 'approve', '1').includes(updatedPreview));
  assert.match(readFileSync(path.join(phaseDir, '01-UI-APPROVAL.md'), 'utf8'), /^capture: cap2$/m);
  assertGallery(preview);
});

test('strict finish checks the reviewed capture and current acceptance pictures after approval', (t) => {
  const { side, worktree, gallery } = project(t);
  const review = path.join(worktree, phasePath, '01-UI-REVIEW.md');
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  const before = git(side.origin, 'rev-parse', 'main');
  for (const content of ['', '---\ncapture: old\n---\n', '# Review without a capture\n']) {
    if (content) write(review, content);
    else rmSync(review);
    commitAll(worktree, 'edit review');
    const result = runStep(side, fin(['1']));
    assert.notEqual(result.rc, 0);
    assert.match(result.err, /visual review/);
    assert.equal(git(side.origin, 'rev-parse', 'main'), before);
  }
  write(review, '---\ncapture: cap1\n---\n');
  commitAll(worktree, 'restore current review');
  writeFileSync(path.join(gallery, 'accept/a1-1.png'), galleryFiles['home-375.png']);
  assert.match(ui(side, worktree, 'status', '1'), /approval +stale/);
  const changed = runStep(side, fin(['1']));
  assert.notEqual(changed.rc, 0);
  assert.match(changed.err, /older pictures/);
  assert.equal(git(side.origin, 'rev-parse', 'main'), before);
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  commitAll(worktree, 'approve changed gallery');
  const finished = runStep(side, fin(['1']));
  assert.equal(finished.rc, 0, finished.err);
});

test('strict finish checks merged UI inputs again before push, including on retry', (t) => {
  const { side, worktree } = project(t);
  const check = path.join(worktree, phasePath, '01-UI-CHECK.md');
  const code = uiCodeState(worktree);
  assert.ok(code);
  write(check, readFileSync(check, 'utf8').replace('status: passed', 'status: passed\ncode: ' + code));
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  commitAll(worktree, 'approve current code');
  write(path.join(side.R, 'parallel.css'), 'body { color: blue; }\n');
  commitAll(side.R, 'parallel UI change');
  git(side.R, 'push', 'origin', 'main');
  const before = git(side.origin, 'rev-parse', 'main');
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = runStep(side, fin(['1']));
    assert.notEqual(result.rc, 0);
    assert.match(result.err, /UI evidence changed/);
    assert.equal(git(side.origin, 'rev-parse', 'main'), before);
    assert.ok(existsSync(worktree));
  }
});

test('editing a tracked owner-test result reopens approval before the sheet is regenerated', (t) => {
  const { side, worktree, gallery } = project(t);
  const pd = path.join(worktree, phasePath);
  write(path.join(gallery, 'index.html'), '<body>\n' + galleryFiles['index.html'].toString() + '</body>\n');
  const result = { id: 'A1', verdict: 'pass' as const, name: 'Catalog', saw: 'One result', picture: 'a1-1.png' };
  uiFixAccept(worktree, pd, '01', { results: [result] });
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  assert.match(ui(side, worktree, 'status', '1'), /approval +ok/);
  uiFixAccept(worktree, pd, '01', { results: [{ ...result, saw: 'Two results' }] });
  assert.match(ui(side, worktree, 'status', '1'), /approval +stale/);
  assert.match(readFileSync(path.join(gallery, 'index.html'), 'utf8'), /One result/);
  ui(side, worktree, 'sheet', '1');
  ui(side, worktree, 'approve', '1');
  commitAll(worktree, 'approve the updated owner test');
  const finished = runStep(side, fin(['1']));
  assert.equal(finished.rc, 0, finished.err);
  const archived = ui(side, side.R, 'sheet', '1');
  assert.match(readFileSync(archived, 'utf8'), /Two results/);
});
