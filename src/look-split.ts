// A big <P>-UI-LOOK.md (docs/plan-big-phases.md, "Size guards"): one line for each picture, width and rule, most of them
// `ok`. Over planning_max_kib the `ok` lines move, word for word, to <P>-UI-LOOK-ok.md; uiLookRead (src/ui.ts) reads both.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { git } from './common.ts';
import { planningSize } from './context.ts';
import { ownersWord } from './design-review.ts';
import { domainHash } from './domain.ts';
import { putWhole } from './foreman-leave.ts';
import { okFileOf, uiFm, uiLookAll, type LookLine } from './ui.ts';

export type Split = { /** ok lines moved, 0 = nothing was written */ moved: number; /** why a big look was left as it is, '' = no need to say */ why: string; /** the limit in KiB */ limit: number };

const key = (x: LookLine): string => `${x.page}|${x.w}|${x.id}`;
const plain = (l: string): string => l.replace(/\r?\n$/, '');
/** the next answer or picture */
const NEXT = /^(?:- [RQE][0-9]+:|## )/;

/** The ok answers that may go: the only answer to their line, with a text, under a rule that carries no word of the owner
 *  anywhere (src/foreman-leave.ts reads the look alone, and looks for that rule's lines). */
function movable(all: LookLine[]): LookLine[] {
  const now = all.filter((x) => !x.was && x.page !== '');
  const times = new Map<string, number>();
  for (const x of now) times.set(key(x), (times.get(key(x)) ?? 0) + 1);
  const owned = new Set(all.filter((x) => ownersWord(x.text)).map((x) => x.id));
  return now.filter((x) => x.verdict === 'ok' && Buffer.byteLength(x.text, 'utf8') >= 3 && times.get(key(x)) === 1 && !owned.has(x.id));
}

/** what the two files would be: the look without the blocks of these answers, and those blocks under their headings */
function parts(raw: string, go: LookLine[], name: string): { main: string; side: string } {
  const lines = raw.split(/(?<=\n)/);
  const moved = new Set<number>();
  let side = `---\ncapture: ${/^capture:[ \t]*(.*?)[ \t\r]*$/m.exec(raw)?.[1] ?? ''}\n---\n\n# The ok lines of ${name}\n\nMoved here word for word, so that the look stays small. Do not edit: a line written in ${name} counts over one here.\n`;
  let under = -1;
  for (const { at } of go) {
    let head = at;
    while (head > 0 && !(lines[head] as string).startsWith('## ')) head--;
    if (head !== under) side += `\n${plain(lines[(under = head)] as string)}\n\n`;
    // the answer and what stands under it (was:, asks)
    let k = at;
    do {
      side += `${plain(lines[k] as string)}\n`;
      moved.add(k++);
    } while (k < lines.length && plain(lines[k] as string) !== '' && !NEXT.test(lines[k] as string));
  }
  const rest = lines.filter((_, i) => !moved.has(i));
  const end = rest.findIndex((l, i) => i > 0 && plain(l) === '---');
  rest.splice(end, 0, `ok-file: ${domainHash(side)}\n`, `ok-lines: ${go.length}\n`);
  rest.splice(end + 3, 0, `\nThe ok lines are in ${okFileOf(name)} (${go.length} of them). Do not edit that file: a line written here counts over it.\n`);
  return { main: rest.join(''), side };
}

/** every old line is in one of the two, and both together answer as the look did */
function nothingLost(raw: string, main: string, side: string): boolean {
  const left = new Map<string, number>();
  for (const l of `${main}\n${side}`.split('\n')) left.set(l.replace(/\r$/, ''), (left.get(l.replace(/\r$/, '')) ?? 0) + 1);
  for (const l of raw.split('\n').map((x) => x.replace(/\r$/, ''))) {
    const n = left.get(l) ?? 0;
    if (n === 0) return false;
    left.set(l, n - 1);
  }
  const said = (lines: LookLine[]): string => JSON.stringify(lines.map((x) => JSON.stringify({ ...x, at: 0 })).sort());
  return said(uiLookAll(raw)) === said([...uiLookAll(side), ...uiLookAll(main)]);
}

/** a copy that code made (this side file, a page file of the UI-SPEC) is written over only when git holds it as it is */
export function held(file: string): boolean {
  const dir = path.dirname(file), name = path.basename(file);
  if (git(dir, ['ls-files', '--error-unmatch', '--', name]).status !== 0) return false;
  return git(dir, ['diff', '--quiet', 'HEAD', '--', name]).status === 0;
}

/** Move the ok lines out of a look that is over the limit. Once for each look; `planning_size = off`: never. */
export function splitLook(repo: string, look: string): Split {
  const { mode, limit } = planningSize(repo);
  const no = (why = ''): Split => ({ moved: 0, why, limit });
  const raw = readFileSync(look, 'utf8');
  if (mode === 'off' || Buffer.byteLength(raw, 'utf8') <= limit * 1024 || !/^---\r?\n[\s\S]*?\n---\r?\n/.test(raw)) return no();
  // split already; also with an empty field: a second one would never be read
  if (uiFm(look, 'ok-file') !== '' || /^ok-(?:file|lines):/m.test(raw.slice(0, raw.search(/\n---\r?\n/)))) return no();
  const go = movable(uiLookAll(raw));
  if (go.length === 0) return no();
  const side = okFileOf(look), name = path.basename(look);
  const next = parts(raw, go, name);
  if (!nothingLost(raw, next.main, next.side)) return no(`its ok lines cannot be moved without changing what it says: it stays as it is`);
  let old: string | null = null;
  try {
    old = readFileSync(side, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return no(`${path.basename(side)} is there and cannot be read: look at it, then run this again to move the ok lines`);
  }
  if (old !== null && old !== next.side && !held(side)) return no(`${path.basename(side)} holds text that is not committed: commit it, then run this again to move the ok lines`);
  // the side file first: a stop between the two leaves the look whole
  putWhole(side, next.side);
  putWhole(look, next.main);
  return { moved: go.length, why: '', limit };
}
