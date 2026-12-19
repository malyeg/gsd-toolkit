import { digest, fingerprints, gitText, gitTextRaw, memoryKind, type Fingerprints } from './memory.ts';

const scope = ['--', 'MEMORY.md', '.planning/memory', '.planning/phases'];

function ancestor(root: string, base: string): Fingerprints {
  const result: Fingerprints = {};
  for (const line of gitText(root, 'ls-tree', '-rz', base, ...scope).split('\0')) {
    const tab = line.indexOf('\t');
    const name = line.slice(tab + 1);
    if (!memoryKind(name)) continue;
    const [mode, type, hash] = line.slice(0, tab).split(' ');
    if (!hash || type !== 'blob' || mode === '120000') throw new Error('Unsupported memory entry at ' + name);
    // A trailing newline in the blob is significant. Use the raw output.
    result[name] = digest(gitTextRaw(root, 'cat-file', 'blob', hash));
  }
  return result;
}

export function inspectWorktrees(root: string) {
  const worktrees: string[] = [];
  const conflicts: { path: string; left: string; right: string }[] = [];
  const unmerged: { worktree: string; path: string }[] = [];
  const bases = new Map<string, Fingerprints>();
  const seen: { dir: string; head: string; files: Fingerprints }[] = [];
  for (const entry of gitText(root, 'worktree', 'list', '--porcelain', '-z').split('\0\0')) {
    const fields = entry.split('\0');
    if (!entry || fields.includes('bare')) continue;
    const dir = fields[0]!.slice('worktree '.length);
    const head = fields.find(s => s.startsWith('HEAD '))?.slice(5);
    if (!head || fields.some(s => s.startsWith('prunable'))) throw new Error('Unavailable worktree ' + dir);
    // Git labels skipped paths S and unresolved index stages M.
    const tracked = new Set(gitText(dir, 'ls-files', '-t', '-z', ...scope).split('\0'));
    for (const row of tracked) {
      const name = row.slice(2);
      if (!memoryKind(name)) continue;
      if (row.startsWith('S ')) throw new Error('Skipped memory path in sparse checkout ' + dir + '/' + name);
      if (row.startsWith('M ')) unmerged.push({ worktree: dir, path: name });
    }
    worktrees.push(dir);
    const files = fingerprints(dir);
    for (const other of seen) {
      const base = gitText(root, 'merge-base', '--all', head, other.head);
      if (base.includes('\n')) throw new Error('Multiple merge bases for ' + dir + ' and ' + other.dir);
      if (!bases.has(base)) bases.set(base, ancestor(root, base));
      const original = bases.get(base)!;
      for (const name of new Set([...Object.keys(files), ...Object.keys(other.files)])) {
        const a = other.files[name], b = files[name];
        if (a !== b && a !== original[name] && b !== original[name]) {
          conflicts.push({ path: name, left: other.dir, right: dir });
        }
      }
    }
    seen.push({ dir, head, files });
  }
  return { worktrees, conflicts, unmerged };
}
