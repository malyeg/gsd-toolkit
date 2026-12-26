// src/foreman-finish.ts — the finish after the owner's yes: docs/plan-foreman-part3.md, B.
// One yes = one try. A try is a folder <state>/finish/<number>/: try.json (what was agreed), the files of the watcher
// (src/foreman-job.ts), result.json once somebody has looked how it went. Whether it landed is looked up in the base, never
// taken from an exit code. Tests: tests/node/foreman.test.ts ("the finish: ").
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chomp, findMain, git, isDir, isFile, registerMergeDriver } from './common.ts';
import { isSha, keepDetached } from './commands/wt-finish.ts';
import { startJob, waitJob } from './foreman-job.ts';
import type { JobEnd } from './foreman-job.ts';
import { mayLive, psTable } from './ai-run.ts';
import type { Proc, PsRow } from './ai-run.ts';
import { closeSet, foremanRoot, publish, readJson } from './questions.ts';
import { normalizePath, selfArgv } from './spawn.ts';
import { WRITER_ENV } from './writer-lock.ts';

/** what the owner agreed to, and where */
export type Try = { set: string; phase: string; main: string; top: string; branch: string; base: string; commit: string };
export type Result = { landed: boolean; /** how gsdt-finish ended; null = nobody saw it */ code: number | null; why: string };
type Say = (l: string) => void;
const names = (d: string): string[] => (existsSync(d) ? readdirSync(d) : []);
const NEVER = 2 ** 31 - 1; // the longest a timer can wait: 24 days

/** the tries of a phase, the oldest first */
const tries = (dir: string): string[] => names(`${dir}/finish`).filter((x) => /^\d+$/.test(x) && isFile(`${dir}/finish/${x}/try.json`)).sort((a, b) => Number(a) - Number(b)).map((x) => `${dir}/finish/${x}`);
export const resultOf = (at: string): Result | null => readJson<Result>(`${at}/result.json`);
export function lastTry(dir: string): { dir: string; at: string; t: Try } | null {
  const at = tries(dir).at(-1), t = at === undefined ? null : readJson<Try>(`${at}/try.json`);
  return at === undefined || t === null ? null : { dir, at, t };
}
/** The last try of this phase in this project, from any of its checkouts: a finish removes the worktree. */
export function findTry(n: string, cwd: string): { dir: string; at: string; t: Try } | null {
  if (git(cwd, ['rev-parse', '--git-dir']).status !== 0) return null;
  const main = normalizePath(findMain(cwd)), root = foremanRoot();
  return names(root).flatMap((r) => lastTry(`${root}/${r}/phase-${n}`) ?? []).filter((x) => normalizePath(x.t.main) === main).sort((a, b) => statSync(`${a.at}/try.json`).mtimeMs - statSync(`${b.at}/try.json`).mtimeMs).at(-1) ?? null;
}

export const tipOf = (repo: string, branch: string): string => chomp(git(repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).stdout);
/** Is the commit in the base, as origin has it now? null = origin does not answer. */
export function landed(t: Pick<Try, 'main' | 'base' | 'commit'>): boolean | null {
  const far = git(t.main, ['remote', 'get-url', 'origin']).status === 0;
  if (far && git(t.main, ['fetch', '--quiet', 'origin', t.base]).status !== 0) return null;
  return git(t.main, ['merge-base', '--is-ancestor', t.commit, far ? `refs/remotes/origin/${t.base}` : `refs/heads/${t.base}`]).status === 0;
}

/** gsdt-finish for exactly this commit, with the watcher of the jobs beside it: it outlives the foreman. */
export async function runTry(dir: string, t: Try, token: string, say: Say, tidyOnly = false): Promise<Result | null> {
  const at = `${dir}/finish/${Number(tries(dir).at(-1)?.split('/').at(-1) ?? 0) + 1}`;
  if (!publish(`${at}/try.json`, t)) throw new Error(`${at} is there already`);
  const [cmd, args] = selfArgv('finish', [t.branch, '--repo', t.main, '--commit', t.commit, '--into', t.base, ...(tidyOnly ? ['--tidy-only'] : [])]);
  await startJob(at, { id: 'finish', step: 'finish', top: t.top, cwd: t.main, own: true, token, cmd, args, env: { [WRITER_ENV]: token }, input: '', limitMs: NEVER, idleMs: NEVER, graceMs: 10_000 });
  return judge(dir, at, t, say);
}

/** The base as a merge should see it: origin's, when there is one. */
export const baseNow = (t: Pick<Try, 'main' | 'base'>): string => (git(t.main, ['remote', 'get-url', 'origin']).status === 0 ? `origin/${t.base}` : t.base);
/** The files that clash when the commit is merged into the base, tried in memory (no file, no branch is touched).
    [] = none, or git cannot tell here (before 2.38): then the finish itself finds out. */
export function clashes(t: Omit<Try, 'set'>): string[] {
  registerMergeDriver(t.main); // else ROADMAP.md and STATE.md would clash that do not
  const m = git(t.top, ['merge-tree', '--write-tree', '--name-only', '--no-messages', baseNow(t), t.commit]);
  if (m.status !== 1) return [];
  const lines = m.stdout.split('\n').filter((l) => l !== ''); // what the merge driver says may come before git's own answer
  return lines.slice(lines.findLastIndex(isSha) + 1);
}

/** What of a finish still runs: `left`, and the process groups of what was `seen`; a group whose number another program has now is not it. */
export function survivors(seen: Proc[], left: Proc[], rows: PsRow[] | null): number[] | null {
  if (rows === null) return null;
  const groups = seen.filter((p) => !rows.some((r) => r.pid === p.pid && r.start !== p.start)).map((p) => p.pid);
  return [...new Set([...left.filter((p) => mayLive(p, rows)).map((p) => p.pid), ...rows.filter((r) => groups.includes(r.pgid)).map((r) => r.pid)])];
}

/** Waits for the end of a try, showing its lines, and looks whether it landed. null = nobody can tell now (origin does not answer, or something of it still runs): look again later. */
export async function judge(dir: string, at: string, t: Try, say: Say): Promise<Result | null> {
  // killed right after ask.json: its watcher may be about to start
  for (; isFile(`${at}/ask.json`) && !isFile(`${at}/who.json`) && Date.now() - statSync(`${at}/ask.json`).mtimeMs < 20_000;) await sleep(200);
  let end: JobEnd | null = null, shown = 0;
  const text = (): string => (isFile(`${at}/out`) ? readFileSync(`${at}/out`, 'utf8') : '');
  const show = (): void => {
    const now = text(), to = end === null ? now.lastIndexOf('\n') + 1 : now.length;
    for (const l of now.slice(shown, to).split('\n')) if (l !== '') say(`  ${l}`);
    shown = Math.max(shown, to);
  };
  if (isFile(`${at}/ask.json`)) {
    const timer = setInterval(show, 500);
    try {
      end = await waitJob(at);
    } finally {
      clearInterval(timer);
    }
    show();
    // its watcher may have been killed before it saw all that the finish started: they share its process group
    // named, never ended on a guess: a number may belong to another program by now
    for (const until = Date.now() + 5000; ; await sleep(250)) {
      const left = survivors(readJson<Proc[]>(`${at}/seen.json`) ?? [], end.left, psTable());
      if (left?.length === 0) break;
      if (Date.now() < until) continue;
      say(`• of that finish still runs, or nobody can tell: process ${left?.join(', ') ?? 'unknown'}`);
      return null;
    }
  }
  const is = landed(t);
  if (is === null) return null;
  const lines = text().split('\n').filter((l) => l.trim() !== ''), bad = lines.filter((l) => /^(✗|✖|error:|fatal:)/.test(l));
  const why = end === null ? 'it was ended before it began' : end.how === 'ended' && end.code !== null ? (bad.length > 0 ? bad : lines).slice(-4).join('\n') || `exit ${end.code}` : `it was ended from outside (${end.why || end.how})`;
  const r: Result = { landed: is, code: end?.how === 'ended' ? end.code : null, why };
  closeSet(dir, t.set, is ? 'used' : `it did not land: ${why}`); // first: a kill between the two only looks again
  publish(`${at}/result.json`, r);
  return resultOf(at);
}

/** A killed finish leaves the worktree on its half merge. Back to the branch when nothing can be lost; '' = it is on it now, else what is there. */
export function putBack(t: Try, say: Say): string {
  if (!isDir(t.top) || chomp(git(t.top, ['branch', '--show-current']).stdout) !== '') return '';
  const own = `${t.top} is not on its branch: a finish was killed there`, by = `Look at it, then: git -C "${t.top}" checkout ${t.branch}`;
  const g = chomp(git(t.top, ['rev-parse', '--absolute-git-dir']).stdout);
  const half = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'].filter((x) => existsSync(`${g}/${x}`));
  const s = git(t.top, ['status', '--porcelain']);
  if (half.length > 0 || s.status !== 0 || s.stdout !== '') return `${own}, and it has ${half.length > 0 ? `a merge or rebase that is half done (git -C "${t.top}" merge --abort)` : `changes:\n${s.stdout}`}. ${by}`;
  if (tipOf(t.main, t.branch) !== t.commit) return `${own}, and '${t.branch}' has other commits since. ${by}`;
  let ref = '';
  try {
    ref = keepDetached(t.top, t.branch);
  } catch {
    return `${own}, and the commit it stands on could not be given a name. ${by}`;
  }
  if (git(t.top, ['checkout', '-q', t.branch]).status !== 0) return `${own}. ${by}`;
  say(`• the worktree is back on ${t.branch}${ref === '' ? '' : `; the half merge is kept as ${ref}`}`);
  return '';
}

/** what is left to tidy after the landing: the branch is still there, at the agreed commit */
export const untidy = (t: Try): boolean => tipOf(t.main, t.branch) === t.commit;
