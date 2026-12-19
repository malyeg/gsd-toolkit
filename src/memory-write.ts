// Explicit memory writes. Keep phase handoffs in their worktree and copy only
// owner-selected material into the shared project index and topics.
import { randomUUID } from 'node:crypto';
import { chmodSync, closeSync, existsSync, linkSync, openSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { limits } from './memory.ts';
import { absoluteDirectory, bounded, markdownLines, note, parents, phasePath, readMarkdown, topicPath, type Note } from './memory-files.ts';

const lineLimit = 512;
type Edit = { name: string; before: Note | undefined; after: string; limit: number };

function decision(value: string) {
  const text = value.trim();
  if (!text || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value) || /<!--|-->|^(?:`{3,}|~{3,})/.test(text) || /^project:\s*$/.test(text)) {
    throw new Error('Expected one non-empty, printable decision on a single line.');
  }
  bounded(value, lineLimit, 'Decision');
  if (text.startsWith('project:') && !text.startsWith('project: ')) throw new Error('Write durable decisions with a space after project:.');
  return text;
}

function uniqueBullets(text: string, entries: string[]) {
  const seen = new Set(markdownLines(text).flatMap(line => /^[-*+] (.+)$/.test(line) ? [line.slice(2).trim()] : []));
  return entries.filter(entry => {
    const key = entry.trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function appendBullets(text: string, entries: string[]) {
  if (!entries.length) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const needsBreak = text.length > 0 && !text.endsWith('\n');
  return text + (needsBreak ? eol : '') + entries.map(entry => '- ' + entry + eol).join('');
}

function targetEdit(root: string, name: string, topic: string): Edit {
  const before = note(root, 'MEMORY.md', limits.project);
  const text = before?.text ?? '# Project memory\n\n## Topics\n';
  const existing = markdownLines(text).some(line => line.includes('](' + name + ')'));
  const after = existing ? text : appendBullets(text, ['[' + topic + '](' + name + ')']);
  return { name: 'MEMORY.md', before, after, limit: limits.project };
}

function save(root: string, edit: Edit) {
  const { name, before, after, limit } = edit;
  const verify = () => {
    if (note(root, name, limit)?.text !== before?.text) throw new Error('Memory changed before writing ' + name);
  };
  verify();
  parents(root, name, true);
  const dest = path.join(root, name);
  const temp = path.join(path.dirname(dest), '.gsdt-memory-' + randomUUID());
  const fd = openSync(temp, 'wx', before?.mode ?? 0o666);
  try {
    try {
      writeFileSync(fd, after, 'utf8');
    } finally { closeSync(fd); }
    if (before) chmodSync(temp, before.mode);
    verify();
    if (before) renameSync(temp, dest);
    else linkSync(temp, dest); // Creation must fail if another writer added the file.
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

export function writeMemory(root: string, command: 'record' | 'promote' | 'import', args: string[], apply: boolean) {
  if (args.length !== 2) throw new Error('Expected two arguments. See gsdt-memory --help.');
  const [first, second] = args as [string, string];
  root = path.resolve(root);
  if (!absoluteDirectory(root)) throw new Error('Missing repository directory.');
  const edits: Edit[] = [];
  if (command === 'record') {
    const entry = decision(second);
    const { name, prefix } = phasePath(root, first);
    const before = note(root, name, limits.phase);
    const text = before?.text ?? '# Phase ' + prefix + ' memory\n\n';
    edits.push({ name, before, after: appendBullets(text, uniqueBullets(text, [entry])), limit: limits.phase });
  } else {
    const name = topicPath(second);
    const before = note(root, name, limits.topic);
    if (command === 'promote') {
      const phase = phasePath(root, first);
      const source = note(root, phase.name, limits.phase);
      if (!source) throw new Error('No phase memory at ' + phase.name);
      const entries = markdownLines(source.text).flatMap(line => /^- project: /.test(line) ? [decision(line.slice('- project: '.length))] : []);
      if (entries.length) {
        const text = before?.text ?? '# ' + second + '\n\n';
        edits.push({ name, before, after: appendBullets(text, uniqueBullets(text, entries)), limit: limits.topic });
        edits.push(targetEdit(root, name, second));
      }
    } else {
      const source = path.resolve(first);
      if (!/\.md$/i.test(source) || !absoluteDirectory(path.dirname(source))) throw new Error('Expected an explicit Markdown export file.');
      const exported = readMarkdown(source, limits.topic, 'the export');
      if (!exported?.text.trim()) throw new Error('Expected a non-empty Markdown export file.');
      if (before && before.text !== exported.text) throw new Error('Topic already exists with different content.');
      edits.push({ name, before, after: exported.text, limit: limits.topic });
      edits.push(targetEdit(root, name, second));
    }
  }
  for (const edit of edits) bounded(edit.after, edit.limit, edit.name);
  const changes = edits.filter(edit => edit.before?.text !== edit.after);
  const applied = command === 'record' || apply;
  if (applied) for (const edit of changes) save(root, edit);
  const summary = changes.map(edit => ({ path: edit.name, beforeBytes: Buffer.byteLength(edit.before?.text ?? ''), afterBytes: Buffer.byteLength(edit.after) }));
  return {
    result: { command, applied, changes: summary },
    lines: summary.length ? summary.map(change => (applied ? 'Updated ' : 'Would update ') + change.path + ' (' + change.beforeBytes + ' → ' + change.afterBytes + ' bytes)') : ['No changes.'],
    findings: false,
  };
}
