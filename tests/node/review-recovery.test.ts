import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { git, gsdt, tmp, vals, write } from './g1-helpers.ts';

test('flow recovers a complete GSD Core lane after an interruption and preserves the owner stop', () => {
  const parent = tmp('review-recovery');
  const main = path.join(parent, 'main');
  const repo = path.join(parent, 'worktree');
  git(parent, 'init', '-q', '-b', 'main', main);
  git(main, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(main, 'worktree', 'add', '-q', '-b', 'phase-2-style', repo);
  const dir = path.join(repo, '.planning', 'phases', '02-style');
  write(path.join(dir, '02-CONTEXT.md'), '# Context\n');
  const first = path.join(dir, '02-01-PLAN.md');
  const second = path.join(dir, '02-02-PLAN.md');
  const review = path.join(dir, '02-REVIEWS.md');
  const plan1 = '# First plan\nPlan requirements for colors.\n';
  const plan2 = '# Second plan\nPlan requirements for focus.\n';
  const source = path.join(repo, 'site.css');
  write(first, plan1);
  write(second, plan2);
  write(source, 'body { color: #111; }\n');
  const run = (...args: string[]) => gsdt('flow-next', ['2', '--repo', repo, '--no-ui', ...args], {
    env: { GSD_SESSION_PROVIDER: 'claude' },
  });
  const command = () => vals(run().stdout, 'run')[0];
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plans');

  const prepared = run('--review-run-dir');
  assert.equal(prepared.status, 0, prepared.stderr);
  const runDir = prepared.stdout.trim();
  assert.match(runDir, /gsdt-plan-reviews/);
  const laneResult = path.join(runDir, 'gsd-review-lane-result-codex.json');
  const rawReview = path.join(runDir, 'gsd-review-codex.md');
  const prompt = path.join(runDir, 'gsd-review-prompt.md');
  const complete = {
    slug: 'codex', ok: true, stubbed: false, reviewPath: rawReview,
    model: { value: 'fixture (reasoning=high)', source: 'banner' },
  };
  const body = '## 02-01\n\nKeep the color tests.\n\n## 02-02\n\nFix keyboard focus.\n';
  const firstPrompt = '#### .planning/phases/02-style/02-01-PLAN.md\n' + plan1;
  const secondPrompt = '#### .planning/phases/02-style/02-02-PLAN.md\n' + plan2;

  write(prompt, firstPrompt + '\n' + secondPrompt);
  write(rawReview, body);
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'an orphan output is not a completed lane');
  write(laneResult, JSON.stringify({ ...complete, stubbed: true }));
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'a failed stub never counts');
  write(laneResult, JSON.stringify(complete));
  write(rawReview, '## 02-01\n\nKeep the color tests.\n\n## 02-02\n');
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'a partial report never counts');
  write(rawReview, body);

  write(second, plan2 + 'New scope.\n');
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'changed plans cannot reuse the review');
  assert.equal(run('--recover-review').status, 1);
  assert.equal(existsSync(review), false);
  write(second, plan2);
  write(prompt, firstPrompt + 'The second plan was dropped.');
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'the prompt must have contained all plan bytes');
  write(prompt, firstPrompt + '\n' + secondPrompt);

  write(source, 'body { color: #222; }\n');
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'an edited source file invalidates case evidence');
  assert.equal(run('--recover-review').status, 1);
  git(repo, 'add', 'site.css');
  git(repo, 'commit', '-q', '-m', 'new colors');
  assert.equal(command(), '/gsd-review --phase 2 --codex', 'a committed source change also invalidates the review');
  write(source, 'body { color: #111; }\n');
  git(repo, 'add', 'site.css');
  git(repo, 'commit', '-q', '-m', 'restore reviewed source');
  const scratch = path.join(repo, 'untracked.js');
  write(scratch, 'new code\n');
  assert.equal(run('--recover-review').status, 1, 'untracked project files could change what reviewers see');
  unlinkSync(scratch);

  const resumed = run();
  assert.equal(vals(resumed.stdout, 'run')[0], 'gsdt-flow-next 2 --recover-review');
  assert.match(vals(resumed.stdout, 'stop')[0] ?? '', /show the user the independent findings before the replan/);
  assert.equal(existsSync(review), false, 'ordinary status checks are read-only');
  const recovered = run('--recover-review');
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.match(readFileSync(review, 'utf8'), /## Codex Review\n\n## 02-01[\s\S]+Fix keyboard focus/);
  assert.equal(run('--recover-review').status, 1, 'an existing canonical review is protected');
  assert.equal(vals(run().stdout, 'step')[0], 'replan');
});

function finishedLane() {
  const parent = tmp('repeat-review');
  const main = path.join(parent, 'main');
  const repo = path.join(parent, 'wt');
  git(parent, 'init', '-qb', 'main', main);
  git(main, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(main, 'worktree', 'add', '-qb', 'phase-2-terms', repo);
  const dir = path.join(repo, '.planning/phases/02-terms');
  write(path.join(dir, '02-CONTEXT.md'), '# Terms\n');
  write(path.join(dir, '02-01-PLAN.md'), '# Check terms\n');
  const run = (...args: string[]) => gsdt('flow-next', ['2', '--no-ui', '--repo', repo, ...args], {
    env: { GSD_SESSION_PROVIDER: 'claude' },
  });
  const lane = run('--review-run-dir');
  assert.equal(lane.status, 0, lane.out);
  const root = lane.stdout.trim();
  const reviewPath = path.join(root, 'gsd-review-codex.md');
  const prompt = path.join(root, 'gsd-review-prompt.md');
  write(prompt, '#### .planning/phases/02-terms/02-01-PLAN.md\n# Check terms\n');
  write(reviewPath, '## 02-01\n\nKeep the validation tests.\n');
  write(path.join(root, 'gsd-review-lane-result-codex.json'), JSON.stringify({slug:'codex', ok:true, stubbed:false, reviewPath}));
  return { dir, repo, run, root, prompt };
}

test('rechecking just before dispatch avoids a duplicate review and preserves explicit fresh runs', () => {
  const { dir, run, root } = finishedLane();
  assert.match(run().stdout, /--recover-review/);
  const duplicate = run('--review-run-dir');
  assert.equal(duplicate.status, 1);
  assert.equal(duplicate.stdout, '');
  assert.match(duplicate.stderr, /--recover-review/);
  assert.equal(existsSync(path.join(dir, '02-REVIEWS.md')), false);
  const forced = run('--fresh-review-run-dir');
  assert.equal(forced.status, 0, forced.out);
  assert.notEqual(forced.stdout.trim(), root);
  assert.equal(run('--fresh-review-run-dir', '--recover-review').status, 64);
  assert.match(run().stdout, /show the user/);
});

test('extra context and research inputs invalidate completed review evidence', () => {
  const { dir, run } = finishedLane();
  for (const name of ['02-other-CONTEXT.md', '02-02-RESEARCH.md', '02-BRIEF.md', '02-VALIDATION.md']) {
    const extra = path.join(dir, name);
    write(extra, 'New constraints\n');
    assert.doesNotMatch(run().stdout, /--recover-review/, name);
    assert.equal(run('--recover-review').status, 1);
    assert.equal(run('--review-run-dir').status, 0);
    unlinkSync(extra);
  }
  assert.match(run().stdout, /--recover-review/);
});

test('a prompt containing only a prefix match cannot justify reuse', () => {
  const { run, prompt } = finishedLane();
  write(prompt, '#### .planning/phases/02-terms/02-01-PLAN.md\n# Check termsXYZ\n');
  assert.equal(run('--recover-review').status, 1);
  assert.equal(run('--review-run-dir').status, 0);
});

test('v0.30.0 reviews still recover with the same inputs across workflow prose updates', async () => {
  const { run, root, dir } = finishedLane();
  const { createHash } = await import('node:crypto');
  // This fixture has an empty main commit and exactly one untracked plan and context.
  // Reproduce the released digest, independent of installed workflow wording.
  const folder = '.planning/phases/02-terms';
  // Splitting the empty git ls-tree -z output produces one empty field.
  const hash = createHash('sha256').update(JSON.stringify([folder, 'refs/heads/phase-2-terms\n', 'codex', ['']]));
  for (const file of ['.planning/PROJECT.md','.planning/ROADMAP.md','.planning/REQUIREMENTS.md',
    '.planning/config.json','.gsd.conf', ...['CONTEXT','RESEARCH','SPEC','UI-SPEC'].map(s=>path.join(folder,'02-'+s+'.md')), '02-01-PLAN.md']) {
    const data = file.endsWith('CONTEXT.md') ? '# Terms\n' : file.endsWith('PLAN.md') ? '# Check terms\n' : null;
    hash.update(JSON.stringify([file,data?.length ?? null])).update(data ?? '');
  }
  assert.equal(path.basename(path.dirname(root)), hash.digest('hex'));
  assert.equal(run('--recover-review').status, 0);
  assert.match(readFileSync(path.join(dir,'02-REVIEWS.md'),'utf8'), /Keep the validation tests/);
});

test('ticket and story files invalidate a plan review when they appear or change', () => {
  const { run, dir } = finishedLane();
  for (const name of ['02-TICKET.md', '02-STORY.md']) {
    const file = path.join(dir, name);
    write(file, 'New user decisions');
    assert.doesNotMatch(run().stdout, /--recover-review/, name);
    assert.equal(run('--recover-review').status, 1);
    unlinkSync(file);
    assert.match(run().stdout, /--recover-review/);
  }
});
