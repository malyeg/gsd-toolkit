// One read-only queue for gsdt-list, gsdt-board and the browser. Only the
// flow engine can report a phase ready to land. Stage alone is not a gate.
import type { FlightSession, RepoStatus } from './commands/list.ts';
import { shellQuote } from './provider.ts';
import { ago, yourTurn } from './sessions.ts';
import { WIN } from './spawn.ts';

export type StatusRow = RepoStatus | { repo: string; path: string; error: string };
const labels = {
  question: 'Your turn', error: 'Cannot read', disputed: 'Disputed facts',
  ready: 'Ready to land', verify: 'Not marked done', worktree: 'Check worktree', check: 'Check session',
  resume: 'Resume', batch: 'Check batch', todos: 'Pending todos',
};
type Kind = keyof typeof labels;
const order = Object.keys(labels);
export type AttentionItem = {
  kind: Kind; label: string; repo: string; path: string; where: string; detail: string;
  phase?: string; worktree?: string; next?: string; session?: FlightSession; command?: string;
};

const active = (s: FlightSession): boolean => s.state === 'working' || s.state === 'background';
const unsafe = /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u;

const controlChars = new RegExp(unsafe, 'gu');
export const cleanLine = (s: string): string => s.replace(controlChars, ' ');

// Bash/zsh on Unix, PowerShell on Windows. Only the validated number and
// quoted main checkout ever enter a command. Never paste an agent's text.
function phaseCommand(path: string, phase: string, claimed: boolean, windows = WIN): string | undefined {
  if (!/^\d+(?:\.\d+)?$/.test(phase) || unsafe.test(path)) return undefined;
  // PowerShell recognizes typographic quotes as delimiters. For ambiguous
  // paths offer the path alone instead of a command.
  if (windows && /[\u2018-\u201b]/u.test(path)) return undefined;
  const arg = windows ? "'" + path.replaceAll("'", "''") + "'" : shellQuote(path);
  return (claimed ? 'gsdt-list --recover ' : 'gsdt-start -p ') + phase + ' --repo ' + arg;
}

export function resumeCommand(path: string, phase: string, windows = WIN): string | undefined {
  return phaseCommand(path, phase, false, windows);
}

export function attention(rows: StatusRow[]): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const row of rows) {
    const { repo, path } = row;
    type Place = Pick<AttentionItem, 'where' | 'phase' | 'worktree' | 'next'>;
    const add = (kind: Kind, detail: string, place: Place = { where: '' }, extra: Pick<AttentionItem, 'session' | 'command'> = {}): void => {
      items.push({ repo, path, kind, label: labels[kind], detail, ...place, ...extra });
    };
    if ('error' in row) {
      add('error', row.error);
      continue;
    }
    const occupied = (sessions: FlightSession[], place: Place, title = ''): boolean => {
      const questions = sessions.filter(yourTurn);
      for (const session of questions) add('question', session.last || 'Open the session to reply.', place, { session });
      if (questions.length || sessions.some(active)) return true;
      const unknown = sessions.find(s => s.state === 'unknown');
      if (!unknown) return false;
      add('check', (title ? title + ' · ' : '') + 'activity unconfirmed', place, { session: unknown });
      return true;
    };
    for (const p of row.phases) {
      const place = { where: 'phase ' + p.n, phase: p.n, worktree: p.worktree ?? undefined, next: p.next ?? undefined };
      const title = p.title + (p.next ? ' · next ' + p.next : '');
      if (occupied(p.sessions, place, title)) continue;
      if (p.worktree && p.next === 'done') add('ready', p.title + ' · review before finishing', place);
      else if (p.worktree && !p.next) {
        add('worktree', p.title + ' · flow step unavailable, check gsdt-flow-next', place, { session: p.sessions[0] });
      } else if (p.sessions.length) add('resume', title + ' · continue in the existing session', place, { session: p.sessions[0] });
      else if (!p.worktree && p.stage === 'verify') add('verify', p.title + ' · check verification and the roadmap', place);
      else if (p.worktree || (p.stage !== 'done' && (p.branch || p.stage !== '—'))) {
        // Recheck the live checkout before attaching, even from a cached board.
        add('resume', title, place, { command: phaseCommand(path, p.n, Boolean(p.worktree || p.branch)) });
      }
    }
    for (const batch of row.batches) {
      const place = { where: batch.branch, worktree: batch.worktree ?? undefined };
      if (!occupied(batch.sessions, place)) add('batch', 'Review the batch branch', place, { session: batch.sessions[0] });
    }
    for (const s of row.otherSessions) occupied([s], { where: s.where });
    if (row.disputed?.length) add('disputed', row.disputed.join(', ') + ' · check gsdt-domain status');
    if (row.todos.files) add('todos', row.todos.files + ' pending · /gsd-capture --list');
  }
  return items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)
    || (a.kind === 'question' ? (a.session?.since ?? 0) - (b.session?.since ?? 0) : 0));
}

export function renderAttention(items: AttentionItem[]): string {
  if (!items.length) return 'Nothing needs attention.\n';
  const lines: string[] = [];
  let last = '';
  for (const item of items) {
    if (item.kind !== last) {
      lines.push((last ? '\n' : '') + item.label);
      last = item.kind;
    }
    const s = item.session;
    const identity = s && [s.provider === 'codex' ? 'Codex' : 'Claude', s.title, ago(Date.now() - s.since)].filter(Boolean).join(' · ');
    lines.push('  ' + cleanLine([item.repo, item.where, identity, item.detail].filter(Boolean).join(' · ')));
    if (item.command) lines.push('    ' + item.command);
    else lines.push('    ' + cleanLine(item.worktree ?? item.path));
  }
  return lines.join('\n') + '\n';
}
