import { createHash, randomUUID } from 'node:crypto';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chomp, reviewHasLoginPrompt, git, lf, REVIEW_LOGIN_HELP } from './common.ts';

/** the reviewer's name in its heading, `## Codex Review`, as gsd-core writes it */
export const headings = new Map([['claude', 'Claude'], ['codex', 'Codex'], ['agy', 'Antigravity']]);

/** where review runs are kept: in the git directory of this worktree, never in it */
export function reviewRoot(repo: string): string {
  const gitDir = git(repo, ['rev-parse', '--absolute-git-dir']);
  if (gitDir.status !== 0) throw new Error('could not locate the worktree Git directory');
  return path.join(chomp(gitDir.stdout), 'gsdt-plan-reviews');
}

function inputSnapshot(repo: string, phaseDir: string, phase: string, reviewer: string) {
  if (!headings.has(reviewer)) throw new Error('the configured reviewer has no GSD Core review lane');
  // Core reads project sources as well as the plans. Bind to tracked Git object
  // IDs and decline reuse if project inputs have working tree or index changes.
  const sourceScope = ['--', '.', ':(exclude).planning'];
  const status = git(repo, ['status', '--porcelain', '-z', '--untracked-files=all', ...sourceScope]);
  const tree = git(repo, ['ls-tree', '-rz', '--full-tree', 'HEAD']);
  if (status.status !== 0 || tree.status !== 0) throw new Error('could not identify the reviewed project source');
  if (status.stdout !== '') throw new Error('commit project source changes before preparing or recovering a durable plan review');
  const plans = new Map<string, Buffer>();
  const names = readdirSync(phaseDir).sort();
  for (const name of names) {
    if (name.endsWith('-PLAN.md')) plans.set(name, readFileSync(path.join(phaseDir, name)));
  }
  if (!plans.size) throw new Error('the phase has no plans to review');

  const phasePath = path.relative(repo, phaseDir).split(path.sep).join('/');
  const branch = git(repo, ['symbolic-ref', '--quiet', 'HEAD']).stdout;
  const sourceEntries = tree.stdout.split('\0')
    .filter(entry => !entry.slice(entry.indexOf('\t') + 1).startsWith('.planning/'));
  const hash = createHash('sha256').update(JSON.stringify([phasePath, branch, reviewer, sourceEntries]));
  const add = (name: string, bytes: Buffer | null): void => {
    hash.update(JSON.stringify([name, bytes?.length ?? null])).update(bytes ?? '');
  };
  // Review contract v1 preserves the released field order and absent markers.
  // Add a version marker here if the review policy changes incompatibly.
  // Editorial changes to installed workflow instructions do not change evidence.
  const primary = new Set([
    '.planning/PROJECT.md', '.planning/ROADMAP.md', '.planning/REQUIREMENTS.md',
    '.planning/config.json', '.gsd.conf',
    ...['CONTEXT', 'RESEARCH', 'SPEC', 'UI-SPEC'].map(suffix => path.join(phasePath, phase + '-' + suffix + '.md')),
  ]);
  const additional = names.filter(name => /(?:^|-)(?:CONTEXT|RESEARCH|SPEC|BRIEF|VALIDATION|TICKET|STORY)\.md$/i.test(name))
    .map(name => path.join(phasePath, name)).filter(name => !primary.has(name));
  for (const name of [...primary, '.planning/STACK-CHOICE.md', ...additional]) {
    try {
      add(name, readFileSync(path.join(repo, name)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      if (primary.has(name)) add(name, null);
    }
  }
  for (const [name, bytes] of plans) add(name, bytes);
  const digest = hash.digest('hex');
  const slug = reviewer === 'agy' ? 'antigravity' : reviewer;
  return { digest, phasePath, plans, slug, root: path.join(reviewRoot(repo), digest) };
}

/** GSD Core writes directly to this private, durable run directory. */
export function reviewRunDirectory(repo: string, phaseDir: string, phase: string, reviewer: string, fresh = false): string {
  const current = inputSnapshot(repo, phaseDir, phase, reviewer);
  const { root } = current;
  if (!fresh && !lstatSync(path.join(phaseDir, phase + '-REVIEWS.md'), { throwIfNoEntry: false }) && inspectRuns(current).review) {
    throw new Error('A matching review completed. Run gsdt-flow-next --recover-review in this worktree, or use --fresh-review-run-dir for an intentional rerun.');
  }
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return mkdtempSync(path.join(root, 'gsd-review-'));
}

function readRegular(file: string): string {
  if (!lstatSync(file).isFile()) throw new Error('expected a regular file');
  return readFileSync(file, 'utf8');
}

type Result = { body: string; completed: string; model: string; source: string };

function inspectRuns(current: ReturnType<typeof inputSnapshot>): { review: Result | null; signedOut: boolean } {
  let runs: string[];
  try {
    runs = readdirSync(current.root, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name.startsWith('gsd-review-'))
      .map(entry => path.join(current.root, entry.name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { review: null, signedOut: false };
    throw error;
  }
  const results: Result[] = [];
  let signedOut = false;
  for (const run of runs) {
    try {
      const report = path.join(run, 'gsd-review-' + current.slug + '.md');
      const resultPath = path.join(run, 'gsd-review-lane-result-' + current.slug + '.json');
      const result = JSON.parse(readRegular(resultPath));
      if (result.slug !== current.slug || result.ok !== true || result.stubbed !== false ||
          result.readCheck?.complete === false || path.normalize(result.reviewPath) !== report) continue;
      const prompt = lf(readRegular(path.join(run, 'gsd-review-prompt.md')));
      const body = lf(readRegular(report)).trim();
      // Never count a login response as a plan section, even if Core recorded ok:true.
      if (current.slug === 'claude' && reviewHasLoginPrompt(body)) {
        signedOut = true;
        continue;
      }
      const sections = new Set<string>();
      for (const section of body.split(/^## /m).slice(1)) {
        const newline = section.indexOf('\n');
        if (newline >= 0 && section.slice(newline + 1).trim()) sections.add(section.slice(0, newline).trimEnd());
      }
      // Confirm that Core received every current plan and returned a section for each one.
      if (![...current.plans].every(([name, bytes]) =>
        ('\n' + prompt + '\n').includes('\n#### ' + current.phasePath + '/' + name + '\n' + lf(bytes.toString('utf8')).trimEnd() + '\n') &&
        sections.has(name.slice(0, -'-PLAN.md'.length))
      )) continue;
      results.push({
        body,
        completed: lstatSync(resultPath).mtime.toISOString(),
        model: typeof result.model?.value === 'string' ? result.model.value : 'unknown',
        source: typeof result.model?.source === 'string' ? result.model.source : 'unknown',
      });
    } catch {
      // An interrupted or unusable lane never counts as a review.
    }
  }
  results.sort((a, b) => b.completed.localeCompare(a.completed));
  return { review: results[0] ?? null, signedOut };
}

export function reviewRecoveryState(repo: string, phaseDir: string, phase: string, reviewer: string): 'ready' | 'signed-out' | 'none' {
  if (!headings.has(reviewer)) return 'none';
  try {
    if (!lstatSync(reviewRoot(repo)).isDirectory()) return 'none';
    const { review, signedOut } = inspectRuns(inputSnapshot(repo, phaseDir, phase, reviewer));
    if (review) return 'ready';
    return signedOut ? 'signed-out' : 'none';
  } catch {
    return 'none';
  }
}

/** Publish a complete review without overwriting an existing report. */
export function recoverReview(repo: string, phaseDir: string, phase: string, reviewer: string): string {
  const current = inputSnapshot(repo, phaseDir, phase, reviewer);
  const { review: result, signedOut } = inspectRuns(current);
  if (!result && signedOut) throw new Error('Claude returned a login prompt. ' + REVIEW_LOGIN_HELP);
  if (result === null) throw new Error('no completed review matches the current phase inputs');
  const file = path.join(phaseDir, phase + '-REVIEWS.md');
  const temporary = path.join(phaseDir, '.gsdt-review-' + randomUUID());
  const rendered = [
    '---',
    'phase: ' + JSON.stringify(phase),
    'reviewers: [' + reviewer + ']',
    'reviewed_at: ' + result.completed,
    'plans_reviewed: ' + JSON.stringify([...current.plans.keys()]),
    'models:',
    '  ' + reviewer + ': ' + JSON.stringify(result.model),
    'model_sources:',
    '  ' + reviewer + ': ' + JSON.stringify(result.source),
    '---', '',
    '# Cross-AI Plan Review — Phase ' + phase, '',
    '<!-- gsd:plan-revision-conflicts:begin -->',
    '## Plan-Revision Conflicts',
    '<!-- gsd:plan-revision-conflicts:end -->', '',
    '## ' + headings.get(reviewer) + ' Review', '',
    result.body, '',
  ].join('\n');
  writeFileSync(temporary, rendered, { flag: 'wx', mode: 0o600 });
  try {
    if (inputSnapshot(repo, phaseDir, phase, reviewer).digest !== current.digest) {
      throw new Error('the phase inputs changed while recovering the review');
    }
    linkSync(temporary, file);
  } finally {
    unlinkSync(temporary);
  }
  return file;
}
