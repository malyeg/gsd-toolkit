import path from 'node:path';
import { instructionTree, legacyInstructionNames, worktreeAdvice } from './instruction-worktrees.ts';
import { chomp, git, isFile } from './common.ts';

function migrationMessage(name: string, location: string): string {
  return `Found ${name} in ${location}. Migrate to AGENTS.md before continuing. Preview with gsdt-migrate --instructions, then review and run gsdt-migrate --instructions --apply there. If created by mistake, move the file aside.`;
}

export function legacyInstructionProblem(checkout: string, main?: string): string {
  return legacyInstructionIssue(checkout, main)?.message ?? '';
}

export function legacyInstructionIssue(checkout: string, main?: string) {
  const top = git(checkout || '.', ['rev-parse', '--show-toplevel']);
  return rootInstructionIssue(top.status === 0 ? chomp(top.stdout) : '', main);
}

export function rootInstructionProblem(root: string, main?: string): string {
  return rootInstructionIssue(root, main)?.message ?? '';
}

function rootInstructionIssue(root: string, main?: string) {
  for (const dir of new Set([root, main])) {
    if (!dir) continue;
    const [name] = legacyInstructionNames(dir);
    if (!name) continue;
    const plan = worktreeAdvice(dir);
    if (plan) return { message: `Found ${name} in ${dir}. ${plan.fix} Inspect with gsdt-migrate --instructions --all-worktrees.`, fix: plan.fix };
    return { message: migrationMessage(name, dir), fix: 'gsdt-migrate --instructions' };
  }
  return undefined;
}

// A fetch may reveal a new split before the local checkout has changed.
export function incomingInstructionProblem(main: string, base: string): string {
  const ref = `refs/remotes/origin/${base}`;
  const name = instructionTree(main, ref)?.legacy;
  if (!name || git(main, ['merge-base', '--is-ancestor', ref, 'HEAD']).status === 0) return '';
  return `Found ${name} on origin/${base}. Preview with gsdt-migrate --instructions in a checkout of that revision and land the migration before syncing.`;
}

// A phase branch can be merged, pushed or reattached without a checkout.
// Check the committed tree as well as untracked files in an attached checkout.
export function branchInstructionProblem(main: string, branch: string, checkout = ''): string {
  if (checkout) {
    const problem = legacyInstructionProblem(checkout);
    if (problem) return problem;
  }
  const name = instructionTree(main, `refs/heads/${branch}`)?.legacy;
  if (!name) return '';
  const plan = worktreeAdvice(main, branch);
  if (plan) return `Found ${name} on branch ${branch}. Check out that branch. ${plan.fix}`;
  return `Found ${name} on branch ${branch}. Check out that branch, preview with gsdt-migrate --instructions and commit the reviewed migration before continuing.`;
}

// Project-level Claude files take precedence over AGENTS.md by default.
// ~/.claude/CLAUDE.md is user guidance and does not count as a project override.
export function claudeOverrides(repo: string): string[] {
  const result: string[] = [];
  const home = process.env.HOME || process.env.USERPROFILE;
  for (let dir = repo; ; dir = path.dirname(dir)) {
    for (const name of ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']) {
      if (dir === repo && name !== 'CLAUDE.local.md') continue;
      if (home && dir === home && name === '.claude/CLAUDE.md') continue;
      const file = path.join(dir, name);
      if (isFile(file)) result.push(path.relative(repo, file).replaceAll('\\', '/'));
    }
    if (dir === path.dirname(dir)) return result;
  }
}

// A standalone import is removable when moving Claude's text. Keep Markdown
// examples verbatim and leave ambiguous inline imports for human review.
export function instructionImports(text: string, nested = false) {
  let fence = '';
  let agents = false;
  let ambiguous = false;
  let claude = false;
  const withoutImport = text.replace(/[^\n]+\n?/g, line => {
    if (fence) {
      if (/^ {0,3}(`+|~+)\s*$/.test(line) && line.trim().startsWith(fence)) fence = '';
      return line;
    }
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    if (fence || /^(?: {4}|\t)/.test(line)) return line;
    if ((nested ? /^@\.\.\/AGENTS\.md\s*$/ : /^@(?:\.\/)?AGENTS\.md\s*$/).test(line)) {
      agents = true;
      return '';
    }
    const prose = line.replace(/`[^`]*`/g, '');
    if (/@(?:\.\.?\/)*(?:\.claude\/)?CLAUDE\.md\b/i.test(prose)) claude = true;
    // Moving a relative Claude import up a directory changes its target.
    if (nested && /(?:^|\s)@(?:\.{1,2}\/|[\w.-]+\/|[\w.-]+\.\w+)/.test(prose)) ambiguous = true;
    if (/@(?:\.\.?\/)*AGENTS\.md\b/i.test(prose)) ambiguous = true;
    return line;
  });
  return { agents, claude, ambiguous, withoutImport };
}
