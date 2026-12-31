// src/compactions.ts — how often Claude compacted a session (its context was full and was replaced by a short summary), from the session's own log.
// A reader that must hold all plans at once no longer does after it, so its "they fit" counts for nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** where Claude keeps its settings and the records of its sessions */
export const claudeHome = (): string => process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude');
/** null = not known: no log found, none that can be read, or nothing in it. Never the same as 0. */
export function compactions(session: string, home = claudeHome()): number | null {
  if (!/^[A-Za-z0-9_-]+$/.test(session)) return null;
  let dirs: string[];
  try { dirs = readdirSync(path.join(home, 'projects')); } catch { return null; }
  for (const d of dirs) {
    let text: string;
    try { text = readFileSync(path.join(home, 'projects', d, `${session}.jsonl`), 'utf8'); } catch { continue; }
    let read = 0, n = 0;
    for (const l of text.split('\n')) {
      try {
        const x = JSON.parse(l) as { subtype?: unknown } | null;
        read++;
        if (x?.subtype === 'compact_boundary') n++;
      } catch { /* an empty line, or one cut off by a stop */ }
    }
    return read === 0 ? null : n;
  }
  return null;
}
