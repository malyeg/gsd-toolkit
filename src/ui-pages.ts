// One file for each page of a big <P>-UI-SPEC.md (docs/plan-big-phases.md, step 3): the spec stays the source, and
// <P>-ui/shared.md and <P>-ui/page-*.md are copies of its lines, so that a builder reads only what it builds.
// `## Page: /path` starts a page, the next `#` or `##` heading of another kind ends it; all else is shared. This is no
// Markdown parser: a spec with something in it that could be read in two ways is not cut, and is read whole.
// gsdt-ui pages writes the files; flow-next and the guard ask uiPagesProblem.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isFile, isPlan, lf, phaseFileNames } from './common.ts';
import { domainHash } from './domain.ts';
import { matchingSummaries } from './roadmap.ts';

export type CutFile = { name: string; text: string };
export type PageCut = { /** shared.md first */ files: CutFile[]; pages: { path: string; name: string }[] };

/** `/groups/` and `/groups` are one page */
export const pageKey = (page: string): string => page.trim().replace(/(?<=.)\/+$/, '');

/** The page each line of the spec belongs to ('' = shared); or, in words, the doubt. */
function owners(lines: string[]): { of: string[]; titles: Map<string, string> } | string {
  const of: string[] = [], titles = new Map<string, string>();
  let fence: { in: string; mark: string } | null = null, comment = false, page = '', last = '';
  const front = /^---\s*$/.test(lines[0] ?? '') ? lines.findIndex((l, i) => i > 0 && /^---\s*$/.test(l)) : -1;
  for (const [i, line] of lines.entries()) {
    const l = line.replace(/\r?\n$/, ''), doubt = (why: string): string => `line ${i + 1}: ${why}`;
    const free = fence === null && !comment, f = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(l), head = /^(\s*)##?(\s|$)/.exec(l);
    // the first word is the path; a title may follow it
    const starts = /^## Page: *`?(\/[^\s`]*?)[,;:]?`?(\s|$)/.exec(l)?.[1];
    if (i > front) {
      if (/(?<!#)##\s*Page:/i.test(l) && (starts === undefined || !free)) return doubt('"## Page:" stands where it starts no page');
      if (fence !== null) {
        if (head?.[1] === '' && fence.in !== '') return doubt('a heading in a code block that has spaces before it');
        if (f !== null && f[2]!.startsWith(fence.mark) && f[3]!.trim() === '') {
          if (f[1] !== fence.in) return doubt('a code block that ends with other spaces than it began with');
          fence = null;
        }
      } else {
        if (head !== null && (comment || head[1] !== '')) return doubt(comment ? 'a heading in a comment' : 'a heading with spaces before it');
        if (f !== null && !f[3]!.includes('`') && !comment) fence = { in: f[1]!, mark: f[2]! };
        else if (/```|~~~/.test(l)) return doubt('``` or ~~~ after other words');
        if (/^ {0,3}(=+|-+)\s*$/.test(l) && /^[^#]/.test(last)) return doubt('a line of = or - right under a text makes a heading of it');
        if (head !== null) page = starts === undefined ? '' : pageKey(starts);
        if (starts !== undefined && !titles.has(page)) titles.set(page, starts);
        const opens = l.lastIndexOf('<!--'), ends = l.lastIndexOf('-->');
        if (opens !== ends) comment = opens > ends;
      }
      last = free && fence === null ? l.trim() : '';
    }
    of.push(page);
  }
  if (titles.size === 0) return 'it has no "## Page: /path" heading';
  return fence !== null || comment ? `a ${comment ? 'comment' : 'code block'} is never closed` : { of, titles };
}

/** `page-<path>.md`, from the path of the page alone, so another page never renames it. A path that this does not say letter for
 *  letter gets a dot and a mark of its own (`page-a-b.3fa9c1.md`). */
function nameOf(page: string): string {
  const slug = page === '/' ? 'home' : page.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'path';
  const exact = page === '/' || (page !== '/home' && /^(\/[a-z0-9]+)+$/.test(page) && page.length <= 61);
  return `page-${slug}${exact ? '' : `.${domainHash(page).slice(0, 6)}`}.md`;
}
/** a name that only a cut gives: `notes.md` and the words of a person beside a cut (`page-a.mine.md`) are none */
const OURS = /^(shared|page-[a-z0-9-]+(\.[0-9a-f]{6})?)\.md$/;

const HEAD = /^<!-- gsdt-ui pages: spec [0-9a-f]{64} part ([0-9a-f]{64}) -->\n/;
/** a file of the folder that is still as a cut wrote it: nobody's own words are in it */
export function isCut(text: string): boolean {
  const t = lf(text), m = HEAD.exec(t);
  return m !== null && domainHash(t.slice(m[0].length)) === m[1];
}

/** the runs of lines of one owner, word for word, each under its line numbers in the spec */
function blocks(lines: string[], of: string[], page: string): string {
  let t = '';
  for (let i = 0; i < lines.length; i++) {
    if (of[i] !== page) continue;
    let k = i;
    while (k + 1 < lines.length && of[k + 1] === page) k++;
    const text = lines.slice(i, k + 1).join(''), open = !text.endsWith('\n');
    t += `<!-- spec lines ${i + 1}-${k + 1}${open ? ', the last without a line end' : ''} -->\n${text}${open ? '\n' : ''}`;
    i = k;
  }
  return t;
}

/** The files of a spec with page headings; or, in one line, why it is not cut. */
export function cutSpec(spec: string, p: string): PageCut | string {
  const lines = spec === '' ? [] : spec.split(/(?<=\n)/), read = owners(lines);
  if (typeof read === 'string') return read;
  const { of, titles } = read;
  const file = (n: string, body: string): CutFile => {
    const rest = `<!-- A copy of lines of ${p}-UI-SPEC.md, word for word. Do not edit: change the spec, then run gsdt-ui pages. -->\n${body}`;
    return { name: n, text: `<!-- gsdt-ui pages: spec ${domainHash(spec)} part ${domainHash(rest)} -->\n${rest}` };
  };
  const pages = [...titles].map(([k, path]) => ({ path, name: nameOf(k) }));
  const twin = pages.find((x, i) => pages.findIndex((y) => y.name === x.name) !== i);
  if (twin !== undefined) return `the pages ${pages.filter((x) => x.name === twin.name).map((x) => x.path).join(' and ')} would have one file name`;
  const others = `<!-- all pages -->\n## The pages\n\nEach has its own file in this folder; a rule that stands under one of them is not here.\n\n${pages.map((x) => `- ${x.name}: ${x.path}\n`).join('')}`;
  const files = [file('shared.md', blocks(lines, of, '') + others), ...[...titles.keys()].map((k) => file(nameOf(k), blocks(lines, of, k)))];
  return joinCut(files) === spec && !spec.includes('\uFFFD') ? { files, pages } : 'its parts do not add up to it (is it UTF-8 text?)';
}

/** The spec again, from the files; null = they do not hold each of its lines once. */
export function joinCut(files: CutFile[]): string | null {
  const got: { from: number; to: number; text: string }[] = [];
  for (const f of files) {
    const lines = f.text.split(/(?<=\n)/);
    for (let i = 2; i < lines.length; ) {
      const m = /^<!-- spec lines (\d+)-(\d+)(, the last without a line end)? -->\n$/.exec(lines[i]!);
      if (!m) break;
      const n = Number(m[2]) - Number(m[1]) + 1;
      const text = lines.slice(i + 1, i + 1 + n).join('');
      got.push({ from: Number(m[1]), to: Number(m[2]), text: m[3] ? text.slice(0, -1) : text });
      i += n + 1;
    }
  }
  got.sort((a, b) => a.from - b.from);
  return got.every((x, i) => x.from === (i === 0 ? 1 : got[i - 1]!.to + 1)) ? got.map((x) => x.text).join('') : null;
}

/** What a builder of these pages reads: shared.md and their files; null = one of them has no heading, so only the whole spec will do. */
export function pageFiles(cut: PageCut, pages: string[]): string[] | null {
  const got = pages.map((x) => cut.pages.find((y) => pageKey(y.path) === pageKey(x))?.name);
  return got.includes(undefined) ? null : ['shared.md', ...new Set(got as string[])];
}

const read = (f: string): string | null => (isFile(f) ? readFileSync(f, 'utf8') : null);

/** What the folder needs to be as the spec says: the files to write, and the page files that no spec asks for now. */
export function toCut(dir: string, cut: PageCut | string): { write: CutFile[]; gone: string[] } {
  const files = typeof cut === 'string' ? [] : cut.files;
  let there: string[] = [];
  try {
    there = phaseFileNames(dir);
  } catch {
    /* no folder yet */
  }
  return { write: files.filter((f) => lf(read(`${dir}/${f.name}`) ?? '') !== lf(f.text)), gone: there.filter((n) => OURS.test(n) && !files.some((f) => f.name === n)).sort() };
}

/** What the page files still need; null = nothing. A phase whose plans read none of them, and a plan that ran, need none.
 *  `cut`: gsdt-ui pages does it. `plan`: a plan reads a file that is not there, and only the planner changes a plan. */
export function uiPagesProblem(pd: string, p: string): { kind: 'cut' | 'plan'; why: string } | null {
  const spec = read(`${pd}/${p}-UI-SPEC.md`);
  if (spec === null) return null;
  const names = phaseFileNames(pd), plans = names.filter((n) => isPlan(p, n)).sort(), cut = cutSpec(spec, p);
  const left = plans.filter((n) => matchingSummaries([n], names).length === 0).map((n) => ({ n, text: lf(read(`${pd}/${n}`) ?? '') })).filter((x) => x.text.includes(`${p}-ui/`));
  if (plans.length > 0 && left.length === 0) return null;
  const { write, gone } = toCut(`${pd}/${p}-ui`, cut);
  if (write.length + gone.length > 0) return { kind: 'cut', why: `the files of ${p}-ui/ are not as ${p}-UI-SPEC.md says now (${[...write.map((f) => f.name), ...gone].join(', ')})` };
  // the lines that gsdt-plan writes, and no other words
  const have = typeof cut === 'string' ? [] : cut.files.map((f) => `.planning/phases/${path.basename(pd)}/${p}-ui/${f.name}`);
  for (const { n, text } of left) {
    const bad = [...text.matchAll(/^@(.*)$/gm)].map((m) => m[1]!).filter((x) => x.includes(`/${p}-ui/`) && !have.includes(x));
    if (bad.length > 0) return { kind: 'plan', why: `${n} reads ${bad.join(', ')}, which is no page file of ${p}-UI-SPEC.md${typeof cut === 'string' ? ` (${cut})` : ''}` };
  }
  return null;
}
