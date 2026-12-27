// One file for each page of a big <P>-UI-SPEC.md (docs/plan-big-phases.md, step 3): the spec stays the source, and
// <P>-ui/shared.md and <P>-ui/page-*.md are copies of its lines, so that a builder reads only what it builds.
// `## Page: /path` starts a page, the next `#` or `##` heading of another kind ends it; all else is shared. A spec
// with no such heading is left as it is. gsdt-ui pages writes the files; flow-next and the guard ask uiPagesProblem.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { layoutPagesOf } from './accept.ts';
import { isDir, isFile, isPlan, lf, phaseFileNames } from './common.ts';
import { domainHash } from './domain.ts';
import { matchingSummaries } from './roadmap.ts';

export type CutFile = { name: string; text: string };
export type PageCut = { /** shared.md first */ files: CutFile[]; pages: { path: string; name: string }[] };

/** `/groups/` and `/groups` are one page */
const key = (page: string): string => (page.length > 1 ? page.replace(/\/+$/, '') || '/' : page);

/** The page each line of the spec belongs to ('' = shared). A heading inside a code fence, a comment, a list item or a quote is
 *  text. As in Markdown, what is open inside a list item or a quote ends with it, so only what stands outside of them is read. */
function owners(lines: string[]): { of: string[]; titles: Map<string, string> } {
  const of: string[] = [], titles = new Map<string, string>();
  let fence = '', page = '', comment = false, /** the column where the text of the open list item starts; 0 = none */ item = 0;
  for (const line of lines) {
    const l = line.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').replace(/\t/g, '    ');
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(l);
    if (comment) comment = !l.includes('-->');
    else if (fence !== '') {
      if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && f[2]!.trim() === '') fence = '';
    } else if (l.trim() !== '' && l.search(/\S/) >= (item || Infinity)) { /* in the list item */ }
    else if (l.trim() !== '') {
      item = /^ {0,3}([-+*]|\d{1,9}[.)])( {1,4}(?=\S)| (?= )|$)/.exec(l)?.[0].length ?? 0;
      if (/^ {0,3}<!--/.test(l)) comment = !l.includes('-->');
      else if (f && !(f[1]![0] === '`' && f[2]!.includes('`'))) fence = f[1]!;
      else if (/^ {0,3}##?( |$)/.test(l)) {
        // the first word is the path; a title may follow it
        const path = /^ {0,3}## +Page: *`?(\/[^\s`]*?)[,;:]?`?(\s|$)/.exec(l)?.[1];
        page = path === undefined ? '' : key(path);
        if (path !== undefined && !titles.has(page)) titles.set(page, path);
      }
    }
    of.push(page);
  }
  return { of, titles };
}

/** `page-<path>.md`, from the path of the page alone, so another page never renames it. A path that this does not say letter for
 *  letter gets a dot and a mark of its own (`page-a-b.3fa9c1.md`). Two that meet all the same: `gsdt-ui pages` stops. */
function nameOf(page: string): string {
  const slug = page === '/' ? 'home' : page.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'path';
  const exact = page === '/' || (page !== '/home' && /^(\/[a-z0-9]+)+$/.test(page) && page.length <= 61);
  return `page-${slug}${exact ? '' : `.${domainHash(page).slice(0, 6)}`}.md`;
}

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

/** The files of a spec with page headings; null = it has none. */
export function cutSpec(spec: string, p: string): PageCut | null {
  const lines = spec === '' ? [] : spec.split(/(?<=\n)/);
  const { of, titles } = owners(lines);
  if (titles.size === 0) return null;
  const file = (n: string, body: string): CutFile => {
    const rest = `<!-- A copy of lines of ${p}-UI-SPEC.md, word for word. Do not edit: change the spec, then run gsdt-ui pages. -->\n${body}`;
    return { name: n, text: `<!-- gsdt-ui pages: spec ${domainHash(spec)} part ${domainHash(rest)} -->\n${rest}` };
  };
  const pages = [...titles].map(([k, path]) => ({ path, name: nameOf(k) }));
  const others = `<!-- the other pages -->\n## The other pages\n\nEach has its own file in this folder; a rule that stands under one of them is not here.\n\n${pages.map((x) => `- ${x.name}: ${x.path}\n`).join('')}`;
  return { files: [file('shared.md', blocks(lines, of, '') + others), ...[...titles.keys()].map((k) => file(nameOf(k), blocks(lines, of, k)))], pages };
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

/** For whoever names what a builder of these pages reads: the files, under the phase folder, and the pages with no
 *  heading. null = the spec has no page heading, so it is read whole, as before. */
export function uiPageRefs(spec: string, p: string, pages: string[]): { files: string[]; missing: string[] } | null {
  const cut = cutSpec(spec, p);
  if (cut === null) return null;
  const by = new Map(cut.pages.map((x) => [key(x.path), x.name]));
  const found = pages.map((x) => by.get(key(x)));
  return {
    files: ['shared.md', ...new Set(found.filter((x) => x !== undefined))].map((x) => `${p}-ui/${x}`),
    missing: pages.filter((_, i) => found[i] === undefined),
  };
}

const read = (file: string): string | null => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

export type PagesProblem = { /** heading: the spec; cut: run gsdt-ui pages; plan: the plan */ kind: 'heading' | 'cut' | 'plan'; why: string };

/** The files of the folder that no page of the spec has now, and that are still as a cut wrote them. */
export function oldCuts(dir: string, cut: PageCut): string[] {
  let there: string[] = [];
  try {
    there = phaseFileNames(dir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    /* no folder yet */
  }
  return there.filter((n) => !cut.files.some((f) => f.name === n) && isCut(read(`${dir}/${n}`) ?? ''));
}

/** a page file that is missing or says something else, or a copy of a page that is gone */
const notAsCut = (dir: string, cut: PageCut): boolean => cut.files.some((f) => lf(read(`${dir}/${f.name}`) ?? '') !== lf(f.text)) || oldCuts(dir, cut).length > 0;

/** Page files were cut here, and the spec says something else now. For a build that has begun: words, never a stop. */
export function uiPagesOld(pd: string, p: string): boolean {
  const spec = read(`${pd}/${p}-UI-SPEC.md`), dir = `${pd}/${p}-ui`;
  const cut = spec === null || !isDir(dir) ? null : cutSpec(spec, p);
  return cut !== null && notAsCut(dir, cut);
}

/** What the page files still need before the build; null = nothing. A spec with no page heading and a phase whose
 *  build has begun are never held. */
export function uiPagesProblem(pd: string, p: string): PagesProblem | null {
  const spec = read(`${pd}/${p}-UI-SPEC.md`);
  const cut = spec === null ? null : cutSpec(spec, p);
  if (cut === null) return null;
  const phase = phaseFileNames(pd);
  const plans = phase.filter((n) => isPlan(p, n)).sort();
  if (matchingSummaries(plans, phase).length > 0) return null;
  const layout = `${pd}/${p}-LAYOUT.md`;
  const missing = isFile(layout) ? uiPageRefs(spec!, p, layoutPagesOf(layout))!.missing : [];
  if (missing.length > 0) {
    const has = cut.pages.map((x) => x.path).join(', ');
    return { kind: 'heading', why: `${p}-LAYOUT.md names ${missing.join(', ')} under pages:, and ${p}-UI-SPEC.md has no ${missing.map((x) => `"## Page: ${x}"`).join(', ')} heading (it has: ${has})` };
  }
  const dir = `${pd}/${p}-ui`;
  if (notAsCut(dir, cut)) {
    return { kind: 'cut', why: `the files of ${p}-ui/ are missing or older than ${p}-UI-SPEC.md (${cut.files.map((f) => f.name).join(', ')})` };
  }
  const have = new Set(cut.files.map((f) => f.name));
  // <P>-ui/ stands in the folder of this phase: a file of the same name in another folder is not one of its files
  const ui = `${p}-ui`;
  for (const plan of plans) {
    const gone = [...(read(`${pd}/${plan}`) ?? '').matchAll(/[\w./-]+\.md/g)].map((m) => m[0]).filter((x) => {
      const dirs = path.posix.normalize(x).split('/'), at = dirs.lastIndexOf(ui);
      return at >= 0 && !((dirs[at - 1] || path.basename(pd)) === path.basename(pd) && have.has(dirs.slice(at + 1).join('/')));
    });
    if (gone.length > 0) return { kind: 'plan', why: `${plan} names ${[...new Set(gone)].join(', ')}, which is not a file of the spec's pages (${[...have].join(', ')})` };
  }
  return null;
}
