// Shared read-only scan for the CLI, phase finish and milestone hooks.
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { cleanLine } from './attention.ts';
import { git } from './common.ts';
import { analyzeMarkdown } from './compact-markdown.ts';
import { digest, evidence } from './compact-review.ts';
import { PLANNING_READ_FILES, planningSize } from './context.ts';

export const tokens = (bytes: number) => Math.ceil(bytes / 4);
const excluded = /(^|\/)(node_modules|dist|vendor|\.git|coverage|build)\//;
export function priority(p: string) {
  if (/(^|\/)(AGENTS|CLAUDE)\.md$/i.test(p)) return 0;
  if (PLANNING_READ_FILES.some(f => p === '.planning/' + f)) return 1;
  if (p.startsWith('.planning/')) return 2;
  if (/(^|\/)skills\//.test(p)) return 3;
  return 4;
}

export function inventory(root: string, target: string, all: boolean) {
  const list = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ':(icase)*.md']);
  if (list.status) throw new Error(list.stderr || 'Cannot list Markdown files');
  const files: string[] = [];
  for (const p of new Set(list.stdout.split('\0').filter(Boolean))) {
    if (target && p !== target && !p.startsWith(target + '/')) continue;
    if (!target && (excluded.test(p) || (!all && (priority(p) > 3 || p.startsWith('.planning/milestones/'))))) continue;
    const absolute = path.join(root, p);
    if (lstatSync(absolute, {throwIfNoEntry: false})?.isFile() && realpathSync(absolute) === absolute) files.push(p);
  }
  if (target && !files.length) throw new Error('No eligible Markdown in ' + target);
  return files.sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
}

function resolveLink(source: string, link: string) {
  if (/^(?:[a-z][\w+.-]*:|\/|\\)/i.test(link)) return;
  let file: string;
  try { file = decodeURIComponent(link.split(/[?#]/)[0]!); } catch { return; }
  if (!/\.md$/i.test(file) || /[\\:\0]/.test(file)) return;
  const resolved = path.posix.join(path.posix.dirname(source), file);
  if (!resolved.startsWith('../')) return resolved;
}

export function scan(root: string, paths: string[], deep: boolean) {
  const missing: {location: string; target: string}[] = [];
  const inbound = new Set<string>();
  const unused: string[] = [];
  const groups = new Map<string, {bytes: number; locations: string[]}>();
  const files = paths.map(p => {
    const data = readFileSync(path.join(root, p));
    const text = data.toString('utf8');
    const md = analyzeMarkdown(text);
    const links = new Set<string>();
    for (const {line, target} of md.links) {
      const linked = resolveLink(p, target);
      if (!linked) continue;
      if (!statSync(path.join(root, linked), {throwIfNoEntry: false})?.isFile()) {
        missing.push({location: p + ':' + line, target: linked});
      } else {
        links.add(linked);
        if (linked !== p) inbound.add(linked);
      }
    }
    for (const {line} of md.unused) unused.push(p + ':' + line);
    for (const {text, line} of md.paragraphs) {
      if (text.length < 32) continue;
      const key = (deep ? '' : p + '\0') + text;
      const group = groups.get(key) ?? {bytes: Buffer.byteLength(text), locations: []};
      group.locations.push(p + ':' + line);
      groups.set(key, group);
    }
    return {path: p, bytes: data.length, tokens: tokens(data.length), hash: digest(data), ...evidence(text, md.protectedLines), links: [...links]};
  });
  const bytes = files.reduce((n, f) => n + f.bytes, 0);
  const duplicates = [...groups.values()].filter(g => g.locations.length > 1);
  const duplicateBytes = duplicates.reduce((n, g) => n + g.bytes * (g.locations.length - 1), 0);
  const unlinked = paths.filter(p => priority(p) === 4 && !/(^|\/)(README|CHANGELOG|CONTRIBUTING|LICENSE|SKILL)\.md$/i.test(p) && !inbound.has(p));
  return {files, bytes, tokens: tokens(bytes), duplicates, duplicateBytes, unused, missing, unlinked};
}

export function recommendations(data: ReturnType<typeof scan>) {
  const lines: string[] = [];
  const count = (n: number, item: string) => n + ' ' + item + (n === 1 ? '' : 's');
  const missing = data.missing[0];
  if (missing) {
    const {location, target} = missing;
    const action = 'Fix ' + count(data.missing.length, 'broken link')
      + (data.missing.length === 1 ? ' at ' : ', starting at ') + location;
    // A repo-relative link in a nested file can repeat the source directory.
    const dir = path.posix.dirname(location);
    const candidate = target.slice(dir.length + 1);
    if (target.startsWith(dir + '/') && data.files.some(f => f.path === candidate)) {
      lines.push(action, '  Try ' + path.posix.relative(dir, candidate));
    } else {
      lines.push(action + ' → ' + target);
    }
  }
  const repeated = data.duplicates[0];
  if (repeated) {
    lines.push('Review ' + count(data.duplicates.length, 'repeated passage') + ' (~' + tokens(data.duplicateBytes)
      + ' tokens) starting at ' + repeated.locations.slice(0, 2).join(' and '));
  }
  if (data.unused.length) lines.push('Check ' + count(data.unused.length, 'possibly unused definition') + ' starting at ' + data.unused[0]);
  if (data.unlinked.length) lines.push('Check readers of ' + count(data.unlinked.length, 'unlinked file') + ' in scope, starting with ' + data.unlinked[0]);
  return lines.map(cleanLine);
}

// Keep automatic checks advisory. Never read or write a review baseline here.
export function automaticAudit(repo: string, stage: 'finish' | 'milestone'): string {
  const deep = stage === 'milestone';
  const command = deep ? 'gsdt-compact --deep' : 'gsdt-compact';
  const title = command + ' before ' + stage;
  try {
    const root = realpathSync(repo);
    const data = scan(root, inventory(root, '', false), deep);
    const lines = recommendations(data);
    const size = planningSize(root);
    if (size.big.length) {
      lines.push('Review ' + size.big.map(f => f.rel).join(', ') + ' over ' + size.limit + ' KiB');
    }
    // A clean milestone result tells the agent the hook already ran.
    if (!lines.length) return deep ? title + ' (read-only) — no findings.\n' : '';
    return [title + ' (read-only)', ...lines, 'Full report   ' + command + ' --verbose', ''].join('\n');
  } catch {
    return '⚠ ' + title + ' could not complete. Retry with ' + command + ' --audit.\n';
  }
}
