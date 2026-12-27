// full-run.ts — full test runs are counted (docs/plan-full-runs.md): on the same code the second needs a reason,
// the third the owner's typed yes. Behind the user hook `gsdt-worktree-guard --global --full-run`.
import { readFileSync } from 'node:fs';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The lines of a session's record that hold one of `marks`; null = it cannot be read. */
function recordLines(file: string, ...marks: string[]): Obj[] | null {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  return text.split('\n').filter((l) => marks.some((m) => l.includes(m))).flatMap((l) => {
    try {
      return [obj(JSON.parse(l))];
    } catch {
      return []; // half written, or not ours
    }
  });
}

export const YES = 'full run ok';

/**
 * The owner's yes in Claude's record, later than `after` (ms): its time, '' = none. Told by its source, never by the
 * words alone: another session, a helper, a task's news or a program can write the same words. `human` with no
 * promptSource is a first prompt that a program gave.
 */
export function ownerYes(file: string, after: number): string {
  for (const l of recordLines(file, YES) ?? []) {
    const time = str(l.timestamp);
    if (l.isSidechain === true || !(Date.parse(time) > after)) continue;
    const a = obj(l.attachment);
    const typed = l.type === 'user' && obj(l.origin).kind === 'human' && (l.promptSource === 'typed' || l.promptSource === 'queued');
    const waited = l.type === 'attachment' && a.type === 'queued_command' && obj(a.origin).kind === 'human';
    const c = typed ? obj(l.message).content : waited ? a.prompt : '';
    const text = Array.isArray(c) && c.length === 1 && obj(c[0]).type === 'text' ? obj(c[0]).text : c;
    if (str(text).trim() === YES) return time;
  }
  return '';
}
