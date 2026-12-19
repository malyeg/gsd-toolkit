// Compare only the two project instruction files. An unrelated commit on a
// phase branch is no reason to repeat a migration that has landed on the base.
import { existsSync, readdirSync } from 'node:fs';
import { base, chomp, findMain, git, isFile } from './common.ts';
import { err, out } from './stdio.ts';

export function legacyInstructionNames(root: string): string[] {
  return readdirSync(root).filter(name => name.toLowerCase() === 'claude.md');
}

function instructionTree(repo: string, ref: string) {
  const tree = git(repo, ['ls-tree', '-z', ref]);
  if (tree.status !== 0) return undefined;
  const entries = tree.stdout.split('\0').filter(line => /\t(AGENTS|CLAUDE)\.md$/i.test(line));
  return {
    // Compare full entries, including modes, exact filenames and blob IDs.
    signature: entries.join('\0'),
    legacy: entries.some(line => /\tCLAUDE\.md$/i.test(line)),
    shared: entries.some(line => /^100\d+ blob .*\tAGENTS\.md$/.test(line)),
  };
}

function localChanges(dir: string): boolean {
  const paths = ['--', ':(top,icase,literal)CLAUDE.md', ':(top,icase,literal)AGENTS.md'];
  const status = git(dir, ['--no-optional-locks', 'status', '--porcelain', '--ignored=matching', ...paths]);
  if (status.status !== 0 || status.stdout) return true;
  // An apparently clean checkout may hide edits with skip-worktree or assume-unchanged.
  const index = git(dir, ['ls-files', '-v', '-z', ...paths]);
  return index.status !== 0 || index.stdout.split('\0').some(line => line !== '' && !line.startsWith('H '));
}

function instructionBase(repo: string) {
  const name = base(repo);
  const ref = `refs/heads/${name}`;
  return { name, ref, tree: instructionTree(repo, ref) };
}

type Base = ReturnType<typeof instructionBase>;
type Advice = { kind: 'sync' | 'review' | 'base'; fix: string };

function advice(repo: string, ref: string, target: Base, checkout?: string): Advice {
  const review: Advice = { kind: 'review', fix: `Preserve and reconcile the instruction changes with ${target.name} manually. Review any accidental file before moving it aside.` };
  if (!target.tree || (checkout && localChanges(checkout))) return review;
  const fork = git(repo, ['merge-base', '--all', target.ref, ref]);
  const common = chomp(fork.stdout);
  if (fork.status !== 0 || !common || common.includes('\n')) return review;
  const original = instructionTree(repo, common);
  const current = instructionTree(repo, ref);
  if (!original?.legacy || original.signature !== current?.signature) return review;
  if (target.tree.legacy) {
    return { kind: 'base', fix: `Migrate once on a branch based on ${target.name}, then sync this worktree.` };
  }
  if (!target.tree.shared) return review;
  return { kind: 'sync', fix: `Sync this worktree with ${target.name} to pick up its AGENTS.md migration.` };
}

// Resolve the configured base from the primary checkout even when invoked
// inside a stale worktree. Unattached branches have no local edits to inspect.
export function worktreeAdvice(dir: string, branch?: string): Advice | undefined {
  const main = findMain(dir) || dir;
  const target = instructionBase(main);
  const current = branch ?? chomp(git(dir, ['branch', '--show-current']).stdout);
  if (current === target.name || (!target.tree?.shared && !target.tree?.legacy)) return undefined;
  return advice(dir, branch ? `refs/heads/${branch}` : 'HEAD', target, branch ? undefined : dir);
}

export function reportInstructionWorktrees(main: string): number {
  const list = git(main, ['worktree', 'list', '--porcelain', '-z']);
  const target = instructionBase(main);
  if (list.status !== 0 || !target.tree) {
    err(`Could not inspect worktrees or resolve local base branch ${target.name}. Check the base setting and local refs.\n`);
    return 2;
  }
  out(`Local base: ${target.name} (read-only, no fetch)\n`);
  let pending = false;
  for (const record of list.stdout.split('\0\0')) {
    const fields = record.split('\0');
    if (!fields[0]?.startsWith('worktree ') || fields.includes('bare')) continue;
    const dir = fields[0].slice(9);
    const branch = fields.find(field => field.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length);
    const head = fields.find(field => field.startsWith('HEAD '))?.slice(5);
    const label = branch ?? `detached ${head?.slice(0, 10) ?? ''}`;
    const row = (message: string, needsAction = true) => {
      pending ||= needsAction;
      out(`${label}  ${message}  ${dir}\n`);
    };
    if (!head || !existsSync(`${dir}/.git`) || fields.some(field => field.startsWith('prunable'))) {
      row('Unavailable — check the registered path');
      continue;
    }
    try {
      const names = legacyInstructionNames(dir);
      const tree = instructionTree(main, head);
      if (!tree) row('Unavailable — cannot read HEAD');
      else if (!names.length) {
        if (tree.legacy) row('Pending removal — review and commit the migration');
        else if (isFile(`${dir}/AGENTS.md`)) row('Migrated', false);
        else if (tree.shared || target.tree.shared) row('Review missing AGENTS.md before continuing');
        else row('No project instructions', false);
      } else if (branch === target.name) {
        if (localChanges(dir)) row('Review local instruction changes before migration');
        else row('Migration required — preview with gsdt-migrate --instructions');
      } else {
        const plan = advice(main, head, target, dir);
        const status = plan.kind === 'sync' ? 'Needs synchronization' :
          plan.kind === 'base' ? 'Awaiting base migration' : 'Review unique or unverified instructions';
        row(`${status} — ${plan.fix}`);
      }
    } catch {
      row('Unavailable — check worktree access');
    }
  }
  return pending ? 1 : 0;
}
