// A change that no picture shows is said in words (docs/plan-late-screens.md, piece 3): <P>-UI-CHANGES.md.
// The yes to the screens records the commit it saw. Each product file that changed since gets one line, and a fresh
// reviewer holds the words against the change. uiChangesProblem is THE answer to "is a line missing"; uiGate asks it.
import { carriedFiles } from './carry.ts';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { comparedFile } from './capture.ts';
import { TEST_NAME, baseRefs, changedAfter } from './code-changes.ts';
import { chomp, findMain, git, isFile, lf, run } from './common.ts';
import { approvedPictures } from './gallery.ts';
import { confScreens, uiCheckList, uiFm } from './ui.ts';

export const CHANGES_SUFFIX = '-UI-CHANGES.md';
export type ChangeKind = 'shown' | 'no picture' | 'nothing visible';
export interface ChangeLine { since: string; file: string; blob: string; kind: ChangeKind | ''; words: string; /** who held the words against the change, and what they saw */ checked: string; raw: string }
type Changed = { file: string; blob: string };

/** a test by the end of its own name (`x.test.ts`, `x_test.go`); everything else is a product file here (also a helper, a seed, `product-specs.tsx`) */
const nul = (s: string): string[] => s.split('\0').filter(Boolean);
const OUTSIDE = ['--', '.', ':(exclude).planning'];
const untracked = (repo: string): string[] => nul(git(repo, ['ls-files', '-z', '-o', '--exclude-standard', ...OUTSIDE]).stdout);
const CONF = '.gsd.conf';
/** .gsd.conf without the lines that say nothing about the app, as the UI check compares it */
const confPrint = (text: string): string => createHash('sha1').update(confScreens(lf(text)) ?? text).digest('hex').slice(0, 12);

/** the first 12 digits of git's hash of each file as it is on the disk; `gone` = it is not there. One git for all of them. */
function blobs(repo: string, files: string[]): Map<string, string> {
  const out = new Map(files.map((f) => [f, 'gone']));
  const there = files.filter((f) => f !== CONF && isFile(path.join(repo, f))), plain = there.filter((f) => !/[\r\n]/.test(f));
  const all = plain.length === 0 ? null : run('git', ['-C', repo, 'hash-object', '--stdin-paths'], { input: `${plain.join('\n')}\n` });
  const got = all === null || all.status !== 0 ? [] : all.stdout.trim().split('\n');
  const one = (f: string): string => { const r = run('git', ['-C', repo, 'hash-object', '--', f]); return r.status === 0 ? r.stdout.slice(0, 12) : 'gone'; };
  if (got.length === plain.length) plain.forEach((f, i) => out.set(f, got[i]!.slice(0, 12)));
  for (const f of got.length === plain.length ? there.filter((x) => !plain.includes(x)) : there) out.set(f, one(f));
  if (out.has(CONF) && isFile(path.join(repo, CONF))) out.set(CONF, confPrint(readFileSync(path.join(repo, CONF), 'utf8')));
  return out;
}
/** the same of a commit, for every file in it */
function blobsOf(repo: string, commit: string): Map<string, string> {
  const out = new Map(nul(git(repo, ['ls-tree', '-r', '-z', '--full-tree', commit]).stdout).map((l) => { const at = l.indexOf('\t'); return [l.slice(at + 1), l.slice(0, at).split(' ')[2]!.slice(0, 12)]; }));
  if (out.has(CONF)) out.set(CONF, confPrint(git(repo, ['cat-file', 'blob', `${commit}:${CONF}`]).stdout));
  return out;
}
/** a name with a line break or a quote stands in the file as JSON writes it */
const written = (f: string): string => (/[\x00-\x1f\x7f]|^"/.test(f) ? JSON.stringify(f) : f);
const readName = (s: string): string => { try { return s.startsWith('"') ? String(JSON.parse(s)) : s; } catch { return s; } };

/** What the approval records about the code it saw: the commit, and the files that were not committed then. '' = no commit yet. */
export function builtLines(repo: string): string {
  const head = git(repo, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  if (head.status !== 0) return '';
  const open = nul(git(repo, ['diff', '--name-only', '--no-renames', '-z', 'HEAD', ...OUTSIDE]).stdout);
  const loose = [...blobs(repo, [...new Set([...open, ...untracked(repo)])])].map(([f, b]) => `${f}@${b}`);
  return `built: ${chomp(head.stdout)}\n${loose.length > 0 ? `loose: ${JSON.stringify(loose)}\n` : ''}`;
}

/** The product files that are others now than at the yes; null = git cannot tell, [] also without a yes that recorded its code. */
export function uiChanged(repo: string, pd: string, p: string): Changed[] | null {
  const f = `${pd}/${p}-UI-APPROVAL.md`, built = uiFm(f, 'built');
  if (uiFm(f, 'status') !== 'approved' || built === '') return [];
  const files = changedAfter(repo, built, baseRefs(findMain(repo) || repo, repo), []);
  if (files === null) return null;
  let loose: string[] = [];
  try { loose = JSON.parse(uiFm(f, 'loose') || '[]') as string[]; } catch { /* then they count as changed */ }
  const was = blobsOf(repo, built);
  const now = blobs(repo, [...new Set([...files, ...untracked(repo), ...loose.map((x) => x.replace(/@[^@]*$/, ''))])].filter((x) => !TEST_NAME.test(x)).sort());
  const out = [...now].filter(([file, blob]) => {
    const kept = loose.find((x) => x.startsWith(`${file}@`));
    return (kept !== undefined ? kept.slice(file.length + 1) : was.get(file) ?? 'gone') !== blob;
  }).map(([file, blob]) => ({ file, blob }));
  // tests and plain docs that no product file names (src/carry.ts) change nothing that a user sees
  const apart = carriedFiles(repo, pd, p, out.map((x) => x.file));
  return out.filter((x) => !apart.has(x.file));
}

/** every line of the file, each with the commit of its `## Since` heading */
export function changeLines(pd: string, p: string): ChangeLine[] {
  let t = '', since = '';
  try { t = lf(readFileSync(`${pd}/${p}${CHANGES_SUFFIX}`, 'utf8')); } catch { return []; }
  return t.split('\n').flatMap((raw): ChangeLine[] => {
    if (raw.startsWith('## ')) since = /^## Since ([0-9a-f]{7,64})\s*$/.exec(raw)?.[1] ?? '';
    const m = /^- (.+)@([0-9a-f]{12}|gone) \|(.*)$/.exec(raw);
    if (m === null) return [];
    const [said = '', ...rest] = m[3]!.split('|').map((x) => x.trim());
    const a = /^(shown|no picture|nothing visible):\s*(.*)$/.exec(said), c = /^checked by ([^:]+):\s*(.*)$/.exec(rest.join('|').trim());
    return [{ since, file: readName(m[1]!), blob: m[2]!, kind: (a?.[1] ?? '') as ChangeKind | '', words: a?.[2] ?? '', checked: c !== null && /[\p{L}\p{N}]/u.test(c[1]!) && /\p{L}{2}/u.test(c[2]!) ? `${c[1]!.trim()}: ${c[2]}` : '', raw }];
  });
}
/** the lines about the code since the yes there is now; an old file, or another state of a file, is none */
const current = (pd: string, p: string): ChangeLine[] => { const b = uiFm(`${pd}/${p}-UI-APPROVAL.md`, 'built'); return b === '' ? [] : changeLines(pd, p).filter((x) => x.since === b); };

/** the pictures that a `shown:` line may name, read once for all lines */
function picturesOf(repo: string, pd: string, p: string): { names: () => string[]; was: () => string } {
  let names: string[] | undefined, was: string | undefined;
  const check = `${pd}/${p}-UI-CHECK.md`;
  return { names: () => (names ??= [...uiCheckList(check, 'Shots'), ...uiCheckList(check, 'Walk shots')].map((x) => x.split(' | ').at(-1) ?? '')), was: () => (was ??= approvedPictures(repo, pd, p)) };
}
/** why a line says nothing yet; '' = it counts */
function lineProblem(pics: ReturnType<typeof picturesOf>, pd: string, p: string, l: ChangeLine | undefined): string {
  if (l === undefined) return 'no line';
  if (l.kind === '' || !/\p{L}{2}/u.test(l.words)) return 'no answer';
  if (l.kind === 'shown') {
    const name = /^(?:accept\/)?[A-Za-z0-9._-]+\.png/.exec(l.words)?.[0] ?? '';
    const shots = `${pd}/${p}-SHOTS`;
    if (!(pics.names().includes(name) || (name.startsWith('accept/') && isFile(path.join(shots, name))))) return 'shown: names no picture of the last check';
    const was = pics.was(), a = was === '' ? '' : comparedFile(was, name), b = comparedFile(shots, name);
    if (a !== '' && isFile(a) && isFile(b) && readFileSync(a).equals(readFileSync(b))) return `${name} did not change, so it does not show this`;
  }
  return l.checked === '' ? 'not checked by a fresh reviewer' : '';
}

export const CHANGES_LOST = 'git cannot tell which code changed since the yes to the screens (the commit it saw is not here any more): show the sheet and ask for a new yes';
/** '' = each product file that changed since the yes has its line; else what is missing. Also '' when git cannot tell: then the yes itself is old (uiGate) */
export function uiChangesProblem(repo: string, pd: string, p: string): string {
  const files = uiChanged(repo, pd, p);
  if (files === null) return '';
  const have = current(pd, p), pics = picturesOf(repo, pd, p);
  const open = files.map((x) => [x.file, lineProblem(pics, pd, p, have.filter((l) => l.file === x.file && l.blob === x.blob).at(-1))] as const).filter(([, why]) => why !== '');
  return open.length === 0 ? '' : `${open.length} file(s) changed since the yes to the screens and ${p}${CHANGES_SUFFIX} does not say what a user sees of it: ${open.slice(0, 5).map(([f, why]) => `${written(f).replace(/\|/g, '/')} (${why})`).join(', ')}${open.length > 5 ? ', …' : ''}`;
}

/** what the owner sees on the sheet: the changes that no picture shows */
export const unseenChanges = (pd: string, p: string): ChangeLine[] => standing(pd, p, ['no picture']);
/** the lines about a file as it is now: a change that was taken back, or became another one, is none */
function standing(pd: string, p: string, kinds: string[]): ChangeLine[] {
  const lines = current(pd, p).filter((x) => kinds.includes(x.kind));
  if (lines.length === 0) return [];
  const now = blobs(path.resolve(pd, '../../..'), [...new Set(lines.map((x) => x.file))]);
  return lines.filter((x, i) => now.get(x.file) === x.blob && !lines.slice(i + 1).some((y) => y.file === x.file && y.blob === x.blob));
}
/** what the proof page says: changes that were called invisible, with the reason, since any yes of this phase */
export const invisibleChanges = (pd: string, p: string): ChangeLine[] => changeLines(pd, p).filter((x) => x.kind === 'nothing visible' && x.checked !== '');

/** Write the lines that are missing, and keep all that is there. Returns how many wait for an answer. */
export function uiChangesWrite(repo: string, pd: string, p: string, n: string): number {
  const files = uiChanged(repo, pd, p) ?? [], file = `${pd}/${p}${CHANGES_SUFFIX}`, built = uiFm(`${pd}/${p}-UI-APPROVAL.md`, 'built');
  const have = current(pd, p), pics = picturesOf(repo, pd, p), lines = files.map((x) => ({ x, l: have.filter((l) => l.file === x.file && l.blob === x.blob).at(-1) }));
  const open = lines.filter(({ l }) => lineProblem(pics, pd, p, l) !== '').length;
  if (!lines.some(({ l }) => l === undefined)) return open;
  const old = isFile(file) ? lf(readFileSync(file, 'utf8')) : `# Phase ${n}: what changed after the yes to the screens

One line for each file. Write what a user sees of the change, between the two bars, as one of:

    shown: <picture>.png, <what is different in it>
    no picture: <what a user sees that is different, and where>      (the owner sees this line beside the pictures)
    nothing visible: <why no user can see it>                        (it stands on the proof page)

Then a fresh reviewer, who did not make the change, reads it (\`git diff <commit> -- <file>\`) and the words, and ends the
line with \`checked by <who>: <what the change does>\`. Words that do not fit are corrected first. A file that changes again
gets a new line.
`;
  const add = lines.filter(({ l }) => l === undefined).map(({ x }) => `- ${written(x.file)}@${x.blob} |  | \n`).join('');
  const head = `## Since ${built}\n`, at = old.indexOf(`${head}`);
  if (at < 0) writeFileSync(file, `${old.trimEnd()}\n\n${head}\n${add}`);
  else {
    const next = old.indexOf('\n## ', at + 1), end = next < 0 ? old.length : next;
    writeFileSync(file, `${old.slice(0, end).trimEnd()}\n${add}${old.slice(end)}`);
  }
  return open;
}

const START = '<!-- gsdt-changes:start -->', END = '<!-- gsdt-changes:end -->';
/** The sheet with what a user sees of the changes since the yes, on top; an older block is replaced. */
export function changesOnSheet(html: string, pd: string, p: string): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const a = html.indexOf(START), b = html.indexOf(END);
  const bare = a >= 0 && b > a ? html.slice(0, a) + html.slice(b + END.length).replace(/^\n/, '') : html;
  const seen = standing(pd, p, ['no picture', 'shown']);
  if (seen.length === 0) return bare;
  const li = seen.map((x) => `<li><b>${x.kind === 'shown' ? 'in a picture' : 'in no picture'}</b>: ${esc(x.words)} (${esc(x.file)})</li>`).join('');
  const block = `${START}\n<p class="part">Changed since your last yes</p>\n<ul>${li}</ul>\n${END}\n`;
  const st = bare.indexOf('<span class="status">'), from = st >= 0 ? st : bare.indexOf('<body>'), nl = from < 0 ? -1 : bare.indexOf('\n', from);
  return nl < 0 ? block + bare : bare.slice(0, nl + 1) + block + bare.slice(nl + 1);
}
