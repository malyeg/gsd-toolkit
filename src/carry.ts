// Only tests or plain docs changed: what was judged on the same pictures holds for the new code too (docs/plan-late-screens.md,
// piece 4). Only `gsdt-ui check` works it out: the check still runs, and names the earlier checks (`carries:`) whose product files
// were the same. In doubt a file is product: that costs one needless round, never a hidden change. Tests: tests/node/carry.test.ts.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { plainFile } from './code-changes.ts';
import { git } from './common.ts';
import { filmOwn } from './film.ts';
import { confScreens, uiFm } from './ui.ts';

/** the texts about a project that stand at its top; any other text is product: the app may show it */
const TEXT = /^(?:README|CHANGELOG|CONTRIBUTING|LICENSE)(?:[._-][\w-]+)?(?:\.md|\.txt)?$/;
/** where a project begins: the texts count only directly beside one of these at the top */
const MANIFEST = /^(?:package\.json|pyproject\.toml|setup\.py|go\.mod|Gemfile|pubspec\.yaml|mix\.exs|Cargo\.toml|composer\.json)$/;
/** a site made of its texts takes them without naming one: by the file it has, or by a word anywhere */
const SITE = /(?:^|\/)(?:_config\.ya?ml|mkdocs\.ya?ml|book\.toml|docusaurus\.config\.\w+|\.vitepress\/.*|conf\.py)$/;
const SITE_WORD = /vitepress|docsify|docusaurus|mkdocs|nextra|vuepress|eleventy|11ty|jekyll|gitbook|honkit|starlight|docute/i;
/** a list of files for git or an editor: it loads nothing */
const LISTS = /(?:^|\/)\.(?:gitignore|gitattributes|dockerignore|prettierignore|eslintignore|npmignore|editorconfig)$/;
const BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|svgz|pdf|woff2?|ttf|otf|eot|mp[34]|webm|mov|zip|gz|tgz|br|wasm|so|dylib|dll|exe|jar)$/i;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Which of these texts the product may load by what it says: one by its name, with or without its end, or all of them by a way to load a kind.
 *  Too wide on purpose. */
function loadsTexts(texts: string[]): (text: string) => string[] {
  if (texts.length === 0) return () => [];
  const ends = [...new Set(texts.map((f) => path.posix.extname(f)).filter(Boolean))].map((x) => esc(x.slice(1)));
  const names = texts.map((f): [string, RegExp] => [f, new RegExp(`(?:^|[^\\w-])${esc(f)}(?![\\w-])`, 'm')]);
  const alone = texts.map((f): [string, RegExp] => [f, new RegExp(`['"\`/]${esc(path.posix.basename(f, path.posix.extname(f)))}['"\`](?!\\s*:)`, 'i')]); // not a key like "license": "MIT"
  const open = texts.map((f): [string, RegExp] => [f, new RegExp(`(?:^|[^\\w-])${esc(path.posix.basename(f, path.posix.extname(f)))}(?:\\*|\\?|\\.[*{[]|[ \\t]*$)`, 'm')]); // README*, README.*, README.{md,txt}, "file: ../README"
  const all = new RegExp([...ends.flatMap((x) => [`(?:^|[^\\w-])\\\\?\\.${x}x?(?![\\w-])`, `[{(|,]\\s*${x}x?\\s*[|,})]`, `['"\`]${x}x?['"\`]`]), // ".md", "*.md", /\.mdx?$/, {md,mdx}, (md|mdx), 'md'
    `\\*\\*/\\*['"\`]`, `['"\`](?:\\.{0,2}/)*\\*\\*['"\`]`].join('|'), 'i');
  return (text) => (SITE_WORD.test(text) || all.test(text) ? texts : [...names, ...alone, ...open].filter(([, re]) => re.test(text)).map(([f]) => f));
}

/** The files of these that a text names: the name whole or without its end, as a word of its own. One pass over the text for all of them. */
function namesIn(text: string, by: Map<string, string[]>, odd: [string, RegExp][]): string[] {
  const hit = new Set<string>();
  // the word around each "test" or "spec", at most 200 letters to each side: a data file may be one endless word
  const word = (c: string | undefined): boolean => c !== undefined && /[\w$.-]/.test(c);
  for (const m of text.matchAll(/test|spec/g)) {
    let from = m.index, to = m.index + 4;
    while (m.index - from < 200 && word(text[from - 1])) from--;
    while (to - m.index < 200 && word(text[to])) to++;
    const parts = text.slice(from, to).split('.'); // "tests.people.test": each run of its parts may be the name
    for (let i = 0; i < parts.length; i++) for (let k = i + 1; k <= Math.min(parts.length, i + 8); k++) for (const f of by.get(parts.slice(i, k).join('.')) ?? []) hit.add(f);
  }
  for (const [f, re] of odd) if (re.test(text)) hit.add(f);
  return [...hit];
}

interface Files { all: string[]; text: Map<string, string>; sha: Map<string, string>; links: Set<string> }
/** null = it cannot be read, or not in time */
function read(checkout: string, hash: boolean, until: number): Files | null {
  const t = git(checkout, ['rev-parse', '--show-toplevel']), top = t.stdout.replace(/\n+$/, '');
  const ls = git(top, ['ls-files', '-z', '-co', '--exclude-standard', '--', '.', ':(exclude).planning']);
  if (t.status !== 0 || ls.status !== 0) return null;
  const out: Files = { all: [], text: new Map(), sha: new Map(), links: new Set() };
  for (const f of [...new Set(ls.stdout.split('\0').filter(Boolean))].sort()) {
    if (Date.now() >= until) return null;
    let st;
    try { st = lstatSync(path.join(top, f)); } catch { continue; } // taken out
    try {
      // a link is what it points to; a folder here is another repository: its commit is all that is known
      const raw = st.isSymbolicLink() ? Buffer.from(readlinkSync(path.join(top, f))) : st.isDirectory() ? Buffer.from(git(path.join(top, f), ['rev-parse', 'HEAD']).stdout) : readFileSync(path.join(top, f));
      if (hash) {
        const conf = f === '.gsd.conf' ? confScreens(raw.toString('utf8')) : null;
        out.sha.set(f, createHash('sha256').update(st.isSymbolicLink() ? 'link ' : st.mode & 0o111 ? 'x ' : '- ').update(conf ?? raw).digest('hex'));
      }
      if (!BINARY.test(f) && !LISTS.test(f)) out.text.set(f, raw.toString('utf8'));
      if (st.isSymbolicLink()) out.links.add(f);
    } catch { return null; }
    out.all.push(f);
  }
  return out;
}

/** What a name alone can say: a test by the one list (src/code-changes.ts), the film's own seed script, a text at the top. Else '' = product. */
const kind = (f: string, film: string[]): '' | 'test' | 'text' => (film.includes(f) ? 'test' : !plainFile(f) ? '' : TEXT.test(f) ? 'text' : /\.(?:md|txt)$|(?:^|\/)LICENSE$/.test(f) ? '' : 'test');

/** The files of the checkout that are tests or such texts and that nothing of the product names, directly or through another one; null = no time. */
function apart(x: Files, words: string[], film: string[], until: number): Set<string> | null {
  const out = new Set<string>(), texts: string[] = [], by = new Map<string, string[]>(), odd: [string, RegExp][] = [];
  const top = x.all.some((f) => MANIFEST.test(f)) && !x.all.some((f) => SITE.test(f));
  for (const f of x.all) {
    const k = x.links.has(f) ? '' : kind(f, film);
    if (k === '' || (k === 'text' && !top)) continue;
    out.add(f);
    if (k === 'text') { texts.push(f); continue; }
    const base = path.posix.basename(f), stem = base.slice(0, base.length - path.posix.extname(base).length);
    if (/^[\w$.-]*(?:test|spec)[\w$.-]*$/.test(stem) && base.split('.').length <= 8) for (const n of [base, stem]) by.set(n, [...(by.get(n) ?? []), f]);
    else odd.push([f, new RegExp(`(?:^|[^\\w-])${esc(base)}(?![\\w-])|[./\\\\'"\`]${esc(stem)}(?![\\w-])`, 'm')]);
  }
  // what a product file names is product too, and so on
  const loads = loadsTexts(texts);
  let says = [...words, ...x.all.filter((f) => !out.has(f)).map((f) => x.text.get(f) ?? '')];
  while (says.length > 0 && out.size > 0) {
    const next: string[] = [];
    for (const text of says) {
      if (Date.now() >= until) return null;
      const hit = [...namesIn(text, by, odd), ...(texts.some((f) => out.has(f)) ? loads(text) : [])];
      for (const f of hit) if (out.delete(f)) next.push(x.text.get(f) ?? '');
    }
    says = next;
  }
  return out;
}

const wordsOf = (checkout: string, pd: string, p: string): string[] => [`${pd}/${p}-LAYOUT.md`, `${checkout}/.planning/design/DESIGN.md`].map((f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } });

const filmOf = (checkout: string, pd: string, p: string): string[] => { let t = ''; try { t = readFileSync(`${pd}/${p}-FILM.md`, 'utf8'); } catch { /* the default one */ } return filmOwn(checkout, t); };

/** One hash over all product files; '' = unknown, or not known in `limit` ms: then nothing carries over. */
export function productState(checkout: string, pd: string, p: string, limit = 10_000): string {
  const until = Date.now() + limit, x = read(checkout, true, until), out = x === null ? null : apart(x, wordsOf(checkout, pd, p), filmOf(checkout, pd, p), until);
  if (x === null || out === null) return '';
  const h = createHash('sha256');
  for (const f of x.all) if (!out.has(f)) h.update(`${f}\0${x.sha.get(f)}\0`);
  return h.digest('hex');
}

/** Of these files the ones that are tests or such texts, as above. flow-next, the guard and the finish ask it, so the files are read only when
 *  one of these could be one; what is not known in `limit` ms is product. */
export function carriedFiles(checkout: string, pd: string, p: string, files: string[], limit = 4_000): Set<string> {
  const film = files.length === 0 ? [] : filmOf(checkout, pd, p), some = files.filter((f) => kind(f, film) !== '');
  if (some.length === 0) return new Set();
  const until = Date.now() + limit, x = read(checkout, false, until), out = x === null ? null : apart(x, wordsOf(checkout, pd, p), film, until);
  return new Set(some.filter((f) => out?.has(f) === true));
}

/** The `carries:` line of a new check: the `code:` of earlier ones with the same product files and the same LAYOUT. */
export function carriesOf(check: string, product: string, code: string): string[] {
  const was = uiFm(check, 'code'), lay = (c: string): string => c.slice(c.indexOf('+'));
  if (product === '' || uiFm(check, 'product') !== product) return [];
  return [...new Set([was, ...carried(check)])].filter((c) => c.includes('+') && code.includes('+') && c !== code && lay(c) === lay(code)).slice(0, 20);
}
/** the `code:` lines that count as the one of this check */
export const carried = (check: string): string[] => uiFm(check, 'carries').split(/\s+/).filter(Boolean);
