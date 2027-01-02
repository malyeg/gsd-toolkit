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

const DOC_DIR = /^docs$/;
/** where a project, or a part of it, begins: only a folder directly beside one of these is its test or docs folder */
const MANIFEST = /^(?:package\.json|pyproject\.toml|setup\.py|go\.mod|Gemfile|pubspec\.yaml|mix\.exs|Cargo\.toml|composer\.json)$/;
/** a list of files for git or an editor: it loads nothing */
const LISTS = /(?:^|\/)\.(?:gitignore|gitattributes|dockerignore|prettierignore|eslintignore|npmignore|editorconfig)$/;
const BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|svgz|pdf|woff2?|ttf|otf|eot|mp[34]|webm|mov|zip|gz|tgz|br|wasm|so|dylib|dll|exe|jar)$/i;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a product file would have to say to load this one. Too wide on purpose. */
function named(file: string, doc: boolean): (text: string) => boolean {
  const base = path.posix.basename(file), ext = path.posix.extname(base), dir = path.posix.basename(path.posix.dirname(file));
  const stem = ext === '' ? base : base.slice(0, -ext.length);
  const says = [`(?:^|[^\\w-])${esc(base)}(?![\\w-])`]; // its whole name
  if (doc) {
    if (ext !== '') says.push(`(?:^|[^\\w-])\\\\?${esc(ext)}x?(?![\\w-])`); // "*.md", ".md", /\.md$/: all of them
    const dirs = file.split('/').slice(0, -1), at = dirs.findIndex((d) => DOC_DIR.test(d));
    if (at >= 0) for (const d of dirs.slice(at)) says.push(`(?:^|[^\\w-])${esc(d)}(?![\\w-])`); // its folder as a whole
  } else {
    const s = esc(/^(?:index|__init__|mod)$/.test(stem) ? dir : stem);
    says.push(`[./\\\\'"\`]${s}(?![\\w-])`, `\\b(?:import|from|require|include|use|mod|load)\\b[^\\n]*(?:^|[^\\w-])${s}(?![\\w-])`);
  }
  const re = new RegExp(says.join('|'), 'm'), near = doc ? [ext === '' ? base : ext, ...file.split('/').filter((d) => DOC_DIR.test(d))] : [/^(?:index|__init__|mod)$/.test(stem) ? dir : stem];
  return (text) => near.some((w) => text.includes(w)) && re.test(text); // the plain search first: a big project has many words
}

interface Files { top: string; all: string[]; text: Map<string, string>; sha: Map<string, string> }
function read(checkout: string): Files | null {
  const t = git(checkout, ['rev-parse', '--show-toplevel']), top = t.stdout.replace(/\n+$/, '');
  const ls = git(top, ['ls-files', '-z', '-co', '--exclude-standard', '--', '.', ':(exclude).planning']);
  if (t.status !== 0 || ls.status !== 0) return null;
  const out: Files = { top, all: [], text: new Map(), sha: new Map() };
  for (const f of [...new Set(ls.stdout.split('\0').filter(Boolean))].sort()) {
    let st;
    try { st = lstatSync(path.join(top, f)); } catch { continue; } // taken out
    try {
      // a link is what it points to; a folder here is another repository: its commit is all that is known
      const raw = st.isSymbolicLink() ? Buffer.from(readlinkSync(path.join(top, f))) : st.isDirectory() ? Buffer.from(git(path.join(top, f), ['rev-parse', 'HEAD']).stdout) : readFileSync(path.join(top, f));
      const conf = f === '.gsd.conf' ? confScreens(raw.toString('utf8')) : null;
      out.sha.set(f, createHash('sha256').update(st.isSymbolicLink() ? 'link ' : st.mode & 0o111 ? 'x ' : '- ').update(conf ?? raw).digest('hex'));
      if (!BINARY.test(f) && !LISTS.test(f)) out.text.set(f, raw.toString('utf8'));
      if (st.isSymbolicLink()) out.sha.set(`${f}\0link`, '');
    } catch { return null; }
    out.all.push(f);
  }
  return out;
}

/** The files of the checkout that are tests or plain docs and that nothing of the product names, directly or through another one. */
function apart(x: Files, words: string[], film: string[]): Set<string> {
  const roots = new Set(['.', ...x.all.filter((f) => MANIFEST.test(path.posix.basename(f))).map((f) => path.posix.dirname(f))]);
  // a site made of its text files takes them without naming one
  const pages = x.all.some((f) => /(?:^|\/)_config\.ya?ml$/.test(f));
  const kind = (f: string): '' | 'test' | 'doc' => {
    if (x.sha.has(`${f}\0link`)) return '';
    if (film.includes(f)) return 'test'; // the film's own seed script runs after the screens are agreed
    if (!plainFile(f)) return ''; // the one list (src/code-changes.ts); what follows only takes from it
    if (!/\.(?:md|txt)$|(?:^|\/)LICENSE$/.test(f)) return 'test';
    // a text only directly beside a manifest, or in the docs folder there
    const parts = f.split('/').slice(0, -1);
    if (!pages && (roots.has(path.posix.dirname(f)) || parts.some((d, k) => DOC_DIR.test(d) && roots.has(parts.slice(0, k).join('/') || '.')))) return 'doc';
    return '';
  };
  const out = new Map(x.all.flatMap((f) => { const k = kind(f); return k === '' ? [] : [[f, named(f, k === 'doc')] as const]; }));
  // what a product file names is product too, and so on
  let says = [...words, ...x.all.filter((f) => !out.has(f)).map((f) => x.text.get(f) ?? '')];
  while (says.length > 0 && out.size > 0) {
    const text = says.join('\n'), hit = [...out].filter(([, by]) => by(text)).map(([f]) => f);
    for (const f of hit) out.delete(f);
    says = hit.map((f) => x.text.get(f) ?? '');
  }
  return new Set(out.keys());
}

const wordsOf = (checkout: string, pd: string, p: string): string[] => [`${pd}/${p}-LAYOUT.md`, `${checkout}/.planning/design/DESIGN.md`].map((f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } });

const filmOf = (checkout: string, pd: string, p: string): string[] => { let t = ''; try { t = readFileSync(`${pd}/${p}-FILM.md`, 'utf8'); } catch { /* the default one */ } return filmOwn(checkout, t); };

/** One hash over all product files; '' = unknown, then nothing carries over. */
export function productState(checkout: string, pd: string, p: string): string {
  const x = read(checkout);
  if (x === null) return '';
  const out = apart(x, wordsOf(checkout, pd, p), filmOf(checkout, pd, p)), h = createHash('sha256');
  for (const f of x.all) if (!out.has(f)) h.update(`${f}\0${x.sha.get(f)}\0`);
  return h.digest('hex');
}

/** Of these files the ones that are tests or plain docs, as above. */
export function carriedFiles(checkout: string, pd: string, p: string, files: string[]): Set<string> {
  if (files.length === 0) return new Set();
  const x = read(checkout);
  if (x === null) return new Set();
  const out = apart(x, wordsOf(checkout, pd, p), filmOf(checkout, pd, p));
  return new Set(files.filter((f) => out.has(f)));
}

/** The `carries:` line of a new check: the `code:` of earlier ones with the same product files and the same LAYOUT. */
export function carriesOf(check: string, product: string, code: string): string[] {
  const was = uiFm(check, 'code'), lay = (c: string): string => c.slice(c.indexOf('+'));
  if (product === '' || uiFm(check, 'product') !== product) return [];
  return [...new Set([was, ...carried(check)])].filter((c) => c.includes('+') && code.includes('+') && c !== code && lay(c) === lay(code)).slice(0, 20);
}
/** the `code:` lines that count as the one of this check */
export const carried = (check: string): string[] => uiFm(check, 'carries').split(/\s+/).filter(Boolean);
