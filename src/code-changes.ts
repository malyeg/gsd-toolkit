// Which code of a phase changed after a commit: the proof, the code review and the yes to the screens ask it.
import { base, git } from './common.ts';

const OUTSIDE = ['--', '.', ':(exclude).planning'];
/** null = git cannot tell. The code that changed after `from`: not the base's own commits, not `.planning/`, not the commits in `known`. */
export function changedAfter(checkout: string, from: string, bases: string[], known: string[]): string[] | null {
  const log = (extra: string[]): { status: number; stdout: string } =>
    git(checkout, ['log', '-z', '--name-only', '--no-renames', '--format=%x01%H', ...extra, `${from}..HEAD`, ...bases.map((b) => `^${b}`), ...OUTSIDE]);
  // of a merge only what a person changed in it; a git before 2.35 leaves merges out
  let r = log(['--remerge-diff']);
  if (r.status !== 0) r = log(['--no-merges']);
  if (r.status !== 0) return null;
  const files = r.stdout.split('\x01').flatMap((c) => {
    // -z: each name whole, as it is on the disk; without it git writes "gr\\303\\266\\303\\237e.js"
    const [hash = '', ...rest] = c.split('\0').map((x) => x.replace(/^\n+/, ''));
    return known.some((k) => hash.trim().startsWith(k)) ? [] : rest.filter((l) => l !== '' && !l.startsWith('warning:'));
  });
  const open = git(checkout, ['status', '--porcelain', '-z', '--untracked-files=no', '--no-renames', ...OUTSIDE]).stdout.split('\0').filter((x) => /^.. ./.test(x)).map((x) => x.slice(3));
  return [...new Set([...files, ...open])].sort();
}

/** the base branch, on origin and here */
export function baseRefs(main: string, checkout: string): string[] {
  const b = base(main);
  return [`refs/remotes/origin/${b}`, `refs/heads/${b}`].filter((r) => b !== '' && git(checkout, ['rev-parse', '--verify', '--quiet', `${r}^{commit}`]).status === 0);
}
