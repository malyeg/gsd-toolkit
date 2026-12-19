// Shared path and text validation for explicit memory reads and writes.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { phaseDir } from './common.ts';
import { gitTextRaw } from './memory.ts';

export type Note = { text: string; mode: number };

function directory(dir: string, create = false) {
  const info = lstatSync(dir, { throwIfNoEntry: false });
  if (info) {
    if (!info.isDirectory()) throw new Error('Unsafe directory or symlink.');
    return true;
  }
  if (create) mkdirSync(dir);
  return create;
}

export function absoluteDirectory(dir: string): boolean {
  const parent = path.dirname(dir);
  if (parent !== dir && !absoluteDirectory(parent)) return false;
  return directory(dir);
}

export function parents(root: string, name: string, create = false) {
  if (!absoluteDirectory(root)) throw new Error('Missing repository directory.');
  if (/[\\:\x00-\x1f]/.test(name) || name.split('/').some(part => !part || /[. ]$/.test(part) || /^\.git$/i.test(part))) {
    throw new Error('Unsafe memory path.');
  }
  let dir = root;
  for (const part of name.split('/').slice(0, -1)) {
    dir = path.join(dir, part);
    if (!directory(dir, create)) return false;
    if (existsSync(path.join(dir, '.git'))) throw new Error('Nested checkout in memory path.');
  }
  return true;
}

export function bounded(text: string, limit: number, label: string) {
  if (Buffer.byteLength(text) > limit) throw new Error(label + ' exceeds the ' + limit + ' byte limit.');
}

export function readMarkdown(file: string, limit: number, label: string): Note | undefined {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return undefined;
  if (!info.isFile() || info.nlink !== 1) throw new Error('Expected a regular file without symlinks or hard links at ' + label);
  if (info.size > limit) throw new Error(label + ' exceeds the ' + limit + ' byte limit.');
  const data = readFileSync(file);
  const text = data.toString('utf8');
  if (data.includes(0) || !Buffer.from(text).equals(data)) throw new Error('Expected UTF-8 Markdown at ' + label);
  bounded(text, limit, label);
  if (/^(?:<{7,}|>{7,}|\|{7,})(?:[ \t]|$)/m.test(text)) throw new Error('Unresolved conflict markers at ' + label);
  return { text, mode: info.mode & 0o777 };
}

function checkIndex(root: string, name: string) {
  const rows = gitTextRaw(root, '--literal-pathspecs', 'ls-files', '-t', '--stage', '-z', '--', name).split('\0');
  if (rows.some(row => row.startsWith('M '))) throw new Error('Unmerged memory path ' + name);
  if (rows.some(row => row.startsWith('S '))) throw new Error('Skipped memory path in sparse checkout ' + name);
  if (rows.some(row => /^[A-Z] 120000 /.test(row))) throw new Error('Tracked symlink at ' + name);
}

export function note(root: string, name: string, limit: number) {
  checkIndex(root, name);
  return parents(root, name) ? readMarkdown(path.join(root, name), limit, name) : undefined;
}

export function phasePath(root: string, number: string): { name: string; prefix: string } {
  if (!/^\d+(?:\.\d+)?$/.test(number) || !Number.isSafeInteger(Number(number.split('.')[0]))) {
    throw new Error('Expected a numeric phase.');
  }
  if (!parents(root, '.planning/phases/placeholder')) throw new Error('Missing phase directory.');
  const candidates = readdirSync(path.join(root, '.planning/phases')).filter(name => {
    const match = /^(\d+(?:\.\d+)?)-/.exec(name);
    return match && match[1]!.replace(/^0+(?=\d)/, '') === number.replace(/^0+(?=\d)/, '');
  });
  if (candidates.length > 1) throw new Error('Ambiguous phase directory.');
  if (!candidates.length || !directory(path.join(root, '.planning/phases', candidates[0]!))) throw new Error('Missing phase directory.');
  const found = phaseDir(root, 'phase-' + number + '-memory');
  if (!found) throw new Error('Missing phase directory.');
  return { name: '.planning/phases/' + path.basename(found.pd) + '/' + found.p + '-MEMORY.md', prefix: found.p };
}

export function topicPath(topic: string) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(topic) || topic.length > 64 || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(topic)) {
    throw new Error('Expected a safe lowercase topic name of up to 64 characters, such as build-tools.');
  }
  return '.planning/memory/' + topic + '.md';
}

// Only top-level bullets count as explicit decisions. Fences, frontmatter and
// comments can contain examples and should never be treated as promotion marks.
export function markdownLines(text: string) {
  const lines: string[] = [];
  let frontmatter = false, comment = false, fence = '';
  for (const [i, line] of text.split(/\r\n|\n/).entries()) {
    if (i === 0 && line.replace(/^\uFEFF/, '').trim() === '---') { frontmatter = true; continue; }
    if (frontmatter) {
      if (/^(?:---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      continue;
    }
    const marker = /^ {0,3}(?:[-*+] )?(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    if (fence) {
      if (marker.startsWith(fence) && line.trim() === marker) fence = '';
      continue;
    }
    if (!comment && marker) { fence = marker; continue; }
    const comments = line.match(/<!--|-->/g) ?? [];
    if (comment || comments.length) {
      for (const m of comments) comment = m === '<!--';
      continue;
    }
    lines.push(line);
  }
  if (frontmatter || comment || fence) throw new Error('Close the open Markdown block before writing memory.');
  return lines;
}
