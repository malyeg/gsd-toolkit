// Recovery is a read-only handoff. Only the real worktree's guarded flow
// checkpoint can identify a step. A roadmap stage is not sufficient evidence.
import { resumeCommand } from './attention.ts';
import { git, isPrHelperBranch } from './common.ts';
import { flowNext } from './commands/flow-next.ts';
import type { FlightSession, RepoStatus } from './commands/list.ts';
import { yourTurn } from './sessions.ts';

export const phaseKey = (n: string): string => n.replace(/^0+(?=\d)/, '');

export function phaseBranches(branches: string[], n: string): string[] {
  return branches.filter(b => {
    const id = /^phase-(\d+(?:\.\d+)?)-/.exec(b)?.[1];
    return id && phaseKey(id) === phaseKey(n) && !isPrHelperBranch(b, branches);
  });
}

type Checkpoint = { plans: number; summaries: number; lastPhaseCommit: string | null };
type Recovery = {
  phase: string; title: string; worktree: string | null; sessions: FlightSession[];
  status: 'blocked' | 'busy' | 'reply' | 'inspect' | 'continue' | 'resume' | 'done';
  detail: string; command?: string; checkpoint?: Checkpoint; step?: string; stop?: string;
  warnings?: string;
};

export function recoverPhase(main: string, p: RepoStatus['phases'][number], branches: string[]): Recovery {
  const { n: phase, title, worktree, sessions } = p;
  const base = { phase, title, worktree, sessions };
  const blocked = (detail: string): Recovery => ({ ...base, status: 'blocked', detail });
  if (phaseBranches(branches, phase).length > 1) return blocked('Multiple phase branches. Check git worktree list before continuing.');
  if (!worktree) return blocked('No matching attached worktree. Check git worktree list and the phase branch.');
  const location = git(worktree, ['symbolic-ref', '--short', 'HEAD']);
  if (location.status || location.stdout.trim() !== p.branch || main === worktree) {
    return blocked('Cannot verify the phase checkout. Check git worktree list.');
  }
  // gsdt-start matches the literal branch prefix, including any leading zeroes.
  const branchPhase = p.branch.split('-')[1]!;
  const flow = flowNext([branchPhase, '--checkpoint', '--json'], { ...process.env, PWD: worktree, GSD_SKIP_GUARD: '0' }, worktree);
  if (flow.rc !== 0) return blocked(flow.stderr.trim() || 'Flow check failed.');
  let current;
  try {
    current = JSON.parse(flow.stdout);
  } catch {
    return blocked('Could not read the flow checkpoint.');
  }
  if (!current?.checkpoint || !current.step) return blocked('No flow checkpoint.');
  const { checkpoint, step, stop } = current;
  const report = { ...base, checkpoint, step, stop, warnings: flow.stderr.trim() || undefined };
  const question = sessions.find(yourTurn);
  if (question) return { ...report, status: 'reply', detail: question.last || 'Reply in the existing session.' };
  if (sessions.some(s => s.state === 'working' || s.state === 'background')) {
    return { ...report, status: 'busy', detail: 'A writer is active. Check its session.' };
  }
  if (sessions.some(s => s.state === 'unknown')) {
    return { ...report, status: 'inspect', detail: 'Confirm session activity before resuming.' };
  }
  const changes = git(worktree, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=normal']);
  if (changes.status || changes.stdout) {
    return { ...report, status: 'inspect', detail: changes.status ? 'Cannot check local edits.' : 'Inspect uncommitted work with git status before continuing.' };
  }
  if (step === 'done') return { ...report, status: 'done', detail: 'Review before finishing. Owner approval required.' };
  if (sessions.length) return { ...report, status: 'continue', detail: 'Continue in the existing session.' };
  return { ...report, status: 'resume', detail: 'Check for writers missed by hooks before attaching.', command: resumeCommand(main, branchPhase) };
}

export function renderRecovery(r: Recovery): string {
  const c = r.checkpoint;
  const lines = [
    `Phase ${r.phase} · ${r.title} · ${r.status}`, r.worktree,
    c && `${c.summaries}/${c.plans} plans · next ${r.step}`, c?.lastPhaseCommit,
    ...r.sessions.map(s => [s.provider, s.title, s.state].filter(Boolean).join(' · ')),
    r.stop, r.warnings, r.detail, r.command,
  ];
  return lines.filter((s): s is string => Boolean(s))
    .map(s => s.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/gu, ' ')).join('\n') + '\n';
}
