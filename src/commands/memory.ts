import { compareMemory } from '../memory-compare.ts';
import { writeMemory } from '../memory-write.ts';
import { recallMemory } from '../memory-recall.ts';
import { changes, gitText, indexMemory, initMemory, snapshot } from '../memory.ts';
import { inspectWorktrees } from '../memory-worktrees.ts';
import { memoryBaseline } from '../memory-baseline.ts';
import { inspectNativeMemory } from '../memory-native.ts';
import { err, out } from '../stdio.ts';

const help = `gsdt-memory — optional local tools for shared project memory

Usage: gsdt-memory COMMAND [--repo DIR] [--json]
  init            Create missing MEMORY.md and .planning/memory/
  index           List project, topic and phase notes with sizes and hashes
  check           Report oversized notes and repeated lines
  recall N|TOPIC  Show a bounded phase handoff or a named topic
  record N "decision"         Append one phase decision. Prefix durable ones with "project: ".
  promote N TOPIC [--apply]   Preview or copy durable decisions to a project topic
  import FILE.md TOPIC [--apply]   Preview or import one reviewed Markdown export
  snapshot        Save a numbered manifest in this worktree's Git directory
  changes [ID]    Compare notes with a snapshot (default latest)
  worktrees       Find possible overlapping edits across linked checkouts
  native          Inspect explicit Claude and Codex settings by scope
  baseline FILE.jsonl ...   Count recorded usage in named files (no repo needed)
  compare MANIFEST.json     Compare measured memory variants (no repo needed)

No model calls or changes to agent settings. Selective recall reminders are opt-in. Notes are never injected into steps.
Exit 0 for success, 1 for findings or changes, 2 for usage or read/write errors.
`;

export async function main(args: string[]): Promise<number> {
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    out(help);
    return 0;
  }
  const json = args.includes('--json');
  function report(value: unknown, lines: string[], findings = false) {
    out((json ? JSON.stringify(value) : lines.join('\n')) + '\n');
    return findings ? 1 : 0;
  }
  try {
    let repo: string | undefined;
    let apply = false;
    const positional: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      if (arg === '--json') continue;
      if (arg === '--apply') {
        if (apply) throw new Error('Pass --apply only once.');
        apply = true;
        continue;
      }
      if (arg === '--repo') {
        if (repo || !args[i + 1] || args[i + 1]!.startsWith('-')) throw new Error('Expected one --repo DIR.');
        repo = args[++i];
      } else if (arg.startsWith('-')) throw new Error('Unknown option ' + arg);
      else positional.push(arg);
    }
    const [command, ...rest] = positional;
    if (apply && command !== 'import' && command !== 'promote') throw new Error('--apply requires import or promote.');
    if (command === 'compare') {
      if (repo || rest.length !== 1) throw new Error('Expected one comparison manifest without --repo.');
      const { result, lines, findings } = await compareMemory(rest[0]!);
      return report(result, lines, findings);
    }
    if (command === 'baseline') {
      if (repo) throw new Error('Pass log paths directly to baseline without --repo.');
      const result = await memoryBaseline(rest);
      const { providers, ...stats } = result;
      const summary = (counters: Record<string, number>) => Object.entries(counters).map(([key, count]) => key + '=' + count).join(' ');
      return report(result, [summary(stats), ...Object.entries(providers).map(([name, totals]) => name + ' ' + summary(totals))]);
    }
    const root = gitText(repo ?? process.cwd(), 'rev-parse', '--show-toplevel');
    if (command === 'record' || command === 'promote' || command === 'import') {
      const { result, lines, findings } = writeMemory(root, command, rest, apply);
      return report(result, lines, findings);
    }
    if (command === 'recall') {
      const result = recallMemory(root, rest);
      return report(result, [result.text || 'No matching notes.']);
    }
    if (rest.length > (command === 'changes' ? 1 : 0)) throw new Error('Unexpected argument. See gsdt-memory --help.');
    switch (command) {
      case 'init': {
        const result = initMemory(root);
        return report(result, [result.created.length ? 'Created ' + result.created.join(', ') : 'Already initialized.']);
      }
      case 'index': {
        const { files } = indexMemory(root);
        return report({ files }, [files.length + ' memory files', ...files.map(f => [f.kind, f.path, f.bytes + '/' + f.limit + ' bytes', f.sha256].join('\t'))]);
      }
      case 'check': {
        const { oversized, duplicates } = indexMemory(root, true);
        return report({ oversized, duplicates }, [
          oversized.length + ' oversized files, ' + duplicates.length + ' repeated lines',
          ...oversized.map(f => f.path + ' ' + f.bytes + '/' + f.limit + ' bytes'),
          ...duplicates.map(group => group.map(f => f.path + ':' + f.line).join(' = ')),
        ], !!(oversized.length || duplicates.length));
      }
      case 'snapshot': {
        const result = snapshot(root);
        return report(result, ['Saved ' + result.id + ' (' + result.count + ' files)']);
      }
      case 'changes': {
        const result = changes(root, rest[0]);
        const lines = (['added', 'modified', 'deleted'] as const).flatMap(kind => result[kind].map(name => kind + ' ' + name));
        return report(result, ['Changes since ' + result.id, ...(lines.length ? lines : ['None'])], !!lines.length);
      }
      case 'worktrees': {
        const result = inspectWorktrees(root);
        const { worktrees, conflicts, unmerged } = result;
        return report(result, [
          worktrees.length + ' worktrees, ' + conflicts.length + ' possible overlaps, ' + unmerged.length + ' unresolved paths',
          ...conflicts.map(c => c.path + ' in ' + c.left + ' and ' + c.right),
          ...unmerged.map(c => 'Unmerged ' + c.path + ' in ' + c.worktree),
        ], !!(conflicts.length || unmerged.length));
      }
      case 'native': {
        const result = inspectNativeMemory(root);
        return report(result, [result.note, ...(['claude', 'codex'] as const).flatMap(provider =>
          result[provider].map(s => [provider, s.scope, s.setting, s.value ?? s.state].join('\t')))]);
      }
      default: throw new Error('Unknown command. See gsdt-memory --help.');
    }
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Memory command failed.';
    if (json) out(JSON.stringify({ error }) + '\n');
    else err('gsdt-memory: ' + error + '\n');
    return 2;
  }
}
