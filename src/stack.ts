// src/stack.ts — the project's tech stack is the OWNER's choice (docs/plan-stack-choice.md).
// One file per project, `.planning/STACK-CHOICE.md`: a line per part of the product (the choice,
// why, the options), the owner's yes (`approved:`) and a hash of the parts at that yes (`hash:`),
// both written only by `gsdt-stack approve`. gsd-core's research writes `research/STACK.md`: a
// proposal, never the decision.
//
// `stackState` is THE answer to "is the stack the owner's choice"; `stackStep` is THE answer to
// "is the Foundation phase's `stack` step open". gsdt-flow-next, the guard (`flow = strict`), the
// finish gate, gsdt-doctor (T093), gsdt-init's end line and gsdt-stack ask them; never re-derive
// them in a caller. The format has one parser: `stackParse`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { findMain, lf } from './common.ts';
import { repoHasCode, roadmapPhaseTitles, isReservedTitle, RESERVED_FOUNDATION } from './reserved.ts';

export const STACK_FILE = '.planning/STACK-CHOICE.md';
/** the stub marker line: the file is not filled while it is there */
export const STACK_STUB = '<!-- gsd:stack-stub';

export const STACK_STUB_TEXT = `# Tech stack — the owner's choice

${STACK_STUB} — delete this line once the owner's choices are filled in below -->

approved:
hash:

<!--
One line per part of the product, under ## Parts:
  - <part>: <choice> — <why, one line> (options: <a> | <b> | <c>)
For example:
  - database: Postgres (Supabase) — the team knows SQL; the free tier fits year one (options: Postgres (Supabase) | Firestore | SQLite on the server)
Leave out the parts the product does not have. A choice is never TBD, ? or <…>.
A pick that is not proven for this product goes under ## Open: the spike that
proves it and the fallback.
The lines approved: and hash: are written by \`gsdt-stack approve\` after the
owner's yes, never by hand. The gsdt-stack skill says how to choose with the
owner.
-->

## Parts

## Open
`;

export type StackState = 'missing' | 'stub' | 'unapproved' | 'changed' | 'ok';
export type StackPart = { part: string; choice: string; why: string; options: string[] };
export type StackDoc = {
  /** the stub marker line is still there */
  stub: boolean;
  /** `approved:` ('' = none) */
  approved: string;
  /** `hash:` ('' = none) */
  hash: string;
  /** the part lines that parse */
  parts: StackPart[];
  /** the part lines that do not (as written, trimmed) */
  bad: string[];
  /** the items under ## Open */
  open: string[];
  /** the hash of the ## Parts lines as they are now */
  partsHash: string;
};

/** a choice that is no choice: empty, TBD, ?, <…> */
const PLACEHOLDER = /^(?:|tbd|tbc|todo|\?+|<[^>]*>|…|\.\.\.)$/i;

/** One part line (`<part>: <choice> — <why> (options: a | b)`, the leading `- ` gone); null = it does not parse. */
export function stackPartLine(line: string): StackPart | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const part = line.slice(0, colon).trim();
  let rest = line.slice(colon + 1).trim();
  if (part === '' || PLACEHOLDER.test(part)) return null;
  let options: string[] = [];
  // the last "(options: …)" that closes the line (an option may hold brackets of its own)
  const oi = rest.toLowerCase().lastIndexOf('(options:');
  if (oi >= 0 && rest.endsWith(')')) {
    options = rest
      .slice(oi + '(options:'.length, -1)
      .split('|')
      .map((o) => o.trim())
      .filter((o) => o !== '');
    rest = rest.slice(0, oi).trim();
  }
  let choice = rest;
  let why = '';
  // the first " — " (or a line that starts with one: no choice)
  const dm = /(?:^|\s)—(?:\s|$)/.exec(rest);
  if (dm) {
    choice = rest.slice(0, dm.index).trim();
    why = rest.slice(dm.index + dm[0].length).trim();
  }
  if (PLACEHOLDER.test(choice)) return null;
  return { part, choice, why, options };
}

/** sha256 of the ## Parts lines, each trimmed with its inner whitespace made one space, empty lines left out */
export function stackHash(partLines: string[]): string {
  const norm = partLines.map((l) => l.trim().replace(/\s+/g, ' ')).filter((l) => l !== '');
  return createHash('sha256').update(norm.join('\n'), 'utf8').digest('hex');
}

/** THE parser of STACK-CHOICE.md. */
export function stackParse(text0: string): StackDoc {
  const text = lf(text0);
  const stub = text.split('\n').some((l) => l.trim().startsWith(STACK_STUB));
  // comments are not content (the stub's own comment shows a part line as an example)
  const plain = text.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  let approved = '';
  let hash = '';
  let section = '';
  let seenApproved = false;
  let seenHash = false;
  const partLines: string[] = [];
  const parts: StackPart[] = [];
  const bad: string[] = [];
  const open: string[] = [];
  for (const raw of plain.split('\n')) {
    const h = /^##[ \t]+(.*?)[ \t]*$/.exec(raw);
    if (h) {
      section = (h[1] as string).toLowerCase();
      continue;
    }
    if (section === '') {
      const a = /^approved:[ \t]*(.*?)[ \t]*$/.exec(raw);
      if (a && !seenApproved) {
        approved = a[1] as string;
        seenApproved = true;
      }
      const m = /^hash:[ \t]*(.*?)[ \t]*$/.exec(raw);
      if (m && !seenHash) {
        hash = m[1] as string;
        seenHash = true;
      }
      continue;
    }
    if (section === 'parts') {
      if (raw.trim() === '') continue;
      partLines.push(raw);
      const li = /^[ \t]*[-*][ \t]+(.*)$/.exec(raw);
      const p = li ? stackPartLine(li[1] as string) : null;
      if (p === null) bad.push(raw.trim());
      else parts.push(p);
    } else if (section === 'open') {
      const li = /^[ \t]*[-*][ \t]+(.*?)[ \t]*$/.exec(raw);
      if (li && (li[1] as string) !== '') open.push(li[1] as string);
    }
  }
  return { stub, approved, hash, parts, bad, open, partsHash: stackHash(partLines) };
}

function readStack(checkout: string): string | null {
  try {
    return readFileSync(`${checkout}/${STACK_FILE}`, 'utf8');
  } catch {
    return null;
  }
}

/** The state of a parsed file (see stackState). */
export function stackDocState(d: StackDoc): Exclude<StackState, 'missing'> {
  if (d.stub || d.parts.length === 0) return 'stub';
  if (d.approved === '') return 'unapproved';
  if (d.hash !== d.partsHash) return 'changed';
  return 'ok';
}

/** THE answer: missing → stub → unapproved → changed → ok, for the checkout's own file. */
export function stackState(checkout: string): StackState {
  const t = readStack(checkout);
  if (t === null) return 'missing';
  return stackDocState(stackParse(t));
}

/** The file and its parse ('missing' with an empty doc when there is none). */
export function stackRead(checkout: string): { state: StackState; doc: StackDoc } {
  const t = readStack(checkout);
  const doc = stackParse(t ?? '');
  return { state: t === null ? 'missing' : stackDocState(doc), doc };
}

/** The state in words: ".planning/STACK-CHOICE.md is <this>". */
export function stackWhat(state: StackState): string {
  switch (state) {
    case 'missing':
      return 'missing';
    case 'stub':
      return 'not filled yet (still the stub, or no part with a choice)';
    case 'unapproved':
      return 'filled, but the owner has not said yes yet (no approved: line)';
    case 'changed':
      return 'changed after the owner approved it (the parts no longer match hash:)';
    case 'ok':
      return 'approved by the owner';
  }
}

/** phase numbers compared as numbers (08 = 8, 02.1 = 2.1) */
const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(Number.parseInt(x, 10)))
    .join('.');

/** the phase's ROADMAP title ('' = not on the roadmap) */
function phaseTitle(checkout: string, n: string): string {
  let road = '';
  try {
    road = lf(readFileSync(`${checkout}/.planning/ROADMAP.md`, 'utf8'));
  } catch {
    return '';
  }
  return roadmapPhaseTitles(road).find((p) => normN(p.n) === normN(n))?.title ?? '';
}

/** a `*-SUMMARY.md` in the phase folder: something was executed */
function executed(pd: string): boolean {
  if (pd === '') return false;
  try {
    return readdirSync(pd).some((f) => f.endsWith('-SUMMARY.md'));
  } catch {
    return false;
  }
}

export type StackStep = { open: boolean; state: StackState };

/**
 * THE answer to "is phase N's `stack` step open" (checkout = the phase's own checkout, pd = its
 * folder or ''): the phase's ROADMAP title is a Foundation title, the main checkout has no code
 * yet, the checkout's STACK-CHOICE.md is not `ok`, and nothing was executed (no *-SUMMARY.md).
 * Every other phase, a repo with code, a repo with no Foundation phase: closed.
 */
export function stackStep(checkout: string, pd: string, n: string, main: string = findMain(checkout) || checkout): StackStep {
  const state = stackState(checkout);
  if (state === 'ok') return { open: false, state };
  if (!isReservedTitle(RESERVED_FOUNDATION, phaseTitle(checkout, n))) return { open: false, state };
  if (executed(pd)) return { open: false, state };
  if (repoHasCode(main)) return { open: false, state };
  return { open: true, state };
}

export type StackCarry = {
  /** the phase builds the owner's approved stack: discuss and the plan name the choice file */
  applies: boolean;
  /** the `stack-context` step: CONTEXT.md is there, no plan yet, and it does not name the current approval */
  open: boolean;
  why: string;
  /** the line CONTEXT.md carries for the current approval ('' when the step does not apply) */
  line: string;
};

/** how much of the approved `hash:` CONTEXT.md names: the first 12 characters (more may be written) */
export const STACK_HASH_SHORT = 12;

/** the line a phase's CONTEXT.md carries for the owner's current approval of the stack */
export function stackContextLine(hash: string): string {
  return `Stack: ${STACK_FILE} @ ${hash.slice(0, STACK_HASH_SHORT)}`;
}

/**
 * THE answer to "does the owner's approved stack reach this phase's discuss and plan" (checkout =
 * the phase's own checkout, pd = its folder or '', P = the folder's prefix). It applies to the
 * phase the `stack` step was for (a Foundation title, no code in the main checkout) once the
 * choice is `ok`. It is open when `<P>-CONTEXT.md` is there, no plan exists yet, and CONTEXT.md
 * has no line naming STACK-CHOICE.md together with the approval it was written from: a hex word of
 * at least 12 characters (STACK_HASH_SHORT) on that line that starts the current `hash:` (the
 * line `stackContextLine` gives, `Stack: .planning/STACK-CHOICE.md @ <first 12 of hash:>`). So a
 * re-approval after discuss opens the step again: the old parts in CONTEXT.md are replaced.
 * gsd-core's planner reads CONTEXT.md, never the choice file. Never open once a plan exists.
 * Unlike stackStep it never refuses discuss (discuss writes CONTEXT.md); under `flow = strict` the
 * guard refuses `/gsd-plan-phase` only.
 */
export function stackCarry(checkout: string, pd: string, n: string, P: string, main: string = findMain(checkout) || checkout): StackCarry {
  const none: StackCarry = { applies: false, open: false, why: '', line: '' };
  if (!isReservedTitle(RESERVED_FOUNDATION, phaseTitle(checkout, n))) return none;
  const sr = stackRead(checkout);
  if (sr.state !== 'ok') return none;
  if (repoHasCode(main)) return none;
  const hash = sr.doc.hash.toLowerCase();
  const line = stackContextLine(hash);
  const quiet: StackCarry = { applies: true, open: false, why: '', line };
  if (pd === '') return quiet;
  let files: string[] = [];
  try {
    files = readdirSync(pd);
  } catch {
    return quiet;
  }
  const planRe = new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  if (files.some((f) => planRe.test(f))) return quiet;
  let ctx: string;
  try {
    ctx = readFileSync(`${pd}/${P}-CONTEXT.md`, 'utf8');
  } catch {
    return quiet;
  }
  const base = STACK_FILE.slice(STACK_FILE.lastIndexOf('/') + 1);
  const named = lf(ctx)
    .split('\n')
    .filter((l) => l.includes(base));
  if (named.length === 0) return { applies: true, open: true, why: `${P}-CONTEXT.md does not name ${STACK_FILE}: the owner's approved stack is not in its locked decisions`, line };
  const words = named.flatMap((l) => (l.match(/[0-9a-fA-F]+/g) ?? []).filter((w) => w.length >= STACK_HASH_SHORT));
  if (words.some((w) => hash.startsWith(w.toLowerCase()))) return quiet;
  if (words.length === 0) return { applies: true, open: true, why: `${P}-CONTEXT.md names ${STACK_FILE} but not the approval it was written from (no "${line}" line)`, line };
  return { applies: true, open: true, why: `${P}-CONTEXT.md names an older approval of ${STACK_FILE}: the owner approved the stack again after it was written`, line };
}
