// src/foreman-level.ts — brave or careful: how many questions gsdt-foreman may answer itself. Pure functions, so that each rule can be
// tried alone and replayed on saved questions. docs/plan-fewer-questions.md §4. Tests: tests/ts/p22-foreman.test.ts.
import { lf } from './common.ts';
import type { Ask } from './questions.ts';

export type Level = 'brave' | 'careful';
/** the five fixed lines of the requirements sheet, as the job of `approve` writes them */
export const CLASSES = ['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'] as const;
export type Class = (typeof CLASSES)[number];
export type Leveled = { level: Level; why: string; /** the classes the owner knew as yes at their yes */ known: Class[] };

/** brave only when each of the five lines is there once, says `no` and why, and nothing of the owner calls the phase important */
export function levelOf(sheet: string): Leveled {
  const [above = '', ...below] = lf(sheet).split(/^## Your answers[ \t]*$/m);
  const known: Class[] = [], why: string[] = [];
  for (const name of CLASSES) {
    const lines = above.split('\n').filter((l) => l.replace(/^[\s>*_-]+/, '').toLowerCase().startsWith(name.toLowerCase()));
    const read = lines.map((l) => new RegExp(`^${name}: (yes|no) — (\\S.*?)\\s*$`).exec(l));
    if (read.some((m) => m?.[1] === 'yes')) known.push(name);
    if (lines.length !== 1) why.push(lines.length === 0 ? `no line for ${name}` : `${lines.length} lines for ${name}`);
    else if (read[0] === null) why.push(`the line for ${name} is not in the form`);
    else if (read[0]?.[1] === 'yes') why.push(`${name}: yes — ${read[0][2]}`);
  }
  if (/\b(important|careful|critical)\b/i.test(below.join('\n').split(/^## /m)[0] ?? '')) why.push('your answers on the sheet call the phase important');
  return why.length === 0 ? { level: 'brave', why: 'all five lines of the sheet say no', known } : { level: 'careful', why: why.join('; '), known };
}

/** what `gsdt-reqs approve` wrote; no line, or one that is not clear, is careful */
export function approvalLevel(approval: string): Leveled {
  const t = lf(approval), lines = t.match(/^level:.*$/gm) ?? [];
  const known = (/^known: (.*)$/m.exec(t)?.[1] ?? '').split(', ').filter((x): x is Class => (CLASSES as readonly string[]).includes(x));
  const m = lines.length === 1 ? /^level: (brave|careful) — (.*)$/.exec(lines[0] as string) : null;
  return m === null ? { level: 'careful', why: 'the yes to the requirements says no level', known } : { level: m[1] as Level, why: m[2] as string, known };
}

// short on purpose: a path says little, and a hit only makes the foreman ask more
const DANGER: [Class, RegExp][] = [
  ['Deleting or moving stored data', /(^|\/)(migrations?|migrate|prisma|drizzle|alembic)\/|\.sql$|(^|\/)schema\.(prisma|rb|ts)$/i],
  ['Payments', /(^|[/._-])(payments?|billing|checkout|stripe|paypal)([/._-]|$)/i],
  ['Sign-in or rights', /(^|[/._-])(auth|login|logout|signin|sign[_-]in|signup|sessions?|passwords?|permissions?|roles?|rbac)([/._-]|$)/i],
];
/** the first path of a class that the owner did not know as yes */
export function dangerIn(files: string[], known: string[]): { cls: Class; file: string } | null {
  for (const file of files.filter((f) => !f.startsWith('.planning/'))) {
    const words = file.replace(/([a-z0-9])([A-Z])/g, '$1-$2'); // LoginForm is login too
    for (const [cls, re] of DANGER) if (!known.includes(cls) && (re.test(file) || re.test(words))) return { cls, file };
  }
  return null;
}
/** the files a PLAN.md names in its frontmatter */
export function plannedFiles(plan: string): string[] {
  const front = /^---\n([\s\S]*?)\n---/.exec(lf(plan))?.[1] ?? '';
  return [...front.matchAll(/^files_(?:modified|deleted):[ \t]*(\[.*\]|(?:\n[ \t]*-.*)*)/gm)]
    .flatMap((m) => (m[1] as string).replace(/^\[|\]$/g, '').split(/,|\n/))
    .map((x) => x.replace(/^[ \t]*-/, '').trim().replace(/^["']|["']$/g, '')).filter((x) => x !== '');
}

// ── one stop at the end ─────────────────────────────────────────────────────
const PLAIN_YES = /^(yes|agreed|yes, agreed)[.!]?$/i;
/** After the build, the yes to the changed words and the yes to the screens are one question when nothing else stands between: the job asks
    that one thing, advises a plain yes to it, and the pictures are ready to be asked about (`gate`, `review`: as for ui-approve). `open` =
    questions the owner has not answered; `fresh` = only new points of the sheet are to be asked. */
export function joinsScreens(f: { built: boolean; asks: Ask[]; open: number; gate: string; review: string; fresh: number }): boolean {
  const q = f.asks[0], yes = q?.options.filter((o) => o.records === 'screens_agreed') ?? [];
  return f.built && f.asks.length === 1 && f.open === 0 && f.gate === 'ui-approve' && f.review === '' && f.fresh === 0 && yes.length === 1
    && yes[0]?.also === undefined && PLAIN_YES.test(yes[0]?.label.trim() ?? '') && q !== undefined && q.options[q.recommended - 1] === yes[0] && q.options.every((o) => o === yes[0] || o.records === undefined);
}
