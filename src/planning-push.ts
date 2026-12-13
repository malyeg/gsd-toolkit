// Report a local planning handoff without contacting the remote or changing either branch.
import { base, chomp, git } from './common.ts';
import { shellQuote } from './provider.ts';

export function planningPushNotice(repo: string): string {
  const branch = base(repo);
  if (!branch) return '';
  const ref = `refs/heads/${branch}`;
  const upstream = chomp(git(repo, ['for-each-ref', '--format=%(upstream)', '--count=1', ref]).stdout);
  const remotes = chomp(git(repo, ['remote']).stdout).split('\n').filter(Boolean);
  const configured = chomp(git(repo, ['config', '--get', `branch.${branch}.remote`]).stdout);
  const remote = configured || (remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : '');
  if (!remote || remote === '.' || !remotes.includes(remote)) return '';
  const target = chomp(git(repo, ['config', '--get', `branch.${branch}.merge`]).stdout) || ref;
  const tracking = upstream || `refs/remotes/${remote}/${branch}`;
  const known = git(repo, ['show-ref', '--verify', '--quiet', tracking]).status === 0;
  const log = git(repo, ['log', '-1', '--format=%H', known ? `${tracking}..${ref}` : ref, '--', '.planning/']);
  if (log.status !== 0 || !log.stdout.trim()) return '';
  const destination = `${remote}/${target.replace(/^refs\/heads\//, '')}`;
  if (known && git(repo, ['merge-base', '--is-ancestor', tracking, ref]).status !== 0) {
    return `⚠ Local planning commits on ${branch} have diverged from ${destination}. Fetch and reconcile the branches before pushing.`;
  }
  const quote = process.platform === 'win32' ? (s: string) => "'" + s.replace(/'/g, "''") + "'" : shellQuote;
  const command = `git -C ${quote(repo)} push ${quote(remote)} ${quote(`${ref}:${target}`)}`;
  return known
    ? `⚠ Local planning commits on ${branch} are ahead of the recorded ${destination}. To publish them, run ${command}`
    : `⚠ No local tracking ref for ${destination}. Check the remote before publishing the plan with ${command}`;
}
