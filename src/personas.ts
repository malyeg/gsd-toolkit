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
  /** `name[<version>]: <name>` — the name a version's captions show (the steps still say `name`) */
  names: Record<string, string>;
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
/** a `do:` step of a version line: run off camera after each scene's sign-in */
export type FilmVersionStep = { verb: string; arg: string; line: number };
/**
 * `## Film` `- <name>: locale=<tag>; scheme=dark|light; do: <step>` — how the browser is put into
 * that version (docs/plan-film.md §6): the context's locale and color scheme, and steps run off
 * camera right after the sign-in of every scene (an app that needs a click to switch).
 */
export type FilmVersionLine = {
  name: string;
  /** a BCP 47 tag ('' = the persona's language, as for the base) */
  locale: string;
  /** '' = the browser's default */
  scheme: '' | 'dark' | 'light';
  steps: FilmVersionStep[];
  line: number;
};
/** the reserved name of the default video */
export const FILM_VERSION_BASE = 'base';
/** the off-camera step words (the walk's five, as a sign-in; a test holds them equal to TASK_VERBS) */
export const FILM_VERSION_VERBS = ['click', 'fill', 'select', 'press', 'see'];
export type Personas = {
  /** the stub marker line is still there */
  stub: boolean;
  people: Person[];
  world: WorldLine[];
  rules: RuleLine[];
  /** the words of every `- never say:` rule, in order, lower case */
  neverSay: string[];
  /** `## Film` `versions:` (docs/plan-film.md §6; [] = none: one video, the base) */
  versions: string[];
  /** the line of `versions:` (0 = none) */
  versionsLine: number;
  /** `## Film` `- <name>: …`, in file order */
  versionLines: FilmVersionLine[];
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
  const d: Personas = { stub, people: [], world: [], rules: [], neverSay: [], versions: [], versionsLine: 0, versionLines: [], problems: [] };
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
      if (v) {
        d.versions = (v[1] as string).split(',').map((x) => x.trim()).filter((x) => x !== '');
        d.versionsLine = ln;
        continue;
      }
      const vl = /^[ \t]*[-*][ \t]+([^:]+?)[ \t]*:[ \t]*(.*?)[ \t]*$/.exec(raw);
      if (vl) d.versionLines.push(versionLine(vl[1] as string, vl[2] as string, ln, bad));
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
      const p: Person = { name, role: rest, jobs: [], device: '', language: '', names: {}, other: {}, line: ln };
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
        else if (/^name\[[^\]]+\]$/.test(k)) p.names[k.slice(5, -1).trim()] = v;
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

const LOCALE_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** one `- <name>: <key>=<value>; do: <step>; …` line of ## Film */
function versionLine(name: string, rest: string, ln: number, bad: (line: number, msg: string) => void): FilmVersionLine {
  const v: FilmVersionLine = { name, locale: '', scheme: '', steps: [], line: ln };
  const segs = rest.split(';').map((x) => x.trim()).filter((x) => x !== '');
  if (segs.length === 0) bad(ln, `${name}: says nothing — write how the browser is put into it (locale=<tag>; scheme=dark|light; do: <step>)`);
  for (const seg of segs) {
    const step = /^do[ \t]*:[ \t]*(.*)$/i.exec(seg);
    if (step) {
      const st = /^([A-Za-z]+)[ \t]*:[ \t]*(.*)$/.exec((step[1] as string).trim());
      if (!st) {
        bad(ln, `${name}: do: is one step (do: click: <name>), not "${(step[1] as string).trim()}"`);
        continue;
      }
      const verb = (st[1] as string).toLowerCase();
      const arg = (st[2] as string).trim();
      if (!FILM_VERSION_VERBS.includes(verb)) bad(ln, `${name}: do: "${verb}" is not an off-camera step (${FILM_VERSION_VERBS.join(', ')})`);
      else if (arg === '') bad(ln, `${name}: do: ${verb}: needs a name`);
      else if ((verb === 'fill' || verb === 'select') && !/[^ \t][ \t]+=[ \t]*/.test(arg)) bad(ln, `${name}: do: ${verb}: needs "<field> = <value>"`);
      v.steps.push({ verb, arg, line: ln });
      continue;
    }
    const kv = /^([A-Za-z]+)[ \t]*=[ \t]*(.*)$/.exec(seg);
    const k = kv ? (kv[1] as string).toLowerCase() : '';
    const val = kv ? (kv[2] as string).trim() : '';
    if (k === 'locale') {
      if (!LOCALE_RE.test(val)) bad(ln, `${name}: locale= is a language tag (ar-EG, en), not "${val}"`);
      else v.locale = val;
    } else if (k === 'scheme') {
      if (val !== 'dark' && val !== 'light') bad(ln, `${name}: scheme= is dark or light, not "${val}"`);
      else v.scheme = val;
    } else bad(ln, `${name}: "${seg}" is not locale=, scheme= or do: <step>`);
  }
  return v;
}

/** the problems of ## Film: the names of versions:, and a line for each (and only for those) */
function versionProblems(d: Personas): PersonasProblem[] {
  const out: PersonasProblem[] = [];
  const ln = d.versionsLine;
  const seen = new Set<string>();
  for (const n of d.versions) {
    if (n === FILM_VERSION_BASE) out.push({ line: ln, msg: `versions: "${n}" is the default video's name — the default is always filmed; list only the extra ones` });
    else if (/[A-Z]/.test(n) && /^[A-Za-z0-9-]+$/.test(n)) out.push({ line: ln, msg: `versions: "${n}" — a version's name is lower case (${n.toLowerCase()})` });
    else if (!/^[a-z0-9][a-z0-9-]*$/.test(n)) out.push({ line: ln, msg: `versions: "${n}" — a version's name is letters, digits and - (ar, dark, ar-dark)` });
    if (seen.has(n)) out.push({ line: ln, msg: `versions: "${n}" is listed twice` });
    seen.add(n);
  }
  for (const n of d.versions) {
    if (n === FILM_VERSION_BASE) continue;
    if (!d.versionLines.some((v) => v.name === n)) out.push({ line: ln, msg: `the version ${n} has no line (- ${n}: locale=<tag>; scheme=dark|light; do: <step>): the runner would not know what makes it different` });
  }
  const lines = new Set<string>();
  for (const v of d.versionLines) {
    if (!d.versions.includes(v.name)) out.push({ line: v.line, msg: `a line for "${v.name}", which versions: does not list${d.versions.length > 0 ? ` (${d.versions.join(', ')})` : ''}` });
    else if (lines.has(v.name)) out.push({ line: v.line, msg: `two lines for the version ${v.name}` });
    lines.add(v.name);
  }
  return out;
}

/** what is wrong with the file, each with its line (a duplicate name, a person with no role, a version with no line, a name[x] for no version, …) */
export function personasProblems(d: Personas): PersonasProblem[] {
  const names = d.people.flatMap((p) => Object.keys(p.names).filter((v) => !d.versions.includes(v)).map((v) => ({ line: p.line, msg: `${p.name}: name[${v}] — ${v} is not a version of ## Film (versions: ${d.versions.join(', ') || 'none'})` })));
  return [...d.problems, ...versionProblems(d), ...names].sort((a, b) => a.line - b.line);
}

/** the name a person goes by in version `version` (`name[<version>]:`, else the name) */
export function personaName(p: Person, version: string): string {
  return version !== '' ? (p.names[version] ?? p.name) : p.name;
}

/**
 * What of PERSONAS.md a film is filmed from (its result's `film:` hash, docs/plan-film.md §6): the
 * `## People`, `## World` and `## Rules` sections (comments left out), and for a version its own
 * `## Film` line. So declaring a version, or adding another, never makes a filmed video stale.
 */
export function personasFilmText(text: string, version = ''): string {
  const out: string[] = [];
  let section = '';
  for (const raw of stripComments(text)) {
    const h = /^##[ \t]+(.*?)[ \t]*$/.exec(raw);
    if (h) {
      section = (h[1] as string).toLowerCase();
      if (['people', 'world', 'rules'].includes(section)) out.push(raw);
      continue;
    }
    if (['people', 'world', 'rules'].includes(section)) out.push(raw.replace(/[ \t]+$/, ''));
    else if (section === 'film' && version !== '') {
      const vl = /^[ \t]*[-*][ \t]+([^:]+?)[ \t]*:/.exec(raw);
      if (vl && (vl[1] as string) === version) out.push(`## Film: ${raw.trim()}`);
    }
  }
  return out.join('\n');
}

/** the line of version `name` (null = none) */
export function personasVersion(d: Personas, name: string): FilmVersionLine | null {
  return d.versionLines.find((v) => v.name === name) ?? null;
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
  const keys = [...(p.jobs.length > 0 ? [`jobs: ${p.jobs.join(', ')}`] : []), ...(p.device !== '' ? [`device: ${p.device}`] : []), ...(p.language !== '' ? [`language: ${p.language}`] : []), ...Object.entries(p.names).map(([v, n]) => `name[${v}]: ${n}`), ...Object.entries(p.other).map(([k, v]) => `${k}: ${v}`)];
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
