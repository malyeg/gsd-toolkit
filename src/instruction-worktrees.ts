// Compare only project instruction files. An unrelated commit on a
// phase branch is no reason to repeat a migration that has landed on the base.
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { base, chomp, findMain, git, isFile, run } from './common.ts';
import { err, out } from './stdio.ts';

export const instructionPaths = ['--', ':(top,icase,literal)CLAUDE.md', ':(top,icase,literal).claude/CLAUDE.md', ':(top,icase,literal)AGENTS.md'];

export function legacyInstructionNames(root: string): string[] {
  const entries = readdirSync(root);
  const legacy = (name: string) => name.toLowerCase() === 'claude.md';
  const names = entries.filter(legacy);
  const home = process.env.HOME || process.env.USERPROFILE;
  for (const folder of entries.filter(name => name.toLowerCase() === '.claude')) {
    // A dotfiles repository at $HOME must not absorb personal instructions.
    if (home && existsSync(home) && realpathSync(root) === realpathSync(home)) continue;
    const dir = root + '/' + folder;
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const name of readdirSync(dir).filter(legacy)) names.push(folder + '/' + name);
  }
  return names;
}

export function instructionTree(repo: string, ref: string) {
  const tree = git(repo, ['ls-tree', '-z', ref]);
  if (tree.status !== 0) return undefined;
  const top = tree.stdout.split('\0');
  const entries = top.filter(line => /\t(AGENTS|CLAUDE)\.md$/i.test(line));
  // Restrict the second lookup to real .claude trees with the exact spelling
  // stored in Git. Never walk the entire repository or follow a symlink.
  const dirs = top.filter(line => line.startsWith('040000 tree ') && /\t\.claude$/i.test(line))
    .map(line => line.slice(line.indexOf('\t') + 1) + '/');
  if (dirs.length) {
    const nested = git(repo, ['ls-tree', '-z', ref, '--', ...dirs]);
    if (nested.status !== 0) return undefined;
    entries.push(...nested.stdout.split('\0').filter(line => /\t\.claude\/CLAUDE\.md$/i.test(line)));
  }
  return {
    signature: entries.join('\0'),
    legacy: entries.find(line => /\t(?:\.claude\/)?CLAUDE\.md$/i.test(line))?.split('\t')[1],
    shared: entries.some(line => /^100\d+ blob .*\tAGENTS\.md$/.test(line)),
  };
}

function localChanges(dir: string, paths = instructionPaths): boolean {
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

function advice(repo: string, ref: string, target: Base, checkout?: string, generated: string[] = []): Advice {
  const review: Advice = { kind: 'review', fix: `Preserve and reconcile the instruction changes with ${target.name} manually. Review any accidental file before moving it aside.` };
  // Only explicit migration can verify and back up local generated files.
  const paths = [...instructionPaths, ...generated.map(name => ':(top,exclude,literal)' + name)];
  if (!target.tree || (checkout && localChanges(checkout, paths))) return review;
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
export function worktreeAdvice(dir: string, branch?: string, generated: string[] = []): Advice | undefined {
  const main = findMain(dir) || dir;
  const target = instructionBase(main);
  const current = branch ?? chomp(git(dir, ['branch', '--show-current']).stdout);
  if (current === target.name || (!target.tree?.shared && !target.tree?.legacy)) return undefined;
  return advice(dir, branch ? `refs/heads/${branch}` : 'HEAD', target, branch ? undefined : dir, generated);
}

function checkouts(repo: string) {
  const list = git(repo, ['worktree', 'list', '--porcelain', '-z']);
  if (list.status !== 0) throw new Error('Could not inspect registered worktrees.');
  return list.stdout.split('\0\0').flatMap(record => {
    const fields = record.split('\0');
    if (!fields[0]?.startsWith('worktree ') || fields.includes('bare')) return [];
    const dir = fields[0].slice(9);
    const branch = fields.find(field => field.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length);
    const head = fields.find(field => field.startsWith('HEAD '))?.slice(5);
    const label = branch ?? `detached ${head?.slice(0, 10) ?? ''}`;
    const unavailable = !existsSync(`${dir}/.git`) || fields.some(field => field.startsWith('prunable'));
    return [{ dir, branch, head, label, unavailable }];
  });
}

const reviewAgents = 'Review AGENTS.md changes before merging. Preserve both policies and reconcile any conflicts.';

// Only inspect other branches during explicit migration, never on startup.
// Exclude inherited older copies and branches that already have the proposed file.
function agentsReviews(repo: string, target: string, linked: ReturnType<typeof checkouts>, proposed?: string) {
  const reviews = new Set<string>();
  const refs = git(repo, ['for-each-ref', '--no-merged=' + target, '--format=%(refname) %(objectname) %(symref)', 'refs/heads', 'refs/remotes']);
  if (refs.status !== 0) {
    if (git(repo, ['rev-parse', '--verify', 'HEAD']).status !== 0) return reviews; // unborn repository
    throw new Error('Could not inspect branches for AGENTS.md changes.');
  }
  function blob(ref: string) {
    const result = git(repo, ['ls-tree', '-z', ref, '--', 'AGENTS.md']);
    if (result.status !== 0) throw new Error('Could not read AGENTS.md metadata from ' + ref);
    return result.stdout.split('\t')[0]?.split(' ')[2] ?? '';
  }
  const hash = proposed === undefined ? undefined : run('git', ['hash-object', '--stdin'], { cwd: repo, input: proposed });
  if (hash && hash.status !== 0) throw new Error('Could not compare the proposed AGENTS.md.');
  const planned = hash ? chomp(hash.stdout) : blob(target);
  const checked = new Map<string, boolean>();
  function inspect(label: string, head: string) {
    if (!checked.has(head)) {
      const diff = git(repo, ['diff', '--quiet', '--no-ext-diff', '--no-textconv', target + '...' + head, '--', 'AGENTS.md']);
      // Unrelated or incomplete history also needs review when the policies differ.
      checked.set(head, diff.status !== 0 && blob(head) !== planned);
    }
    if (checked.get(head)) reviews.add(label);
  }
  for (const line of refs.stdout.split('\n')) {
    const [ref, head, symbolic] = line.split(' ');
    if (ref && head && !symbolic) inspect(ref.replace(/^refs\/(heads|remotes)\//, ''), head);
  }
  for (const { dir, label, branch, head, unavailable } of linked) {
    if (unavailable || !head) continue;
    if (!branch) inspect(label, head);
    if (realpathSync(dir) !== realpathSync(repo) && localChanges(dir, ['--', 'AGENTS.md'])) reviews.add(label);
  }
  return reviews;
}

export function agentsChangeWarning(repo: string, proposed?: string): string {
  const labels = agentsReviews(repo, 'HEAD', checkouts(repo), proposed);
  return labels.size ? `⚠ Review AGENTS.md before merging ${[...labels].join(', ')}.\n` : '';
}

export function reportInstructionWorktrees(main: string): number {
  const target = instructionBase(main);
  if (!target.tree) {
    err(`Could not inspect worktrees or resolve local base branch ${target.name}. Check the base setting and local refs.\n`);
    return 2;
  }
  let linked: ReturnType<typeof checkouts>;
  let reviews: Set<string>;
  try {
    linked = checkouts(main);
    reviews = agentsReviews(main, target.ref, linked);
  } catch (e) {
    err(`${e instanceof Error ? e.message : String(e)}\n`);
    return 2;
  }
  out(`Local base: ${target.name} (read-only, no fetch)\n`);
  let pending = false;
  for (const { dir, branch, head, label, unavailable } of linked) {
    const row = (message: string, needsAction = true) => {
      pending ||= needsAction;
      out(`${label}  ${message}  ${dir}\n`);
    };
    if (!head || unavailable) {
      row('Unavailable — check the registered path');
      continue;
    }
    try {
      const names = legacyInstructionNames(dir);
      const tree = instructionTree(main, head);
      if (!tree) row('Unavailable — cannot read HEAD');
      else if (!names.length) {
        if (tree.legacy) row('Pending removal — review and commit the migration');
        else if (reviews.delete(label)) row(reviewAgents);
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
  for (const label of reviews) out(`${label}  ${reviewAgents}\n`);
  return pending || reviews.size ? 1 : 0;
}
