// Mechanical scan and explicit recovery for the gsdt-compact skill.
import { cleanLine } from '../attention.ts';
import { recovery } from '../compact-recovery.ts';
import { digest, evidence, review } from '../compact-review.ts';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { analyzeMarkdown } from '../compact-markdown.ts';
import { chomp, git } from '../common.ts';
import { PLANNING_READ_FILES } from '../context.ts';
import { err, out } from '../stdio.ts';

const help = `gsdt-compact — inspect Markdown in a Git checkout
Usage: gsdt-compact [--audit] [--all | PATH] [--deep] [--verbose | --json]
  gsdt-compact --history [--json]       list local runs
  gsdt-compact --prepare PLAN [--json]  save originals before approved edits
  gsdt-compact --complete ID [--json]   verify approved file hashes
  gsdt-compact --rollback ID [--json]   restore originals unless edits conflict
PLAN is a JSON array of {path, before, after}. Use repo-relative Markdown
paths and SHA-256 hex hashes of exact bytes, or null for an absent file.
Recovery actions stand alone. Backups remain in the worktree Git directory.
  --verbose        list every file and finding instead of the summary table
  --full           review all files even if unchanged
  --changes        short result for a verified repeat (--audit --json only)
  --compare FILE   compare with an earlier --json report from this scope
  --record HASH    explicitly save reviewed snapshot metadata under Git
                   (use the snapshot from --json, never with --audit)
Default: agent instructions, active planning files and skills. Paths are
relative to your current directory. --all includes other project Markdown.
--deep groups repeated prose across documents. Tokens are estimated at
4 bytes each. For edits use the gsdt-compact agent skill with --apply or --auto.
`;
const tokens = (bytes: number) => Math.ceil(bytes / 4);
const excluded = /(^|\/)(node_modules|dist|vendor|\.git|coverage|build)\//;
function priority(p: string) {
  if (/(^|\/)(AGENTS|CLAUDE)\.md$/i.test(p)) return 0;
  if (PLANNING_READ_FILES.some(f => p === '.planning/' + f)) return 1;
  if (p.startsWith('.planning/')) return 2;
  if (/(^|\/)skills\//.test(p)) return 3;
  return 4;
}

function inventory(root: string, target: string, all: boolean) {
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

function scan(root: string, paths: string[], deep: boolean) {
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

type Report = ReturnType<typeof scan> & ReturnType<typeof review>;

function renderDetails(data: Report) {
  const selected = new Set(data.review);
  return [
    data.files.length + ' Markdown files, ' + data.bytes + ' bytes (~' + data.tokens + ' tokens)',
    data.review.length + ' to review (*), ' + data.removed.length + ' removed since last review',
    ...data.files.map(f => (selected.has(f.path) ? '* ' : '  ') + f.path + '  ' + f.bytes + ' bytes (~' + f.tokens + ' tokens)'),
    ...(data.comparison?.archived.map(f => 'Archived unchanged  ' + f.from + ' → ' + f.to) ?? []),
    ...(data.comparison ? ['Saved ' + data.comparison.savedBytes + ' bytes (~' + data.comparison.savedTokens + ' tokens)', ...data.comparison.issues] : []),
    'Repeated prose (~' + tokens(data.duplicateBytes) + ' tokens, review before removing)',
    ...data.duplicates.map(g => '  ' + g.locations.join(' = ')),
    ...data.unused.map(p => 'Possibly unused definition  ' + p),
    ...data.missing.map(m => 'Missing Markdown target  ' + m.location + ' → ' + m.target),
    ...data.unlinked.map(p => 'No inbound Markdown link in scope  ' + p),
  ].join('\n') + '\n';
}

function summaryTable(data: Report) {
  const selected = new Set(data.review);
  const groups = ['Instructions', 'Core planning', 'Other planning', 'Skills', 'Other Markdown']
    .map(label => ({label, files: 0, review: 0, bytes: 0}));
  for (const file of data.files) {
    const group = groups[priority(file.path)]!;
    group.files++;
    if (selected.has(file.path)) group.review++;
    group.bytes += file.bytes;
  }
  const row = (label: string, files: string, review: string, bytes: string, estimate: string) =>
    [label.padEnd(14), files.padStart(6), review.padStart(9), bytes.padStart(10), estimate.padStart(9)].join('  ');
  const lines = [row('Scope', 'Files', 'To review', 'Bytes', '~Tokens')];
  for (const g of groups) {
    if (g.files) lines.push(row(g.label, String(g.files), String(g.review), String(g.bytes), String(tokens(g.bytes))));
  }
  lines.push(row('Total', String(data.files.length), String(data.review.length), String(data.bytes), String(data.tokens)));
  return lines;
}

function recommendations(data: Report) {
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

function renderSummary(data: Report, input: string | undefined, args: string[]) {
  const lines = data.files.length ? summaryTable(data) : [];
  if (data.removed.length) lines.push(data.removed.length + ' removed since last review');
  if (!data.files.length) {
    lines.push('No Markdown files in scope.' + (input || args.includes('--all') ? '' : ' Try gsdt-compact --all'));
    return lines.join('\n') + '\n';
  }

  const actions = recommendations(data);
  lines.push('', ...(actions.length ? actions : ['No findings in this scan.']));
  const flags = ['--all', '--deep', '--full'].filter(flag => args.includes(flag));
  if (input) {
    // Only print commands with a single, safely quoted path argument.
    if (input !== cleanLine(input) || (process.platform === 'win32' && /[\u2018-\u201b]/.test(input))) {
      return lines.join('\n') + '\nRerun with --verbose for details.\n';
    }
    flags.unshift("'" + input.replaceAll("'", process.platform === 'win32' ? "''" : "'\\''") + "'");
  }
  const command = ['gsdt-compact', ...flags].join(' ');
  if (actions.length) {
    lines.push('', 'Propose edits for approval', '  Codex   $' + command + ' --apply', '  Claude  /' + command + ' --apply');
  }
  lines.push('Terminal');
  if (data.files.length > 1 && !data.duplicates.length && !args.includes('--deep')) {
    lines.push('  Cross-file repeats   ' + command + ' --deep');
  }
  lines.push('  Full report          ' + command + ' --verbose');
  return lines.join('\n') + '\n';
}

export function main(args: string[]) {
  if (args.includes('--help') || args.includes('-h')) { out(help); return 0; }
  try {
    const result = git('.', ['rev-parse', '--show-toplevel']);
    if (result.status) throw new Error('Run inside a Git checkout.');
    const root = realpathSync(chomp(result.stdout));
    const flags = args.filter(a => a !== '--json');
    const [action, value] = flags;
    if (action && ['--history', '--prepare', '--complete', '--rollback'].includes(action)) {
      if (flags.length !== (action === '--history' ? 1 : 2) || value?.startsWith('-')) throw new Error(help);
      const report = recovery(root, action, value ?? '');
      const runs = Array.isArray(report) ? report : [report];
      const summary = runs.map(r => [r.id, r.status, r.created, r.files.length + ' files'].join('  ')).join('\n');
      out((args.includes('--json') ? JSON.stringify(report) : summary || 'No saved runs.') + '\n');
      return 0;
    }
    const options = new Set(['--audit', '--all', '--deep', '--json', '--full', '--changes', '--verbose']);
    const inputs: string[] = [];
    let record, compare;
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!;
      if (a === '--record' || a === '--compare') {
        const value = args[++i];
        if (!value || value.startsWith('-')) throw new Error('Missing argument for ' + a);
        if (a === '--record') record = value;
        else compare = value;
      } else if (!options.has(a)) inputs.push(a);
    }
    if (record && (args.includes('--audit') || compare)) throw new Error('Record a verified snapshot separately');
    if (args.includes('--verbose') && args.includes('--json')) throw new Error('Choose --verbose or --json');
    const changes = args.includes('--changes');
    if (changes && (!args.includes('--audit') || !args.includes('--json') || compare || record)) {
      throw new Error('--changes requires --audit --json and cannot compare or record');
    }
    const all = args.includes('--all');
    if (inputs.length > 1 || inputs[0]?.startsWith('-') || (all && inputs.length)) throw new Error(help);
    const target = inputs[0] ? path.relative(root, path.resolve(inputs[0])).split(path.sep).join('/') : '';
    if (target === '..' || target.startsWith('../') || path.isAbsolute(target)) throw new Error('Target must be inside the checkout');
    const deep = args.includes('--deep');
    const wide = all || inputs.length > 0;
    const scanned = scan(root, inventory(root, target, wide), deep);
    const data = {...scanned, ...review(root, target || (wide ? '.' : ''), deep, scanned,
      {full: args.includes('--full'), record, compare, changes})};
    if (data.unchanged) {
      out(JSON.stringify({unchanged: true, fileCount: data.files.length, review: [], removed: []}) + '\n');
      return 0;
    }
    if (args.includes('--json')) out(JSON.stringify(data) + '\n');
    else if (args.includes('--verbose') || compare || record) out(renderDetails(data));
    else out(renderSummary(data, inputs[0], args));
    return 0;
  } catch (e) {
    err('gsdt-compact: ' + (e instanceof Error ? e.message : String(e)) + '\n');
    return 2;
  }
}
