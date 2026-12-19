// Explicit recall. Step reminders never read notes or persist session state.
import path from 'node:path';
import { confGet, git } from './common.ts';
import { limits } from './memory.ts';
import { markdownLines, note, phasePath, topicPath } from './memory-files.ts';

const builders = new Set(['study', 'draft', 'stack', 'discuss', 'keep', 'stack-context',
  'design-system', 'layout', 'ui-phase', 'plan', 'replan', 'execute', 'gaps', 'done']);
const maxBytes = 1024;
const notice = 'More notes omitted. Review the source files or run gsdt-memory check.';

// Keep prose and top-level decisions, ignoring examples and hidden metadata.
function entries(text: string) {
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(text)) throw new Error('Control characters in memory.');
  return markdownLines(text).filter(line => !/^(?: {4}|\t)/.test(line))
    .map(line => line.trim()).filter(line => line && !/^(?:#|---|>)/.test(line))
    .map(line => line.replace(/^(?:[-+*]|\d+\.)\s+/, ''));
}

export function recallMemory(root: string, args: string[]) {
  if (args.length !== 1 || !args[0]) throw new Error('Expected one phase number or topic slug.');
  root = path.resolve(root);
  const target = args[0];
  const selected = new Set<string>();
  const facts = new Set<string>();
  const output: string[] = [];
  let omitted = false;
  let durable = false;
  let bytes = 0;
  function include(label: string, text: string) {
    for (const row of entries(text).reverse()) {
      const decision = row.replace(/^project:\s+/, '');
      if (facts.has(decision)) continue;
      facts.add(decision);
      const line = '- ' + label + ' — ' + decision;
      const size = Buffer.byteLength(line) + 1;
      if (bytes + size > maxBytes - Buffer.byteLength(notice) - 1) { omitted = true; continue; }
      output.push(line);
      bytes += size;
    }
  }
  if (/^\d/.test(target)) {
    const n = target;
    const phase = phasePath(root, n);
    const text = note(root, phase.name, limits.phase)?.text ?? '';
    durable = markdownLines(text).some(line => /^- project: \S/.test(line));
    include('Phase ' + n, text);
    // Match complete words from the phase slug, never the entire index.
    const keys = new Set([...path.basename(path.dirname(phase.name)).toLowerCase().split('-').slice(1), 'all'].filter(Boolean));
    const links = entries(note(root, 'MEMORY.md', limits.project)?.text ?? '');
    for (const line of links) {
      const link = /^\[([^\]]+)\]\(\.planning\/memory\/([a-z][a-z0-9-]*)\.md\)/.exec(line);
      if (!link) continue;
      const words = (link[1] + ' ' + link[2]).toLowerCase().split(/[^a-z0-9]+/);
      if (keys.has(link[2]!) || words.some(word => word !== 'all' && keys.has(word))) selected.add(link[2]!);
    }
  } else selected.add(target);
  for (const name of selected) {
    const value = note(root, topicPath(name), limits.topic)?.text;
    if (value === undefined) throw new Error('Requested memory topic is missing.');
    include(name, value);
  }
  if (omitted) output.push(notice);
  const text = output.join('\n');
  return {text, bytes: Buffer.byteLength(text), omitted, durable};
}

export function stepMemory(step: string): string {
  if (!builders.has(step) || process.env.GSD_MEMORY_ROLE === 'reviewer') return '';
  const override = process.env.GSD_MEMORY_MODE;
  if (override !== undefined && override !== 'selective') return '';
  const top = git('.', ['rev-parse', '--show-toplevel']);
  if (top.status !== 0) return '';
  const root = path.resolve(top.stdout.trimEnd());
  if ((override ?? confGet(root, 'experimental_memory')) !== 'selective') return '';
  const branch = git(root, ['branch', '--show-current']);
  const n = branch.status === 0 && /^phase-(\d+(?:\.\d+)?)-/.exec(branch.stdout)?.[1];
  return n ? '\nFor shared context on demand, run gsdt-memory recall ' + n + '.\n' : '';
}
