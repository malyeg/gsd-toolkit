// Which code of a phase changed after a commit: the proof, the code review and the yes to the screens ask it.
import { base, git } from './common.ts';

const OUTSIDE = ['--', '.', ':(exclude).planning'];
/** a name that only a test has (src/ui-changes.ts asks it too) */
export const TEST_NAME = /(?:\.(?:test|spec)\.[cm]?[jt]sx?|_test\.(?:go|py|rb|dart|exs)|_spec\.rb)$/;
/** pytest's name for a test, and only inside a folder of tests: `test_mode.py` beside the code is product */
const PY_TEST = /(?:^|\/)tests?\/(?:.*\/)?test_[^/]+\.py$/;
const DOC_NAME = /(?:^|\/)(?:(?:README|CHANGELOG|CONTRIBUTING)(?:[._-][\w-]+)?\.md|LICENSE(?:\.md|\.txt)?)$|(?:^|\/)docs\/(?:.*\/)?[^/]+\.md$/;
/** THE list of files that are surely a test or a text about the project: no review has anything to read in them. Never *.txt,
 *  never a folder called test. The late reviews, the proof and the foreman ask it. */
export const plainFile = (f: string): boolean => TEST_NAME.test(f) || PY_TEST.test(f) || DOC_NAME.test(f);

/** Code that came in the very commit of a report: nobody knows whether the report saw it, so it did not. */
export const beside = (checkout: string, commit: string): string[] => (commit === '' ? []
  : git(checkout, ['show', '-z', '--name-only', '--no-renames', '--format=', commit, ...OUTSIDE]).stdout.split('\0').map((x) => x.replace(/^\n+/, '')).filter(Boolean));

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
