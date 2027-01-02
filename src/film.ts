// src/film.ts — a video of each phase (docs/plan-film.md §2, §3 without the browser): the film
// file `<P>-FILM.md` in the phase folder (the scenes of the main video and of the "other cases"
// video, in the walk's step words plus captions), its one parser (`filmParse`), its one lint
// (`filmProblems`), where the videos go (`filmDir`, `filmVideoName`), the result file
// `<P>-FILM-RESULT.md` (`filmResultText` / `filmResultParse`, written by the runner only) and
// `filmState`, THE answer to "has this phase been filmed, and is the film current".
//
// The runner (the browser, the recording, ffmpeg) is src/film-run.ts; it is handed a `FilmJob`
// built by gsdt-film run and codes against the types here. gsdt-film asks these functions; never
// re-derive them in a caller. The personas the scenes are played by are src/personas.ts.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { acceptUrlLocal } from './accept.ts';
import { textCheck } from './film-checks.ts';
import { resolveUrl } from './commands/ui.ts';
import { confGet, findMain, isDir, isFile, lf } from './common.ts';
import { PERSONAS_FILE, neverSayHit, personaFind, personasFilmText, personasProblems, personasWhat, stripComments } from './personas.ts';
import type { Personas, PersonasState } from './personas.ts';
import { roadmapPhaseTitles } from './reserved.ts';
import { relUnder } from './spawn.ts';
import { TASK_VERBS, uiExempt, uiGates, uiInputsSame, uiInputsState, uiPhaseScreens } from './ui.ts';
import { redact } from './ui-check.ts';

/** `<P>` + this = the film file */
export const FILM_SUFFIX = '-FILM.md';
/** `<P>` + this = the result file (written by the runner only) */
export const FILM_RESULT_SUFFIX = '-FILM-RESULT.md';
/** the seed the film runs when the file names none */
export const FILM_SEED_DEFAULT = 'scripts/gsdt-film-seed.sh';
/**
 * the step words of a film: the walk's five (TASK_VERBS, src/ui.ts; a test holds them equal), then
 * the film's own three. Written out, not spread: src/common.ts imports this file (the finish's
 * warning), so nothing here may read an import while the modules load.
 */
export const FILM_VERBS = ['click', 'fill', 'select', 'press', 'see', 'say', 'go', 'hold'];
/** the longest `hold:` (ms) */
export const FILM_HOLD_MAX = 60000;
/** the viewport widths an `at:` may name */
export const FILM_AT_MIN = 320;
export const FILM_AT_MAX = 3840;

export type FilmPartKey = 'main' | 'other';

/** One step: `- <verb>: <arg>`, or `- [<Name>] <verb>: <arg>` for the second persona of a scene. */
export interface FilmStep {
  /** the persona who does it: '' = the scene's first (`as:`'s first name); a sign-in step is always '' */
  who: string;
  /** lower case: click | fill | select | press | see | say | go | hold (an unknown word is kept; the lint refuses it) */
  verb: string;
  /** as written, trimmed; `fill:`/`select:` split with `fieldValue` (src/ui-check.ts); `{env:NAME}` only in a sign-in `fill:` value */
  arg: string;
  /** 1-based line in the film file */
  line: number;
}

/** `## Sign in: <Name>`: run before each scene of that persona, off camera. */
export interface FilmSignIn {
  /** the persona, as written in the heading */
  name: string;
  /** the path it starts at ('' = none written; the lint refuses that) */
  start: string;
  steps: FilmStep[];
  line: number;
}

/** `### Scene: <title>` under `## Main` or `## Other cases`. */
export interface FilmScene {
  /** the title in lower case, runs of anything but letters and digits made one `-` (`filmSceneId`) */
  id: string;
  title: string;
  part: FilmPartKey;
  /** `as:` — one persona, or two side by side (the first is the one a step with no `[Name]` is for) */
  as: string[];
  /** the line of `as:` (0 = none) */
  asLine: number;
  /** `start:` — the path every persona of the scene opens ('' = none) */
  start: string;
  /** `start[<Name>]:` — the path for that persona, over `start:` */
  startFor: Record<string, string>;
  /** `fresh: yes` — run the seed again before this scene (default: once per video) */
  fresh: boolean;
  /** `at:` — the viewport width (null = the desktop pane) */
  at: number | null;
  steps: FilmStep[];
  line: number;
}

/** `## Main` or `## Other cases`: one video each. */
export interface FilmPart {
  key: FilmPartKey;
  /** `story:` — the line on the opening card ('' = none) */
  story: string;
  storyLine: number;
  scenes: FilmScene[];
  line: number;
}

/** what is wrong with a film (or its personas), for `gsdt-film check` and the runner's pre-flight */
export interface FilmProblem {
  /** the file, relative to the checkout ('' = the film file when the caller gave no name) */
  file: string;
  /** 1-based; 0 = the file as a whole */
  line: number;
  msg: string;
  /** a warning never fails `check` */
  level: 'error' | 'warn';
  /** the bad-take code when one applies (F8: a never-say word in a caption) */
  code?: string;
  /** set when `gsdt-film run` stops on it with exit 3 instead of 1 */
  reason?: 'no-personas' | 'no-url' | 'remote';
}

/** A parsed `<P>-FILM.md`. */
export interface Film {
  /** `title:` ('' = the phase's name, `filmTitle`) */
  title: string;
  /** `url:` ('' = the LAYOUT's `url:`, then `.gsd.conf` `ui_url`; `filmUrl` resolves it) */
  url: string;
  /** `seed:` — a command run in the checkout ('' = FILM_SEED_DEFAULT when the checkout has it) */
  seed: string;
  /** the reason of `seed: none <reason>` (null = no such line; '' = no reason, which the lint refuses) */
  seedNone: string | null;
  /** `app:` — where Playwright is ('' = as the UI check finds it) */
  app: string;
  /** `allow:` — texts the bad-take checks F2–F4 must not refuse here */
  allow: string[];
  /** `other:` — the words for "Other cases" on that video's card and in its file name ('' = those) */
  otherLabel: string;
  /** the line of each header key (0 = not written) */
  lines: { title: number; url: number; seed: number; app: number; other: number };
  signins: FilmSignIn[];
  /** null = no `## Main` (the lint refuses that) */
  main: FilmPart | null;
  /** null = no `## Other cases`: one video only */
  other: FilmPart | null;
  /** what the parser found wrong with the shape (the lint adds the meaning) */
  problems: FilmProblem[];
  /** lines with an `{env:…}` that is not in a sign-in `fill:` value */
  envMisuse: number[];
}

/** the result of one scene in `<P>-FILM-RESULT.md` */
export interface FilmSceneResult {
  id: string;
  part: FilmPartKey;
  /** true = in the video; false = left out (refused by a bad-take check, or could not be played) */
  filmed: boolean;
  /** the scene's length in the video (0 when left out) */
  seconds: number;
  /** the bad-take code (F1…F8) when left out ('' = none) */
  code: string;
  /** why it was left out ('' when filmed); redacted when written */
  why: string;
}
/** a video made */
export interface FilmVideoResult {
  part: FilmPartKey;
  /**
   * the mp4: its absolute path in a run; read from the result file, its file name in the film dir
   * (the file is committed, so it holds no machine path — `filmVideoPath` makes it whole again), or
   * the absolute path an older result wrote
   */
  path: string;
  seconds: number;
}
/** `<P>-FILM-RESULT.md`, written by the runner only (`filmResultWrite`) */
export interface FilmResult {
  /** clean = every scene filmed; incomplete = a scene was left out; error = could not run */
  status: 'clean' | 'incomplete' | 'error';
  /** what the film is current for when filmed (`filmCodeState`: the UI check's inputs hash without the seed script) */
  code: string;
  /** `filmHash` of the film file and the personas file when filmed */
  film: string;
  /** when (local time, `YYYY-MM-DD HH:MM`) */
  taken: string;
  /** status error: `<reason word>: <detail>` ('' otherwise) */
  reason: string;
  scenes: FilmSceneResult[];
  videos: FilmVideoResult[];
}

/**
 * What `gsdt-film run` hands the runner (`runFilm` in src/film-run.ts): everything is resolved and
 * the lint passed. The runner reads no phase file itself; it writes `resultFile` (through
 * `filmResultWrite`) and the videos under `filmDir`, and returns the exit code (0 every scene
 * filmed, 1 a scene left out, 3 could not run — it prints `reason=<word>` as gsdt-film does).
 */
export interface FilmJob {
  /** the checkout the phase folder is in (the seed runs here) */
  checkout: string;
  /** its main checkout */
  main: string;
  /** the phase number as typed, its folder and the folder's prefix (`03`, `03.1`) */
  n: string;
  pd: string;
  p: string;
  /** the film file and the result file (absolute) */
  filmFile: string;
  resultFile: string;
  film: Film;
  personas: Personas;
  /** the app, resolved and on this machine, no trailing `/` */
  url: string;
  /** the video's title (`title:`, else the phase's name) */
  title: string;
  /** the seed command ('' = none: `seed: none <reason>`) */
  seed: string;
  /** where the videos go (outside the repo) and their full paths */
  filmDir: string;
  videos: { main: string; other: string };
  /** filters: '' = every part / every scene */
  part: FilmPartKey | '';
  scene: string;
  /** what the result file records: `code:` and `film:` */
  code: string;
  filmHash: string;
  /** the environment: `{env:NAME}` values are read from here (`filmSecrets`), and the seed runs with it */
  env: NodeJS.ProcessEnv;
  /** the version filmed ('' = the base, the default video); its raw takes go to `<film dir>/.raw/<P>.<version>/` */
  version: string;
  /** how the browser is put into the version (`## Film` of the personas); all empty for the base */
  look: FilmLook;
}

/** a version's browser: the context's locale and color scheme, the `do:` steps run off camera after each sign-in */
export interface FilmLook {
  /** '' = the persona's language */
  locale: string;
  scheme: '' | 'dark' | 'light';
  /** the steps, each with its line in PERSONAS.md */
  steps: FilmStep[];
  /** the version's line in PERSONAS.md (0 = the base) */
  line: number;
}

/** the base's look: nothing changed */
export const FILM_LOOK_BASE: FilmLook = { locale: '', scheme: '', steps: [], line: 0 };

/** what `gsdt-film journey` hands the runner (`runJourneys`): every scene is filmed and its take is there */
export interface JourneyJob {
  checkout: string;
  /** a folder with Playwright to draw the opening card (GSD_PLAYWRIGHT_ROOT, else a film's app:, else as the UI check finds it) */
  app: string;
  filmDir: string;
  version: string;
  journeys: Array<{ name: string; story: string; takes: string[]; out: string; sheet: string }>;
  env: NodeJS.ProcessEnv;
}

// ── the parser ──────────────────────────────────────────────────────────────

/** a scene's id: its title in lower case, runs of anything but letters and digits made one `-`, trimmed */
export function filmSceneId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

const STEP_RE = /^- (?:\[([^\]]*)\][ \t]*)?([A-Za-z]+):[ \t]*(.*?)[ \t]*$/;
const ENV_RE = /\{env:/;
const fillValue = (arg: string): string => {
  const m = /^(.*?[^ \t])[ \t]+=[ \t]*(.*)$/.exec(arg);
  return m ? (m[2] as string) : '';
};

/** THE parser of `<P>-FILM.md`. CRLF or LF; HTML comments and fenced blocks are not read. */
export function filmParse(text: string): Film {
  const f: Film = { title: '', url: '', seed: '', seedNone: null, app: '', allow: [], otherLabel: '', lines: { title: 0, url: 0, seed: 0, app: 0, other: 0 }, signins: [], main: null, other: null, problems: [], envMisuse: [] };
  const bad = (line: number, msg: string, level: 'error' | 'warn' = 'error'): void => void f.problems.push({ file: '', line, msg, level });
  let section: '' | 'head' | 'signin' | 'part' | 'skip' = 'head';
  let signin: FilmSignIn | null = null;
  let part: FilmPart | null = null;
  let scene: FilmScene | null = null;
  let fence = false;
  const ls = stripComments(text);
  for (let i = 0; i < ls.length; i++) {
    const l = (ls[i] as string).replace(/[ \t]+$/, '');
    const ln = i + 1;
    if (/^[ \t]*(```|~~~)/.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence || l.trim() === '') continue;
    const st = STEP_RE.exec(l);
    // {env:NAME} only in a sign-in fill: value
    if (ENV_RE.test(l)) {
      const okEnv = section === 'signin' && st !== null && (st[1] ?? '') === '' && (st[2] as string).toLowerCase() === 'fill' && !ENV_RE.test((st[3] as string).replace(fillValue(st[3] as string), ''));
      if (!okEnv) f.envMisuse.push(ln);
    }
    const h2 = /^## (.*)$/.exec(l);
    if (h2) {
      const h = (h2[1] as string).trim();
      signin = null;
      scene = null;
      part = null;
      const si = /^sign in\b[ \t]*:?[ \t]*(.*)$/i.exec(h);
      if (si) {
        const name = (si[1] as string).trim();
        if (name === '') {
          bad(ln, 'a sign-in heading names its persona: ## Sign in: <Name>');
          section = 'skip';
          continue;
        }
        const twin = f.signins.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (twin) bad(ln, `two ## Sign in sections for ${name} (lines ${twin.line} and ${ln})`);
        signin = { name, start: '', steps: [], line: ln };
        f.signins.push(signin);
        section = 'signin';
        continue;
      }
      const key: FilmPartKey | '' = /^main$/i.test(h) ? 'main' : /^other cases$/i.test(h) ? 'other' : '';
      if (key !== '') {
        if (f[key] !== null) bad(ln, `two ## ${key === 'main' ? 'Main' : 'Other cases'} sections`);
        part = { key, story: '', storyLine: 0, scenes: [], line: ln };
        if (f[key] === null) f[key] = part;
        section = 'part';
        continue;
      }
      section = 'skip';
      continue;
    }
    if (/^# /.test(l)) continue;
    const h3 = /^### (.*)$/.exec(l);
    if (h3) {
      scene = null;
      if (section !== 'part' || part === null) {
        if (/^scene\b/i.test((h3[1] as string).trim())) bad(ln, 'a scene goes under ## Main or ## Other cases');
        continue;
      }
      const sm = /^scene[ \t]*:[ \t]*(.*)$/i.exec((h3[1] as string).trim());
      if (!sm || (sm[1] as string).trim() === '') {
        bad(ln, `a scene heading is "### Scene: <title>": ${l}`);
        continue;
      }
      const title = (sm[1] as string).trim();
      scene = { id: filmSceneId(title), title, part: part.key, as: [], asLine: 0, start: '', startFor: {}, fresh: false, at: null, steps: [], line: ln };
      part.scenes.push(scene);
      continue;
    }
    if (section === 'head') {
      const kv = /^(title|url|seed|app|allow|other):[ \t]*(.*)$/i.exec(l);
      if (!kv) continue;
      const k = (kv[1] as string).toLowerCase();
      const v = (kv[2] as string).trim();
      if (k === 'allow') {
        if (v !== '') f.allow.push(v);
        continue;
      }
      if (k === 'seed') {
        const none = /^none\b[ \t]*(.*)$/i.exec(v);
        if (none) f.seedNone = (none[1] as string).trim();
        else f.seed = v;
      } else if (k === 'title') f.title = v;
      else if (k === 'url') f.url = v;
      else if (k === 'other') f.otherLabel = v;
      else f.app = v;
      f.lines[k as 'title' | 'url' | 'seed' | 'app' | 'other'] = ln;
      continue;
    }
    if (section === 'signin' && signin !== null) {
      const s = /^start:[ \t]*(.*)$/i.exec(l);
      if (s) {
        signin.start = (s[1] as string).trim();
        continue;
      }
      if (st) {
        if ((st[1] ?? '') !== '') bad(ln, `a sign-in step has no [Name]: it is ${signin.name}'s own`);
        signin.steps.push({ who: '', verb: (st[2] as string).toLowerCase(), arg: st[3] as string, line: ln });
      } else if (/^[-*] /.test(l)) bad(ln, `not a step (- <word>: <what>): ${l}`);
      continue;
    }
    if (section !== 'part' || part === null) continue;
    if (scene === null) {
      const s = /^story:[ \t]*(.*)$/i.exec(l);
      if (s) {
        part.story = (s[1] as string).trim();
        part.storyLine = ln;
      }
      continue;
    }
    const kv = /^(as|start|start\[([^\]]*)\]|fresh|at):[ \t]*(.*)$/i.exec(l);
    if (kv) {
      const k = (kv[1] as string).toLowerCase();
      const v = (kv[3] as string).trim();
      if (k === 'as') {
        scene.as = v.split(',').map((x) => x.trim()).filter((x) => x !== '');
        scene.asLine = ln;
      }
      else if (k === 'start') scene.start = v;
      else if (k.startsWith('start[')) {
        const who = (kv[2] as string).trim();
        if (who === '') bad(ln, 'start[<Name>]: names a persona of the scene');
        else scene.startFor[who] = v;
      } else if (k === 'fresh') {
        if (/^(yes|no)$/i.test(v)) scene.fresh = v.toLowerCase() === 'yes';
        else bad(ln, `fresh: is yes or no, not "${v}"`);
      } else {
        const w = Number(v.replace(/px$/, ''));
        if (/^[0-9]+(px)?$/.test(v) && w >= FILM_AT_MIN && w <= FILM_AT_MAX) scene.at = w;
        else bad(ln, `at: is one viewport width from ${FILM_AT_MIN} to ${FILM_AT_MAX}, not "${v}"`);
      }
      continue;
    }
    if (st) scene.steps.push({ who: (st[1] ?? '').trim(), verb: (st[2] as string).toLowerCase(), arg: st[3] as string, line: ln });
    else if (/^[-*] /.test(l)) bad(ln, `not a step (- <word>: <what>): ${l}`);
  }
  return f;
}

/** every scene, Main first */
export function filmScenes(f: Film): FilmScene[] {
  return [...(f.main?.scenes ?? []), ...(f.other?.scenes ?? [])];
}

/** the path persona `name` opens in `scene` ('' = none) */
export function filmSceneStart(scene: FilmScene, name: string): string {
  const k = Object.keys(scene.startFor).find((x) => x.toLowerCase() === name.toLowerCase());
  return k !== undefined ? (scene.startFor[k] as string) : scene.start;
}

// ── the lint ────────────────────────────────────────────────────────────────

/** where the app is: resolved, or why not */
export type FilmUrl = { ok: true; url: string } | { ok: false; error: string };

export type FilmLintOpts = {
  /** the app's address (`filmUrl`) */
  url: FilmUrl;
  /** the checkout has FILM_SEED_DEFAULT */
  seedFound: boolean;
  /** the film file's name in messages (relative to the checkout) */
  filmFile?: string;
};

const FILM_LIST = FILM_VERBS.join(', ');

/**
 * THE lint of a film (no browser): the parser's problems, the personas (the file `ok`, every name
 * known, a `[Name]` step for a persona of its scene, at most two per scene), the step words and
 * their values, the captions (no `never say` word: F8), `{env:…}` only in a sign-in `fill:` value,
 * a step and a caption in every scene (no caption = a warning), `## Main`, the app's address (on
 * this machine), and a seed. Sorted by file, then line.
 */
export function filmProblems(film: Film, personas: { state: PersonasState; doc: Personas }, opts: FilmLintOpts): FilmProblem[] {
  const file = opts.filmFile ?? '';
  const out: FilmProblem[] = film.problems.map((p) => ({ ...p, file }));
  const bad = (line: number, msg: string, extra: Partial<FilmProblem> = {}): void => void out.push({ file, line, msg, level: 'error', ...extra });
  const warn = (line: number, msg: string): void => void out.push({ file, line, msg, level: 'warn' });
  const pOk = personas.state === 'ok';
  if (!pOk) {
    out.push({ file: PERSONAS_FILE, line: 0, msg: `${PERSONAS_FILE} is ${personasWhat(personas.state)}: the scenes are played by its people (gsdt-personas init, then fill it)`, level: 'error', reason: 'no-personas' });
  } else {
    for (const p of personasProblems(personas.doc)) out.push({ file: PERSONAS_FILE, line: p.line, msg: p.msg, level: 'error' });
  }
  const known = (name: string): boolean => !pOk || personaFind(personas.doc, name) !== null;
  const notKnown = (name: string): string => `${name} is not in ${PERSONAS_FILE} (people: ${personas.doc.people.map((p) => p.name).join(', ') || 'none'})`;
  const words = personas.doc.neverSay;
  /** on camera: a text the bad-take check would refuse (F2–F4) — cheapest caught here */
  const onCamera = (line: number, text: string, what: string): void => {
    const t = textCheck(text, film.allow);
    if (t) out.push({ file, line, msg: `${t.code}: ${what} would be refused on camera — ${t.what.replace(' is on screen', '').replace('visible text ', 'it ')} (write real-looking data, or allow: when it is real here)`, level: 'warn', code: t.code });
  };
  const caption = (line: number, text: string): void => {
    const w = neverSayHit(text, words);
    if (w !== '') bad(line, `a caption holds "${w}", a never-say word of ${PERSONAS_FILE}`, { code: 'F8' });
    onCamera(line, text, 'this caption');
  };
  const stepCheck = (s: FilmStep, verbs: string[], where: string): void => {
    if (!verbs.includes(s.verb)) {
      if (where === 'signin' && FILM_VERBS.includes(s.verb)) bad(s.line, `a sign-in step must be one of ${TASK_VERBS.join(', ')} (it runs off camera), not ${s.verb}`);
      else bad(s.line, `"${s.verb}" is not a step (${FILM_LIST})`);
      return;
    }
    if (s.arg === '') {
      bad(s.line, `${s.verb}: needs ${s.verb === 'say' ? 'a caption' : s.verb === 'hold' ? 'a number of milliseconds' : s.verb === 'go' ? 'a path' : 'a name'}`);
      return;
    }
    if ((s.verb === 'fill' || s.verb === 'select') && !/[^ \t][ \t]+=[ \t]*/.test(s.arg)) bad(s.line, `${s.verb}: needs "<field> = <value>"`);
    else if (s.verb === 'hold' && !(/^[0-9]+$/.test(s.arg) && Number(s.arg) >= 1 && Number(s.arg) <= FILM_HOLD_MAX)) bad(s.line, `hold: is a whole number of milliseconds from 1 to ${FILM_HOLD_MAX}, not "${s.arg}"`);
    else if (s.verb === 'go' && !s.arg.startsWith('/')) bad(s.line, `go: is a URL path that begins with / (not "${s.arg}")`);
    else if (s.verb === 'say') caption(s.line, s.arg);
  };
  for (const ln of film.envMisuse) bad(ln, '{env:…} only in a sign-in fill: value (a secret is typed off camera, never shown or written)');
  // the sign-ins
  for (const si of film.signins) {
    if (!known(si.name)) bad(si.line, notKnown(si.name));
    if (si.start === '') bad(si.line, `Sign in: ${si.name} has no start: (the path where it begins, e.g. start: /sign-in)`);
    else if (!si.start.startsWith('/')) bad(si.line, `Sign in: ${si.name}: start: must be a URL path that begins with / (not "${si.start}")`);
    if (si.steps.length === 0) bad(si.line, `Sign in: ${si.name} has no step`);
    for (const s of si.steps) stepCheck(s, TASK_VERBS, 'signin');
  }
  // the parts
  if (film.main === null) bad(0, 'no ## Main: the main video\'s scenes go under ## Main');
  else if (film.main.scenes.length === 0) bad(film.main.line, '## Main has no scene (### Scene: <title>)');
  if (film.other !== null && film.other.scenes.length === 0) warn(film.other.line, '## Other cases has no scene: no second video (delete the heading, or add a scene)');
  for (const part of [film.main, film.other]) if (part !== null && part.story !== '') caption(part.storyLine, part.story);
  const ids = new Map<string, number>();
  for (const sc of filmScenes(film)) {
    if (sc.id === '') bad(sc.line, `a scene title needs a letter or a digit: ${sc.title}`);
    else if (ids.has(sc.id)) bad(sc.line, `two scenes have the id ${sc.id} (lines ${ids.get(sc.id)} and ${sc.line}): give them different titles`);
    else ids.set(sc.id, sc.line);
    if (sc.as.length === 0) bad(sc.line, `${sc.title}: no as: (one persona, or two: as: Mona, Karim)`);
    const asl = sc.asLine || sc.line;
    if (sc.as.length > 2) bad(asl, `${sc.title}: more than two personas in as: (${sc.as.join(', ')}) — a scene shows one, or two side by side`);
    for (const a of sc.as) if (!known(a)) bad(asl, notKnown(a));
    const inAs = (name: string): boolean => sc.as.some((a) => a.toLowerCase() === name.toLowerCase());
    for (const who of Object.keys(sc.startFor)) if (!inAs(who)) bad(sc.line, `${sc.title}: start[${who}]: ${who} is not one of the scene's personas (as: ${sc.as.join(', ')})`);
    const noStart = sc.as.filter((a) => filmSceneStart(sc, a) === '');
    if (noStart.length > 0 || (sc.as.length === 0 && sc.start === '')) bad(sc.line, `${sc.title} has no start:${noStart.length > 0 && sc.start === '' && sc.as.length > 1 ? ` for ${noStart.join(', ')}` : ''} (the path the scene opens, e.g. start: /rooms)`);
    for (const a of sc.as) {
      const s = filmSceneStart(sc, a);
      if (s !== '' && !s.startsWith('/')) bad(sc.line, `${sc.title}: start: must be a URL path that begins with / (not "${s}")`);
    }
    if (sc.steps.length === 0) bad(sc.line, `${sc.title} has no step`);
    else if (!sc.steps.some((s) => s.verb === 'say')) warn(sc.line, `${sc.title} has no say: (a caption tells the client what they see)`);
    for (const s of sc.steps) {
      if (s.who !== '' && !inAs(s.who)) bad(s.line, `[${s.who}]: not one of the scene's personas (as: ${sc.as.join(', ') || 'none'})`);
      stepCheck(s, FILM_VERBS, 'scene');
      if ((s.verb === 'fill' || s.verb === 'select') && /[^ \t][ \t]+=[ \t]*/.test(s.arg)) onCamera(s.line, fillValue(s.arg), `the value of this ${s.verb}:`);
    }
  }
  // the app and the seed
  if (!opts.url.ok) bad(film.lines.url, `no app address: ${opts.url.error}`, { reason: 'no-url' });
  else {
    const loc = acceptUrlLocal(opts.url.url);
    if (!loc.local) bad(film.lines.url, `the app at ${opts.url.url} is not this machine (${loc.host || 'not a URL'}): a film runs only against an app on this machine`, { reason: 'remote' });
  }
  if (film.seedNone !== null) {
    if (film.seedNone === '') bad(film.lines.seed, 'seed: none needs a reason (seed: none <why the film needs no data of its own>)');
  } else if (film.seed === '' && !opts.seedFound) {
    bad(0, `no seed — no seed: line, and no ${FILM_SEED_DEFAULT} in the checkout: write the seed (real-looking data, from ${PERSONAS_FILE}'s world), or seed: none <reason>`);
  }
  const order = (p: FilmProblem): string => `${p.file === PERSONAS_FILE ? '0' : '1'}${String(p.line).padStart(6, '0')}`;
  return out.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

// ── secrets, hash, names, places ────────────────────────────────────────────

/** the `{env:NAME}` values a film types: [name, value] for `redact`, and the names not set */
export function filmSecrets(film: Film, env: NodeJS.ProcessEnv = process.env): { secrets: Array<[string, string]>; missing: string[] } {
  const secrets: Array<[string, string]> = [];
  const missing: string[] = [];
  const steps = [...film.signins.flatMap((s) => s.steps), ...filmScenes(film).flatMap((s) => s.steps)];
  for (const s of steps) {
    for (const m of s.arg.matchAll(/\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
      const name = m[1] as string;
      if (secrets.some(([n]) => n === name) || missing.includes(name)) continue;
      const v = env[name];
      if (v === undefined || v === '') missing.push(name);
      else secrets.push([name, v]);
    }
  }
  return { secrets, missing };
}

/** sha256 of the film file and the personas file (LF), as the result file's `film:` records it */
export function filmHash(filmText: string, personasText: string): string {
  return createHash('sha256').update(`${lf(filmText)}\n\0\n${lf(personasText)}`, 'utf8').digest('hex');
}

/** a title made safe as a file name on macOS, Windows and Linux */
export function filmSafeName(title: string): string {
  return title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

/** ` (AR)` for version `ar`; '' for the base */
export function filmVersionTag(version: string): string {
  return version === '' ? '' : ` (${version.toUpperCase()})`;
}

/**
 * `<P> <title>.mp4` / `<P> <title> - other cases.mp4`, and for a version `<P> <title> (AR).mp4` /
 * `<P> <title> - other cases (AR).mp4` (the owner's own naming), safe as a file name everywhere;
 * `other` (the film's `other:`) stands for "other cases"
 */
export function filmVideoName(p: string, title: string, part: FilmPartKey, version = '', other = ''): string {
  return `${p} ${filmSafeName(title)}${part === 'other' ? ` - ${filmSafeName(other) || 'other cases'}` : ''}${filmVersionTag(version)}.mp4`;
}

/** the words on the second video's card: `other:`, else "Other cases" */
export function filmOtherLabel(f: Film): string {
  return f.otherLabel !== '' ? f.otherLabel : 'Other cases';
}

const confOf = (checkout: string, key: string): string => {
  const main = findMain(checkout) || checkout;
  const v = confGet(main, key);
  return v !== '' ? v : confGet(checkout, key);
};

/**
 * Where the videos go: `.gsd.conf` `film_dir` (`~/` = the home folder; a relative path is read from
 * the main checkout), else `~/Movies/<repo>-journeys` when `~/Movies` exists, else
 * `~/Videos/<repo>-journeys` (`<repo>` = the main checkout's folder name). `problem` is set when it
 * is inside the repo (videos stay out of git).
 */
export function filmDir(checkout: string, env: NodeJS.ProcessEnv = process.env): { dir: string; problem: string } {
  const main = findMain(checkout) || checkout;
  const home = env.HOME || env.USERPROFILE || homedir();
  const conf = confOf(checkout, 'film_dir');
  let dir: string;
  if (conf !== '') {
    const c = conf === '~' ? home : conf.startsWith('~/') ? path.join(home, conf.slice(2)) : conf;
    dir = path.resolve(main, c);
  } else {
    dir = path.join(home, isDir(path.join(home, 'Movies')) ? 'Movies' : 'Videos', `${path.basename(main)}-journeys`);
  }
  const inside = (root: string): boolean => dir === root || relUnder(root, dir) !== dir;
  const problem = inside(main) || inside(checkout) ? `the film dir ${dir} is inside the repo: videos stay out of git — set film_dir in .gsd.conf to a folder outside it` : '';
  return { dir, problem };
}

/** the marker gsdt-film run leaves in the film dir: the folder is its own */
export const FILM_DIR_MARK = '.gsdt-film';

/**
 * Before a run writes to the film dir: a folder that already has files and no marker was made some
 * other way (videos filmed by hand) — the warning line, once; '' otherwise. Then it makes the folder
 * and the marker. It never deletes or renames a file it did not make.
 */
export function filmDirClaim(dir: string): string {
  let warn = '';
  if (isDir(dir) && !isFile(path.join(dir, FILM_DIR_MARK))) {
    let names: string[] = [];
    try {
      names = readdirSync(dir).filter((n) => n !== '.DS_Store');
    } catch {
      names = [];
    }
    if (names.length > 0) warn = `⚠ ${dir} already has files this command did not make — videos go there too (film_dir in .gsd.conf changes it)`;
  }
  try {
    mkdirSync(dir, { recursive: true });
    if (!isFile(path.join(dir, FILM_DIR_MARK))) writeFileSync(path.join(dir, FILM_DIR_MARK), 'Videos made by gsdt-film run (the gsd-toolkit). Files it did not make are left alone.\n');
  } catch {
    // the run says so when it cannot write its videos
  }
  return warn;
}

/** the phase's name on the ROADMAP, else its folder's name in words */
export function filmPhaseTitle(checkout: string, n: string, pd: string): string {
  const norm = (s: string): string => s.split('.').map((x) => String(Number.parseInt(x, 10))).join('.');
  try {
    const road = lf(readFileSync(`${checkout}/.planning/ROADMAP.md`, 'utf8'));
    const t = roadmapPhaseTitles(road).find((p) => norm(p.n) === norm(n))?.title ?? '';
    if (t !== '') return t.replace(/\*+/g, '').trim();
  } catch {
    // no roadmap: the folder's name
  }
  return path.basename(pd).replace(/^[0-9.]+-/, '').replace(/-/g, ' ');
}

/** the video's title: `title:`, else the phase's name */
export function filmTitle(film: Film, checkout: string, n: string, pd: string): string {
  return film.title !== '' ? film.title : filmPhaseTitle(checkout, n, pd);
}

/**
 * The app's address, as `gsdt-ui check` resolves it (`resolveUrl`, without asking the app): the film
 * file's `url:`, else the phase's `<P>-LAYOUT.md` `url:`, else `.gsd.conf` `ui_url` (with the
 * `{port:<base>}` / `{port}` slots).
 */
export function filmUrl(checkout: string, pd: string, p: string, n: string, film: Film, filmFile: string): FilmUrl {
  const int = Number.parseInt(n.split('.')[0] as string, 10);
  const r = resolveUrl(checkout, film.url !== '' ? filmFile : `${pd}/${p}-LAYOUT.md`, int, false);
  return r.ok ? { ok: true, url: r.url } : { ok: false, error: r.error };
}

// ── the result file ─────────────────────────────────────────────────────────

const num = (x: number): string => String(Math.round(x * 10) / 10);
const PART_HEAD: Record<FilmPartKey, string> = { main: '## Main', other: '## Other cases' };

/** a video as the result file records it: the file name only (POSIX or Windows path in) */
const filmVideoFile = (p: string): string => p.split(/[\\/]/).pop() ?? p;

/** the full path of a video read from the result file: a name is in the film dir; an older absolute path is kept */
export function filmVideoPath(dir: string, v: string): string {
  return path.isAbsolute(v) || /^[A-Za-z]:[\\/]/.test(v) ? v : path.join(dir, v);
}

/** the text of `<P>-FILM-RESULT.md`; every line goes through `redact` with the film's secrets; a video by its file name */
export function filmResultText(r: FilmResult, secrets: Array<[string, string]>): string {
  const ls: string[] = ['# Film result', '', `status: ${r.status}`, `code: ${r.code}`, `film: ${r.film}`, `taken: ${r.taken}`];
  if (r.reason !== '') ls.push(`reason: ${r.reason.replace(/\s*\n\s*/g, ' ')}`);
  for (const k of ['main', 'other'] as const) {
    const scenes = r.scenes.filter((s) => s.part === k);
    const videos = r.videos.filter((v) => v.part === k);
    if (scenes.length === 0 && videos.length === 0) continue;
    ls.push('', PART_HEAD[k]);
    for (const v of videos) ls.push(`video: ${filmVideoFile(v.path)}`, `length: ${num(v.seconds)}`);
    for (const s of scenes) {
      const why = s.why.replace(/\s*\n\s*/g, ' ');
      ls.push(s.filmed ? `- ${s.id}: filmed ${num(s.seconds)}` : `- ${s.id}: left out — ${s.code !== '' ? `${s.code}: ` : ''}${why}`);
    }
  }
  return `${ls.map((l) => redact(l, secrets)).join('\n')}\n`;
}

/** THE reader of `<P>-FILM-RESULT.md` */
export function filmResultParse(text: string): FilmResult {
  const r: FilmResult = { status: 'error', code: '', film: '', taken: '', reason: '', scenes: [], videos: [] };
  let part: FilmPartKey | '' = '';
  let video: FilmVideoResult | null = null;
  for (const l of lf(text).split('\n')) {
    if (l === PART_HEAD.main || l === PART_HEAD.other) {
      part = l === PART_HEAD.main ? 'main' : 'other';
      video = null;
      continue;
    }
    if (part === '') {
      const kv = /^(status|code|film|taken|reason):[ \t]*(.*?)[ \t]*$/.exec(l);
      if (!kv) continue;
      const v = kv[2] as string;
      if (kv[1] === 'status') r.status = v === 'clean' || v === 'incomplete' ? v : 'error';
      else r[kv[1] as 'code' | 'film' | 'taken' | 'reason'] = v;
      continue;
    }
    const vi = /^video:[ \t]*(.*?)[ \t]*$/.exec(l);
    if (vi) {
      video = { part, path: vi[1] as string, seconds: 0 };
      r.videos.push(video);
      continue;
    }
    const le = /^length:[ \t]*([0-9.]+)/.exec(l);
    if (le && video !== null) {
      video.seconds = Number(le[1]);
      continue;
    }
    const sc = /^- (.+?): (filmed ([0-9.]+)|left out — (?:(F[0-9]+): )?(.*))$/.exec(l);
    if (sc) {
      const filmed = sc[3] !== undefined;
      r.scenes.push({ id: sc[1] as string, part, filmed, seconds: filmed ? Number(sc[3]) : 0, code: sc[4] ?? '', why: filmed ? '' : (sc[5] ?? '') });
    }
  }
  return r;
}

/** the runner writes the result with this (and only this): the secrets come from the film and the job's env */
export function filmResultWrite(job: FilmJob, r: FilmResult): void {
  writeFileSync(job.resultFile, filmResultText(r, filmSecrets(job.film, job.env).secrets));
}

/** local time, `YYYY-MM-DD HH:MM` (the result file's `taken:`) */
export function filmTaken(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * A run that could not film (exit 3 after the film file passed its lint: no ffmpeg, no Playwright, a
 * missing `{env:…}`, the app or the seed failing, a crash) writes `status: error` with its reason,
 * keeping the scenes and videos of an earlier result: the flow's `film` step closes (`filmStep`:
 * incomplete) instead of naming the same run again. Never for a film file with lint problems.
 */
export function filmResultError(resultFile: string, o: { code: string; filmHash: string; reason: string; secrets: Array<[string, string]> }): void {
  let old: FilmResult | null = null;
  try {
    old = filmResultParse(readFileSync(resultFile, 'utf8'));
  } catch {
    old = null;
  }
  writeFileSync(resultFile, filmResultText({ status: 'error', code: o.code, film: o.filmHash, taken: filmTaken(), reason: o.reason, scenes: old?.scenes ?? [], videos: old?.videos ?? [] }, o.secrets));
}

// ── versions (docs/plan-film.md §6) ─────────────────────────────────────────

/** the film file of version `v` ('' = the base `<P>-FILM.md`) */
export function filmVersionFile(pd: string, p: string, v: string): string {
  return path.join(pd, `${p}${v === '' ? FILM_SUFFIX : `-FILM.${v}.md`}`);
}

/** the result file of version `v` ('' = the base `<P>-FILM-RESULT.md`) */
export function filmResultFile(pd: string, p: string, v = ''): string {
  return path.join(pd, `${p}${v === '' ? FILM_RESULT_SUFFIX : `-FILM-RESULT.${v}.md`}`);
}

/** the versions that have a film file in the phase folder (`<P>-FILM.<name>.md`), sorted */
export function filmVersionFilesIn(pd: string, p: string): string[] {
  let names: string[] = [];
  try {
    names = readdirSync(pd);
  } catch {
    return [];
  }
  const pre = `${p}-FILM.`;
  return names.filter((n) => n.startsWith(pre) && n.endsWith('.md') && n.length > pre.length + 3).map((n) => n.slice(pre.length, -3)).sort();
}

/**
 * The film a version is filmed from: its own file's text (titles, captions, steps), with the BASE
 * file's scene ids by position (one id per scene in every version: retakes, results and journeys),
 * and the base's `url:`, `seed:`, `app:` and sign-ins where it gives none; `allow:` of both. No
 * version file (`ver` null): the base film itself.
 */
export function filmVersionMerge(base: Film, ver: Film | null): Film {
  if (ver === null) return base;
  const part = (b: FilmPart | null, v: FilmPart | null): FilmPart | null =>
    v === null ? null : { ...v, scenes: v.scenes.map((sc, i) => ({ ...sc, id: b?.scenes[i]?.id ?? sc.id })) };
  const ownSeed = ver.lines.seed > 0;
  return {
    ...ver,
    title: ver.title !== '' ? ver.title : base.title,
    otherLabel: ver.otherLabel !== '' ? ver.otherLabel : base.otherLabel,
    url: ver.url !== '' ? ver.url : base.url,
    seed: ownSeed ? ver.seed : base.seed,
    seedNone: ownSeed ? ver.seedNone : base.seedNone,
    app: ver.app !== '' ? ver.app : base.app,
    allow: [...base.allow, ...ver.allow.filter((a) => !base.allow.includes(a))],
    signins: ver.signins.length > 0 ? ver.signins : base.signins,
    main: part(base.main, ver.main),
    other: part(base.other, ver.other),
  };
}

/**
 * What a version file must keep of the base film (the lint, besides `filmProblems`): the same parts,
 * the same number of scenes in the same order, and per scene the same `as:` people and `fresh:`;
 * and its name is declared in the personas' `## Film` `versions:`.
 */
export function filmVersionProblems(base: Film, ver: Film, o: { name: string; declared: string[]; file: string }): FilmProblem[] {
  const out: FilmProblem[] = [];
  const bad = (line: number, msg: string): void => void out.push({ file: o.file, line, msg, level: 'error' });
  if (!o.declared.includes(o.name)) bad(0, `${o.file} is for the version "${o.name}", which ${PERSONAS_FILE} ## Film versions: does not list${o.declared.length > 0 ? ` (${o.declared.join(', ')})` : ''} — declare it there, or delete the file`);
  for (const k of ['main', 'other'] as const) {
    const b = base[k];
    const v = ver[k];
    const head = k === 'main' ? '## Main' : '## Other cases';
    if (b !== null && v === null) {
      bad(0, `${head}: the base film has it, this version has not — a version has the same parts`);
      continue;
    }
    if (b === null && v !== null) {
      bad(v.line, `${head}: the base film has no such part — a version has the same parts`);
      continue;
    }
    if (b === null || v === null) continue;
    const n = (x: number): string => `${x} ${x === 1 ? 'scene' : 'scenes'}`;
    if (b.scenes.length !== v.scenes.length) {
      bad(v.line, `${head} has ${n(v.scenes.length)}, the base film ${b.scenes.length}: a version has the same scenes in the same order`);
      continue;
    }
    v.scenes.forEach((sc, i) => {
      const bs = b.scenes[i] as FilmScene;
      const where = `scene ${i + 1}${k === 'other' ? ' of ## Other cases' : ''} (${bs.id})`;
      const same = sc.as.map((a) => a.toLowerCase()).join(',') === bs.as.map((a) => a.toLowerCase()).join(',');
      if (!same) bad(sc.asLine || sc.line, `${where}: as: ${sc.as.join(', ') || 'none'} — the base film has as: ${bs.as.join(', ')} (the same people, in the same order)`);
      if (sc.fresh !== bs.fresh) bad(sc.line, `${where}: fresh: ${sc.fresh ? 'yes' : 'no'} — the base film has fresh: ${bs.fresh ? 'yes' : 'no'}`);
    });
  }
  return out;
}

/** what a version's result records as `film:`: the base film file, the version file (if any) and the personas */
export function filmVersionHash(baseText: string, verText: string | null, personasText: string): string {
  return verText === null ? filmHash(baseText, personasText) : filmHash(`${lf(baseText)}\n\0\n${lf(verText)}`, personasText);
}

/**
 * THE `film:` hash a run records and the state holds it to: the film file(s) and, of the personas,
 * only what the video is filmed from (`personasFilmText`: People, World, Rules, and the version's own
 * `## Film` line). Declaring a version or adding another never makes a filmed video stale.
 */
export function filmCurrentHash(baseText: string, verText: string | null, personasText: string, version: string): string {
  const p = personasFilmText(personasText, version);
  return version === '' ? filmHash(baseText, p) : filmVersionHash(baseText, verText, p);
}

/** the header comment of a version file (`gsdt-film init <N> --version <name>`): what to translate and what to leave */
export function filmVersionHeader(name: string, base: string): string {
  return `<!--
The ${name} version of ${base}: the same film, filmed again as ${PERSONAS_FILE}
## Film says (- ${name}: …). Keep the same parts and scenes, in the same order.
Translate: title:, story:, the scene titles, every say: caption, and every
on-screen name a step or a quote uses (a click:/see: target, a fill:/select:
field and value, a "quoted" text) — read them from the app in this version.
other: <words> names the second video in place of "Other cases".
Leave: the people (as:, [Name]), fresh:, at:, start: paths, {env:…}, the seed.
The scene ids stay the base file's (by position), whatever the titles say.
url:, seed:, app: and the sign-ins come from ${base} unless written here.
-->
`;
}

// ── the state ───────────────────────────────────────────────────────────────

export type FilmSummary = { status: 'none' | 'clean' | 'incomplete' | 'error'; words: string };
const PART_NAME: Record<FilmPartKey, string> = { main: 'Main', other: 'Other cases' };

/**
 * THE words for a result file held against the film file, for the run's last line and for
 * `gsdt-film status`: `clean` when every scene of every part of the film is filmed (whatever order
 * the runs came in), `incomplete — <why>` (a part never run: `<part> not filmed yet`; the scenes left
 * out; the scenes of a run part with no line yet), `error` when the last run could not finish,
 * `none` with no result.
 */
export function filmResultSummary(film: Film, res: FilmResult | null): FilmSummary {
  if (res === null) return { status: 'none', words: 'not filmed yet' };
  if (res.status === 'error') return { status: 'error', words: `could not finish${res.reason !== '' ? ` — ${res.reason}` : ''}` };
  const why: string[] = [];
  const left: string[] = [];
  const never: string[] = [];
  const unrun: string[] = [];
  for (const part of [film.main, film.other]) {
    if (part === null || part.scenes.length === 0) continue;
    const of = (id: string): FilmSceneResult | undefined => res.scenes.find((x) => x.id === id && x.part === part.key);
    if (!part.scenes.some((sc) => of(sc.id) !== undefined)) {
      unrun.push(`${PART_NAME[part.key]} not filmed yet`);
      continue;
    }
    for (const sc of part.scenes) {
      const r = of(sc.id);
      if (r === undefined) never.push(sc.id);
      else if (!r.filmed) left.push(sc.id);
    }
  }
  const n = (k: number): string => `${k} ${k === 1 ? 'scene' : 'scenes'}`;
  if (left.length > 0) why.push(`${n(left.length)} left out (${left.join(', ')})`);
  if (never.length > 0) why.push(`${n(never.length)} not filmed yet (${never.join(', ')})`);
  why.push(...unrun);
  return why.length === 0 ? { status: 'clean', words: 'clean (runner-checked)' } : { status: 'incomplete', words: `incomplete — ${why.join('; ')}` };
}

export type FilmState = 'none' | 'missing' | 'incomplete' | 'stale' | 'ok';

/**
 * THE answer to "is phase P's film there and current", where it is known without the flow: none
 * (`.gsd.conf` `film = off`) → missing (no film file, or no result) → incomplete
 * (`filmResultSummary` is not clean: a scene or part not filmed, or the last run's error) → stale (the film file or the personas changed since: `film:`; or the code:
 * `code:` ≠ `filmCodeState`) → ok. `o.code` stands in for `filmCodeState` (tests). `o.version`: the
 * same answer for that version (its own result file, its film file over the base); `filmStep`, the
 * finish and doctor never ask it — they hold the base video only.
 */
export function filmState(checkout: string, pd: string, p: string, o: { code?: string; env?: NodeJS.ProcessEnv; version?: string } = {}): FilmState {
  if (confOf(checkout, 'film') === 'off') return 'none';
  // the flow's `none` (no screens, ui_gates = off, the UI exemption) is `filmStep`'s
  const v = o.version ?? '';
  const ff = `${pd}/${p}${FILM_SUFFIX}`;
  const rf = filmResultFile(pd, p, v);
  if (!isFile(ff) || !isFile(rf)) return 'missing';
  const res = filmResultParse(readFileSync(rf, 'utf8'));
  const filmText = readFileSync(ff, 'utf8');
  const vf = v === '' ? '' : filmVersionFile(pd, p, v);
  const verText = vf !== '' && isFile(vf) ? readFileSync(vf, 'utf8') : null;
  const film = filmVersionMerge(filmParse(filmText), verText === null ? null : filmParse(verText));
  if (filmResultSummary(film, res).status !== 'clean') return 'incomplete';
  let personas = '';
  try {
    personas = readFileSync(`${checkout}/${PERSONAS_FILE}`, 'utf8');
  } catch {
    personas = '';
  }
  // a result written before the hash left ## Film out (the whole file) counts while the file is the same
  const legacy = v === '' ? filmHash(filmText, personas) : filmVersionHash(filmText, verText, personas);
  if (res.film !== filmCurrentHash(filmText, verText, personas, v) && res.film !== legacy) return 'stale';
  const same = o.code === undefined ? res.code.includes('+') && uiInputsSame(checkout, pd, p, res.code, o.env, filmOwn(checkout, filmText)) : o.code === '' || res.code === o.code;
  return same ? 'ok' : 'stale';
}

/**
 * What a film is current for (its result's `code:`): `uiInputsState` without the film's own seed
 * script (FILM_SEED_DEFAULT, and the first word of `seed:` when it is a path in the checkout). The
 * film file, its result and the personas are in .planning/, outside that hash already; so neither
 * committing them nor fixing the seed makes the film stale, while a change to the app's code does.
 */
export function filmCodeState(checkout: string, pd: string, p: string, filmText: string, env?: NodeJS.ProcessEnv): string {
  return uiInputsState(checkout, pd, p, env, filmOwn(checkout, filmText));
}
/** the film's own seed scripts */
export function filmOwn(checkout: string, filmText: string): string[] {
  const own = [FILM_SEED_DEFAULT];
  const first = filmParse(filmText).seed.trim().split(/\s+/)[0] ?? '';
  const rel = first === '' ? '' : path.posix.normalize(first.replace(/\\/g, '/')).replace(/^\.\//, '');
  if (rel !== '' && rel !== '.' && !rel.startsWith('/') && !/^[A-Za-z]:/.test(rel) && rel !== '..' && !rel.startsWith('../') && isFile(path.join(checkout, rel)) && !own.includes(rel)) own.push(rel);
  return own;
}

/** The state in words: "the film of phase N is <this>". */
export function filmWhat(state: FilmState): string {
  switch (state) {
    case 'none':
      return 'off (.gsd.conf film = off)';
    case 'missing':
      return 'not filmed yet';
    case 'incomplete':
      return 'filmed with scenes left out, or the run could not finish';
    case 'stale':
      return 'out of date (the film file, the personas or the code changed since it was filmed)';
    case 'ok':
      return 'filmed and current';
  }
}

export type FilmStepAnswer = { state: FilmState; open: boolean; why: string };

/**
 * THE answer to "is the flow's `film` step open" (docs/plan-film.md §4), for gsdt-flow-next, the
 * finish's warning and doctor's T040. `none` when the phase has no screens, `ui_gates = off`, the UI
 * exemption (its UI review is on the base; not asked for a `merged` phase) or `film = off` — the
 * same answers the UI and acceptance steps use; then `filmState`. Open ONLY while `missing`: a film
 * that ran and left scenes out, could not run (`status: error`) or went stale is debt (status, the
 * finish, doctor), never a step again, so the flow cannot loop on it. `o.code` stands in for
 * `filmCodeState` (tests).
 */
export function filmStep(checkout: string, pd: string, p: string, o: { env?: NodeJS.ProcessEnv; merged?: boolean; code?: string } = {}): FilmStepAnswer {
  const none = (why: string): FilmStepAnswer => ({ state: 'none', open: false, why });
  if (!uiPhaseScreens(pd, p)) return none('the phase has no screens');
  if (uiGates(checkout, o.env) === 'off') return none('ui_gates = off');
  if (!o.merged && uiExempt(checkout, pd, p, o.env)) return none(`the UI review of this phase (${p}-UI-REVIEW.md) is already on the base branch`);
  const state = filmState(checkout, pd, p, { code: o.code, env: o.env });
  const ff = `${p}${FILM_SUFFIX}`;
  const rf = `${p}${FILM_RESULT_SUFFIX}`;
  switch (state) {
    case 'none':
      return none('film = off in .gsd.conf');
    case 'missing':
      return { state, open: true, why: isFile(`${pd}/${ff}`) ? `the film never ran (no ${rf})` : `the phase has no video yet (no ${ff})` };
    case 'incomplete': {
      const sum = filmResultSummary(filmParse(readFileSync(`${pd}/${ff}`, 'utf8')), filmResultParse(readFileSync(`${pd}/${rf}`, 'utf8')));
      return { state, open: false, why: sum.words };
    }
    case 'stale':
      return { state, open: false, why: filmWhat('stale') };
    default:
      return { state, open: false, why: '' };
  }
}
