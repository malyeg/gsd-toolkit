// src/personas.ts — the project's personas (docs/plan-film.md §1): one file per project,
// `.planning/PERSONAS.md`, committed. The people who use the app (name, role, jobs, device,
// language), their world (the places, records and real-looking values around them) and the
// caption rules (prose for the agent, and `never say:` words that a caption may not hold). The
// agent drafts it from the knowledge base; nobody approves it; the owner edits it when they like.
// No secrets ever: a password is `{env:NAME}` in a film file's sign-in, never here.
//
// `personasState` is THE answer to "does this project have personas" (missing → stub → ok);
// `personasParse` is the one parser. gsdt-personas, gsdt-film (the lint, src/film.ts) and the owner test's room
// (src/accept.ts) ask them;
// never re-derive them in a caller.
import { readFileSync } from 'node:fs';
import { lf } from './common.ts';

export const PERSONAS_FILE = '.planning/PERSONAS.md';
/** the stub marker line: the file is not filled while it is there */
export const PERSONAS_STUB = '<!-- gsd:personas-stub';

export const PERSONAS_STUB_TEXT = `# Personas

${PERSONAS_STUB} — delete this line once the people below are filled in -->

<!--
The people who use the app, the world around them, and the rules for captions.
The videos of each phase (gsdt-film) are made from this file. Nobody approves
it; edit it whenever you like.

One line per person, under ## People:
  - <Name>: <role> — jobs: <job>, <job>; device: <device>; language: <code>
One line per thing in their world, under ## World (the same kind may repeat):
  - <kind>: <value>
For example:
  - Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en
  - clinic: Green Valley Clinic, 14 Garden Road
Values look real (names, places, prices, dates), never like test data.
Under ## Rules, prose for the agent, and the words a caption must never hold:
  - never say: <word>, <word>
No secrets here: a password is {env:NAME} in a film file's sign-in.
-->

## People

## World

## Rules
`;

export type PersonasState = 'missing' | 'stub' | 'ok';

/** a person line: `- <Name>: <role> — <key>: <value>; <key>: <value>` */
export type Person = {
  /** the id: unique, compared case-insensitively */
  name: string;
  role: string;
  /** `jobs:` split on commas ([] = none) */
  jobs: string[];
  /** `device:` ('' = none) */
  device: string;
  /** `language:` ('' = none) */
  language: string;
  /** every other `key: value`, kept as text */
  other: Record<string, string>;
  /** the line, 1-based */
  line: number;
};
/** a world line: `- <kind>: <value>` */
export type WorldLine = { kind: string; value: string; line: number };
/** a rule line: prose (a `never say:` line too) */
export type RuleLine = { text: string; line: number };
export type PersonasProblem = { line: number; msg: string };
export type Personas = {
  /** the stub marker line is still there */
  stub: boolean;
  people: Person[];
  world: WorldLine[];
  rules: RuleLine[];
  /** the words of every `- never say:` rule, in order, lower case */
  neverSay: string[];
  /** `## Film` `versions:` (part 4 of the plan; [] = none) */
  versions: string[];
  problems: PersonasProblem[];
};

/** the lines of a text with every HTML comment blanked (the line count kept) */
export function stripComments(text: string): string[] {
  return lf(text)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, (m) => m.replace(/[^\n]/g, ''))
    .split('\n');
}

const KNOWN = new Set(['jobs', 'device', 'language']);

/** THE parser of PERSONAS.md. Lines outside ## People, ## World, ## Rules and ## Film are not read. */
export function personasParse(text0: string): Personas {
  const text = lf(text0);
  const stub = text.split('\n').some((l) => l.trim().startsWith(PERSONAS_STUB));
  const d: Personas = { stub, people: [], world: [], rules: [], neverSay: [], versions: [], problems: [] };
  const bad = (line: number, msg: string): void => void d.problems.push({ line, msg });
  let section = '';
  let fence = false;
  const ls = stripComments(text);
  for (let i = 0; i < ls.length; i++) {
    const raw = ls[i] as string;
    const ln = i + 1;
    if (/^[ \t]*(```|~~~)/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = /^##[ \t]+(.*?)[ \t]*$/.exec(raw);
    if (h) {
      section = (h[1] as string).toLowerCase();
      continue;
    }
    if (section === 'film') {
      const v = /^[ \t]*(?:[-*][ \t]+)?versions:[ \t]*(.*?)[ \t]*$/i.exec(raw);
      if (v) d.versions = (v[1] as string).split(',').map((x) => x.trim()).filter((x) => x !== '');
      continue;
    }
    const li = /^[ \t]*[-*][ \t]+(.*?)[ \t]*$/.exec(raw);
    if (!li) continue;
    const item = li[1] as string;
    if (section === 'people') {
      const c = item.indexOf(':');
      const name = c < 0 ? '' : item.slice(0, c).trim();
      if (name === '') {
        bad(ln, `not a person line (- <Name>: <role> — jobs: …; device: …; language: …): ${item}`);
        continue;
      }
      let rest = item.slice(c + 1).trim();
      let keys = '';
      const dm = /(?:^|\s)—(?:\s|$)/.exec(rest);
      if (dm) {
        keys = rest.slice(dm.index + dm[0].length).trim();
        rest = rest.slice(0, dm.index).trim();
      }
      const p: Person = { name, role: rest, jobs: [], device: '', language: '', other: {}, line: ln };
      if (rest === '') bad(ln, `${name} has no role (- ${name}: <role> — …)`);
      for (const seg of keys.split(';').map((s) => s.trim()).filter((s) => s !== '')) {
        const kv = /^([^:]+?)[ \t]*:[ \t]*(.*)$/.exec(seg);
        if (!kv || (kv[1] as string).trim() === '') {
          bad(ln, `${name}: "${seg}" is not <key>: <value>`);
          continue;
        }
        const k = (kv[1] as string).trim().toLowerCase();
        const v = (kv[2] as string).trim();
        if (k === 'jobs') p.jobs = v.split(',').map((x) => x.trim()).filter((x) => x !== '');
        else if (k === 'device') p.device = v;
        else if (k === 'language') p.language = v;
        else p.other[(kv[1] as string).trim()] = v;
      }
      const twin = d.people.find((o) => o.name.toLowerCase() === name.toLowerCase());
      if (twin) bad(ln, `two people are called "${name.toLowerCase()}" (lines ${twin.line} and ${ln}): a name is the id, keep it unique`);
      d.people.push(p);
    } else if (section === 'world') {
      const kv = /^([^:]+?)[ \t]*:[ \t]*(.*)$/.exec(item);
      if (!kv || (kv[1] as string).trim() === '' || (kv[2] as string).trim() === '') {
        bad(ln, `not a world line (- <kind>: <value>): ${item}`);
        continue;
      }
      d.world.push({ kind: (kv[1] as string).trim(), value: (kv[2] as string).trim(), line: ln });
    } else if (section === 'rules') {
      d.rules.push({ text: item, line: ln });
      const ns = /^never say[ \t]*:[ \t]*(.*)$/i.exec(item);
      if (ns) for (const w of (ns[1] as string).split(',').map((x) => x.trim().toLowerCase()).filter((x) => x !== '')) if (!d.neverSay.includes(w)) d.neverSay.push(w);
    }
  }
  return d;
}

/** what is wrong with the file, each with its line (a duplicate name, a person with no role, …) */
export function personasProblems(d: Personas): PersonasProblem[] {
  return d.problems;
}

/** the names of the people, in order */
export function personaNames(d: Personas): string[] {
  return d.people.map((p) => p.name);
}

/** the person called `name` (case-insensitive), or null */
export function personaFind(d: Personas, name: string): Person | null {
  const n = name.trim().toLowerCase();
  return d.people.find((p) => p.name.toLowerCase() === n) ?? null;
}

/** a person as the one line of the file's shape, to paste (`gsdt-personas show`): it reads back the same */
export function personaLine(p: Person): string {
  const keys = [...(p.jobs.length > 0 ? [`jobs: ${p.jobs.join(', ')}`] : []), ...(p.device !== '' ? [`device: ${p.device}`] : []), ...(p.language !== '' ? [`language: ${p.language}`] : []), ...Object.entries(p.other).map(([k, v]) => `${k}: ${v}`)];
  return `${p.name}: ${p.role}${keys.length > 0 ? ` — ${keys.join('; ')}` : ''}`;
}

/** the `never say` words, lower case */
export function neverSay(d: Personas): string[] {
  return d.neverSay;
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** the first `never say` word `text` holds as a whole word, any case ('' = none): `she` never matches `shelf` */
export function neverSayHit(text: string, words: string[]): string {
  for (const w of words) {
    if (w === '') continue;
    if (new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(w).replace(/ +/g, '\\s+')}(?![\\p{L}\\p{N}_])`, 'iu').test(text)) return w;
  }
  return '';
}

/** The state of a parsed file (see personasState). */
export function personasDocState(d: Personas): Exclude<PersonasState, 'missing'> {
  return d.stub || d.people.length === 0 ? 'stub' : 'ok';
}

function readPersonas(checkout: string): string | null {
  try {
    return readFileSync(`${checkout}/${PERSONAS_FILE}`, 'utf8');
  } catch {
    return null;
  }
}

/** THE answer: missing → stub (the stub line, or no person) → ok, for the checkout's own file. */
export function personasState(checkout: string): PersonasState {
  return personasRead(checkout).state;
}

/** The file, its parse and its text ('missing' with an empty doc and '' when there is none). */
export function personasRead(checkout: string): { state: PersonasState; doc: Personas; text: string } {
  const t = readPersonas(checkout);
  const doc = personasParse(t ?? '');
  return { state: t === null ? 'missing' : personasDocState(doc), doc, text: lf(t ?? '') };
}

/** The state in words: ".planning/PERSONAS.md is <this>". */
export function personasWhat(state: PersonasState): string {
  switch (state) {
    case 'missing':
      return 'missing';
    case 'stub':
      return 'not filled yet (still the stub, or no person under ## People)';
    case 'ok':
      return 'filled';
  }
}
