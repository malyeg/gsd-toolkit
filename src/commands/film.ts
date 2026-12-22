// gsdt-film — a video of each phase (docs/plan-film.md): the film file `<P>-FILM.md` (init), its
// lint (check), where it stands (status) and the run (run), which checks everything a run needs
// and then hands one `FilmJob` to the runner, src/film-run.ts (`runFilm`; tests swap it with
// GSD_FILM_RUNNER). Runs in the checkout that has the phase folder: the phase's worktree, or any
// checkout for a landed phase. Never commits. The format, the lint and the states are
// src/film.ts; the personas src/personas.ts. Launcher: bin/gsdt-film -> src/launch.mjs film.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { commandOnPath, confGet, isFile, phaseDir } from '../common.ts';
import { Quit, cli, place, readText, say } from '../domain-cli.ts';
import { specExamples } from '../domain.ts';
import { filmRawKey, filmRawScene } from '../film-compose.ts';
import { JOURNEYS_FILE, journeyProblems, journeySheet, journeyStory, journeyTitle, journeyVideoName, journeysParse } from '../film-journey.ts';
import type { Journey } from '../film-journey.ts';
import {
  FILM_LOOK_BASE,
  FILM_SEED_DEFAULT,
  filmCodeState,
  FILM_SUFFIX,
  filmDir,
  filmCurrentHash,
  filmParse,
  filmProblems,
  filmResultError,
  filmResultFile,
  filmResultParse,
  filmResultSummary,
  filmScenes,
  filmState,
  filmTitle,
  filmUrl,
  filmSecrets,
  filmVersionFile,
  filmVersionFilesIn,
  filmVersionHeader,
  filmVersionMerge,
  filmVersionProblems,
  filmVideoName,
  filmVideoPath,
  filmWhat,
} from '../film.ts';
import type { Film, FilmJob, FilmLook, FilmPartKey, FilmProblem, FilmResult, FilmUrl, JourneyJob } from '../film.ts';
import { FILM_VERSION_BASE, PERSONAS_FILE, personasRead, personasVersion, personasWhat } from '../personas.ts';
import type { Personas, PersonasState } from '../personas.ts';
import { relUnder, spawnSyncX } from '../spawn.ts';
import { err, out } from '../stdio.ts';
import { uiField, uiTasks } from '../ui.ts';

export const HELP = `
gsdt-film — a video of each phase: the main video and the "other cases"
video, played by the people of .planning/PERSONAS.md, recorded in a real
browser, for the client; the same videos again in other versions (another
language, a dark look) when the project asks for them; and journeys, one
video joined from filmed scenes of several phases.

The scenes are written in <P>-FILM.md in the phase folder: the walk's step
words (click: fill: select: press: see:) plus say: <caption>, go: <path>
and hold: <ms>. The videos go to the film dir, outside the repo (.gsd.conf
film_dir, else ~/Movies/<repo>-journeys, else ~/Videos/<repo>-journeys).

Usage:
  gsdt-film init [<N>]     write the stub of <P>-FILM.md: the defaults, the
                           phase's sign-in (LAYOUT), its jobs as scenes to
                           fill in, and its worked examples (SPEC) as a list
                           to pick from (never over a film file)
  gsdt-film init [<N>] --version <name>
                           write <P>-FILM.<name>.md: a copy of <P>-FILM.md as
                           it is on disk now, to translate; its header says
                           what to translate and what to leave (never over a
                           file)
  gsdt-film check [<N>]    the lint, no browser: every problem with its line,
                           in <P>-FILM.md and in every version file
  gsdt-film status [<N>] [--json]
                           the state, the scenes, the result of each, the
                           videos, and each version's state (read-only);
                           with no <N> outside a phase worktree: the journeys
                           and each video made of them, every version
  gsdt-film run [<N>] [--part main|other] [--scene <id>] [--version <name>]
                           check, then film: every part and scene, or one
                           part, or one scene (its id: the title in lower
                           case with dashes); the base video, then each
                           version in the order of versions:; --version
                           films one (base = only the default video)
  gsdt-film journey [<name>] [--version <name>] [--list]
                           join the filmed scenes of each journey of
                           .planning/FILM-JOURNEYS.md (or the one named)
                           after a new opening card: <film dir>/<name>.mp4;
                           --list: each journey, its scenes, filmed or not
                           (with --version: a note when it has no title[x]:)

  <N>      the phase (default: the phase of this phase-<N>-* worktree). A
           landed phase is found in any checkout by its folder.
  --repo   the checkout to work in (default: the current one)

Versions: declared in .planning/PERSONAS.md under ## Film — versions: ar,
dark, then a line each: "- ar: do: click: العربية" and
"- dark: scheme=dark" (do: steps run off camera after each scene's
sign-in, so make one safe to repeat; locale=<tag> is optional: only for an
app that follows the browser's language, and then the sign-in page is in
that language too). A person's line may carry "name[ar]: <name>" for that
version's captions. One version, the base, by default. A version is
filmed from <P>-FILM.<name>.md when there is one (the same scenes, in the
same order; the scene ids are the base file's), else from <P>-FILM.md. Each
has its own result, <P>-FILM-RESULT.<name>.md, its own raw takes,
<film dir>/.raw/<P>.<name>/, and its videos "<P> <title> (<NAME>).mp4" and
"<P> <title> - other cases (<NAME>).mp4" (ar: "03 Rooms (AR).mp4"); a film
file's "other: <words>" names the second video in place of "other cases".
Captions, the top bar and the card run right to left for an RTL text. The
flow's film step, the finish and the doctor hold the base video only.

Journeys: .planning/FILM-JOURNEYS.md — "## Journey: <name>", an optional
"story:", "title[ar]:" and "story[ar]:" (a version's card and file name),
then "- <phase>: <scene id>" lines in the order they play. A
journey is made only when every scene is filmed (its take is in
<film dir>/.raw/<P>[.<version>]/); else it names the scenes and the command
that films each. No app and no seed: the browser only draws the card. It
writes the video and its tile sheet (<film dir>/.raw/journeys/), nothing in
the repo.

A run needs: the personas (gsdt-personas), the app running on this machine
(url: of the film file, else of <P>-LAYOUT.md, else .gsd.conf ui_url), a seed
(seed: <command>, or scripts/gsdt-film-seed.sh, or seed: none <reason>), and
ffmpeg and ffprobe on PATH. A {env:NAME} value (a password in a sign-in
fill:) is read from the environment and never written anywhere. The seed
gets GSDT_FILM_URL, GSDT_FILM_PART, GSDT_FILM_SCENE and GSDT_FILM_VERSION
(empty for the base).

It never commits.

A run plays each scene in a headless Chromium of the project's Playwright
(never your own browser), refuses a bad take by reading the page (F1 a step
failed, F2 test-looking data, F3 a raw id, F4 a placeholder, F5 an error,
F6 a spinner that stays, F7 a caption quoting ("…", “…” or «…») what is not
on screen, F8 a never-say word of the personas in a caption — the lint
refuses it first), and puts the videos together with ffmpeg. Raw takes and
one tile sheet per video go to <film dir>/.raw/<P>/. --scene films that
scene again and joins it with the earlier takes of the others; scenes left
out by an earlier run are named in one line, not as failures of this run.

Environment: GSD_PLAYWRIGHT_ROOT (a folder with Playwright, over app:),
GSDT_FILM_PACE=fast (short holds and quick typing: tests only),
GSDT_FILM_STEP_MS (one step's timeout, default 15000).

Exit: 0 done — run: 0 when each scene this run filmed was filmed, in every
version it filmed (scenes it did not film, of earlier runs or other parts,
do not count; its last line says whether the whole film is clean, as status
does); status: 0 whatever the state; journey: 0 every journey asked was
made; 1 refused, problems in a film file or the journeys file (check, run,
journey --list), a scene of this run was left out (run), or a journey was
not made because a scene is not filmed (journey); 3 could not run (a
version that cannot does not stop the next; the worst exit wins) —
reason=no-film | no-personas | no-url | remote | no-ffmpeg | env |
no-playwright | seed | ffmpeg | crash | no-runner | no-journeys; 64 usage.
`;

const C = cli('gsdt-film');
const { die, usage } = C;
const jstr = (s: string): string => JSON.stringify(s);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

type FilmPlace = { top: string; main: string; n: string; pd: string; p: string; rel: (f: string) => string };

/** the phase: `<N>`, else the phase of this phase-<N>-* branch; its folder in this checkout */
function filmPlace(repo: string, n0: string, sub: string): FilmPlace {
  const pl = place(C, repo);
  const m = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(pl.branch);
  const n = n0 !== '' ? n0 : m ? (m[1] as string) : '';
  if (n === '') die(`gsdt-film ${sub} needs a phase number, or run it in the phase-<N>-* worktree`);
  const ph = phaseDir(pl.top, `phase-${n}-`);
  if (ph === null) die(`no .planning/phases/ folder for phase ${n} in ${pl.top}`);
  const { pd, p } = ph as { pd: string; p: string };
  return { top: pl.top, main: pl.main, n, pd, p, rel: (f: string) => relUnder(pl.top, f) };
}

type Loaded = {
  filmFile: string;
  exists: boolean;
  text: string;
  film: Film;
  personas: { state: PersonasState; doc: Personas; text: string };
  url: FilmUrl;
  dir: { dir: string; problem: string };
  problems: FilmProblem[];
};

function load(pl: FilmPlace): Loaded {
  const filmFile = `${pl.pd}/${pl.p}${FILM_SUFFIX}`;
  const exists = isFile(filmFile);
  const text = exists ? readText(filmFile) : '';
  const film = filmParse(text);
  const personas = personasRead(pl.top);
  const url = filmUrl(pl.top, pl.pd, pl.p, pl.n, film, filmFile);
  const dir = filmDir(pl.top);
  const problems = filmProblems(film, personas, { url, seedFound: isFile(`${pl.top}/${FILM_SEED_DEFAULT}`), filmFile: pl.rel(filmFile) });
  if (dir.problem !== '') problems.push({ file: '.gsd.conf', line: 0, msg: dir.problem, level: 'error' });
  return { filmFile, exists, text, film, personas, url, dir, problems };
}

/** a version of the film (`## Film` of the personas, or a version file on disk) */
type Version = {
  name: string;
  /** listed in `versions:` */
  declared: boolean;
  file: string;
  exists: boolean;
  text: string | null;
  /** the film it is filmed from (`filmVersionMerge`) */
  film: Film;
  /** the version file's own problems (none without a file) */
  problems: FilmProblem[];
  title: string;
  resultFile: string;
  look: FilmLook;
};

/** the declared versions in the order of `versions:`, then any version file on disk that is not declared */
function loadVersions(pl: FilmPlace, L: Loaded): Version[] {
  const doc = L.personas.doc;
  const declared = doc.versions.filter((v) => v !== FILM_VERSION_BASE && /^[a-z0-9][a-z0-9-]*$/.test(v));
  const names = [...new Set([...declared, ...filmVersionFilesIn(pl.pd, pl.p)])];
  return names.map((name) => {
    const file = filmVersionFile(pl.pd, pl.p, name);
    const exists = isFile(file);
    const text = exists ? readText(file) : null;
    const ver = text === null ? null : filmParse(text);
    const film = filmVersionMerge(L.film, ver);
    const problems: FilmProblem[] = [];
    if (ver !== null) {
      // its own lint; the personas and what it takes from the base are the base's lint
      const url = ver.url !== '' ? filmUrl(pl.top, pl.pd, pl.p, pl.n, ver, file) : L.url;
      const seedFound = ver.lines.seed > 0 ? isFile(`${pl.top}/${FILM_SEED_DEFAULT}`) : true;
      const own = filmProblems(ver, L.personas, { url, seedFound, filmFile: pl.rel(file) });
      problems.push(...own.filter((x) => x.file !== PERSONAS_FILE && !(ver.url === '' && (x.reason === 'no-url' || x.reason === 'remote'))));
      problems.push(...filmVersionProblems(L.film, ver, { name, declared, file: pl.rel(file) }));
    }
    const vl = personasVersion(doc, name);
    const look: FilmLook = vl === null ? FILM_LOOK_BASE : { locale: vl.locale, scheme: vl.scheme, steps: vl.steps.map((x) => ({ who: '', verb: x.verb, arg: x.arg, line: x.line })), line: vl.line };
    return { name, declared: declared.includes(name), file, exists, text, film, problems, title: filmTitle(film, pl.top, pl.n, pl.pd), resultFile: filmResultFile(pl.pd, pl.p, name), look };
  });
}

/** `--version <name>`: '' (every one), `base`, or a declared one — else a usage error naming them */
function versionAsked(vs: Version[], v: string): void {
  if (v === '' || v === FILM_VERSION_BASE) return;
  const declared = vs.filter((x) => x.declared).map((x) => x.name);
  if (!declared.includes(v)) usage(`--version ${v}: not a version of ${PERSONAS_FILE} ## Film (versions: ${declared.join(', ') || 'none — one video, the base'})`);
}

const problemLine = (p: FilmProblem): string => `${p.level === 'error' ? '✖' : '⚠'} ${p.line === 0 && p.file !== '' && p.msg.startsWith(p.file) ? p.msg : `${p.file}${p.line > 0 ? `:${p.line}` : ''}: ${p.msg}`}`;

// ── init ────────────────────────────────────────────────────────────────────

function sceneBlock(title: string, as: string, start: string): string {
  return `### Scene: ${title}\nas:${as !== '' ? ` ${as}` : ''}\nstart: ${start}\n`;
}

/** where the default url comes from, in plain words */
function urlFrom(top: string, layout: string): string {
  const own = uiField(layout, 'url');
  const raw = own !== '' ? own : confGet(top, 'ui_url');
  if (/\{port(:[0-9]+)?\}/.test(raw) || raw === '') return "this phase's own port";
  return own !== '' ? `the url: of ${path.basename(layout)}` : '.gsd.conf ui_url';
}

function doInitVersion(pl: FilmPlace, v: string): number {
  const base = `${pl.pd}/${pl.p}${FILM_SUFFIX}`;
  if (!isFile(base)) die(`no ${pl.rel(base)}: a version is a copy of it. First: gsdt-film init ${pl.n}`);
  const doc = personasRead(pl.top).doc;
  const declared = doc.versions.filter((x) => x !== FILM_VERSION_BASE);
  if (!declared.includes(v)) die(`${v} is not a version of ${PERSONAS_FILE} ## Film (versions: ${declared.join(', ') || 'none'}) — add it there first (versions: ${v}, and a line - ${v}: locale=<tag>; scheme=dark|light; do: <step>)`);
  const f = filmVersionFile(pl.pd, pl.p, v);
  if (isFile(f)) die(`${pl.rel(f)} is already there: not overwritten. See: gsdt-film check ${pl.n}`);
  const text = readText(base);
  const header = filmVersionHeader(v, path.basename(base));
  const nl = text.indexOf('\n');
  const out = /^# /.test(text) && nl >= 0 ? `${text.slice(0, nl + 1)}\n${header}${text.slice(nl + 1)}` : `${header}\n${text}`;
  writeFileSync(f, out);
  say(`✔ ${pl.rel(f)} written — a copy of ${path.basename(base)} for the ${v} version`);
  say(`  Next: translate it (the header says what), then gsdt-film check ${pl.n}`);
  return 0;
}

function doInit(repo: string, n0: string, version: string): number {
  const pl = filmPlace(repo, n0, 'init');
  if (version !== '') return doInitVersion(pl, version);
  const f = `${pl.pd}/${pl.p}${FILM_SUFFIX}`;
  if (isFile(f)) die(`${pl.rel(f)} is already there: not overwritten. See: gsdt-film check ${pl.n}`);
  const film0 = filmParse('');
  const title = filmTitle(film0, pl.top, pl.n, pl.pd);
  const url = filmUrl(pl.top, pl.pd, pl.p, pl.n, film0, f);
  const seedFound = isFile(`${pl.top}/${FILM_SEED_DEFAULT}`);
  const pers = personasRead(pl.top);
  const as = pers.state === 'ok' ? (pers.doc.people[0]?.name ?? '') : '';
  const layoutFile = `${pl.pd}/${pl.p}-LAYOUT.md`;
  const layout = uiTasks(layoutFile);
  const jobs = layout.tasks;
  const exs = specExamples(readText(`${pl.pd}/${pl.p}-SPEC.md`));
  const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  const mainScenes = jobs.length > 0 ? jobs.map((t) => sceneBlock(t.name, as, t.start || '/')) : [sceneBlock('<what the user does>', as, '/')];
  // the worked examples: a list to choose from, then one scene to write (not a scene each)
  const pick = exs.length > 0
    ? `<!-- pick the cases worth showing: the worked examples of ${pl.p}-SPEC.md, one scene each
${exs.map((x) => `  ${x.id}: ${cut((x.text.split(/[ \t]+—[ \t]+not:/)[0] ?? x.text).trim(), 100)}`).join('\n')}
-->

`
    : '';
  const otherScenes = [sceneBlock(exs.length > 0 ? '<the case you picked>' : '<another case: a refusal, an empty list>', as, '/')];
  // the sign-in: the phase's own (## Sign in of the LAYOUT), else the generic example in the comment
  const si = layout.signin;
  const signin = si !== null && si.steps.length > 0
    ? `## Sign in: ${as !== '' ? as : '<Name>'}
start: ${si.start || '/'}
${si.steps.map((x) => `- ${x.verb}: ${x.arg}`).join('\n')}

`
    : '';
  const genericSignin = signin !== '' ? '' : `
A sign-in, run off camera before each scene of that person:
## Sign in: <Name>
start: /sign-in
- fill: Username = <name>
- fill: Password = {env:FILM_<NAME>_PASSWORD}
- click: Sign in
- see: <a text of the first page>
`;
  const text = `# Film: ${pl.n} ${title}

<!--
The film of phase ${pl.n}: the scenes of the main video (## Main) and of the
"other cases" video (## Other cases), played by the people of
${PERSONAS_FILE}. gsdt-film check ${pl.n} reads it; gsdt-film run ${pl.n} films it.

Header lines, above ## Main, each one optional:
  title: <the video's title>     default: ${title}
  url: <the app>                 default: ${url.ok ? `${url.url} (${urlFrom(pl.top, layoutFile)}; write url: when the app runs elsewhere)` : `none found (${url.error.split('\n')[0]}) — write url:`}
  seed: <command>                default: ${FILM_SEED_DEFAULT}${seedFound ? '' : ' (not there yet: write it, or seed: none <why>)'}
  app: <folder with Playwright>  default: as gsdt-ui check finds it
  allow: <a text the bad-take check would refuse but that is real here>  (repeatable)

A scene:
  ### Scene: <title>
  as: <Name>                     one person, or two side by side: as: Mona, Karim
  start: <path>                  the path it opens (per person: start[Karim]: /approvals)
  fresh: yes                     run the seed again before this scene
  at: <width>                    the viewport width
  - say: <caption, shown while the next steps run>
  - click: <button or link>      - fill: <field> = <value>   - select: <field> = <option>
  - press: <key>   - see: <text>   - go: <path>   - hold: <ms>
  - [Karim] click: Approve       a step of the second person
Data on screen looks real (from the personas' world), never like test data.
${genericSignin}-->

${signin}## Main
story:

${mainScenes.join('\n')}
## Other cases

${pick}${otherScenes.join('\n')}`;
  writeFileSync(f, text);
  say(`✔ ${pl.rel(f)} written`);
  say(`  Next: write the scenes (the steps and the captions), then gsdt-film check ${pl.n}`);
  if (pers.state !== 'ok') say(`  ⚠ ${PERSONAS_FILE} is ${personasWhat(pers.state)}: gsdt-personas init, then fill it — the scenes are played by its people`);
  return 0;
}

// ── check ───────────────────────────────────────────────────────────────────

function counts(film: Film): string {
  const m = film.main?.scenes.length ?? 0;
  const o = film.other?.scenes.length ?? 0;
  return `main: ${plural(m, 'scene', 'scenes')}${film.other !== null ? `, other cases: ${plural(o, 'scene', 'scenes')}` : ''}`;
}

function doCheck(repo: string, n0: string): number {
  const pl = filmPlace(repo, n0, 'check');
  const L = load(pl);
  if (!L.exists) die(`no ${pl.rel(L.filmFile)}: nothing to check. First: gsdt-film init ${pl.n}`);
  const vs = loadVersions(pl, L);
  const all = [...L.problems, ...vs.flatMap((v) => v.problems)];
  for (const p of all) say(problemLine(p));
  const errs = all.filter((p) => p.level === 'error').length;
  const warns = all.length - errs;
  const fileLine = (file: string, film: Film, ps: FilmProblem[], what: string): void => {
    const e = ps.filter((p) => p.level === 'error').length;
    const w = ps.length - e;
    if (e === 0) say(`✔ ${pl.rel(file)}: ready to film${what} — ${counts(film)}${w > 0 ? `, ${plural(w, 'warning', 'warnings')}` : ''}`);
  };
  if (errs > 0) {
    say(`✖ ${plural(errs, 'problem', 'problems')}${warns > 0 ? ` and ${plural(warns, 'warning', 'warnings')}` : ''} — fix them, then gsdt-film check ${pl.n}`);
    return 1;
  }
  fileLine(L.filmFile, L.film, L.problems, '');
  for (const v of vs) {
    if (v.exists) fileLine(v.file, v.film, v.problems, ` (the ${v.name} version)`);
    else say(`✔ ${v.name}: filmed from ${pl.rel(L.filmFile)} (no ${pl.rel(v.file)})`);
  }
  return 0;
}

// ── status ──────────────────────────────────────────────────────────────────

function doStatus(repo: string, n0: string, json: boolean): number {
  if (n0 === '') {
    // no phase given and none here: the journeys (gsdt-film journey --list)
    const pl0 = place(C, repo);
    if (!/^phase-([0-9]+(?:\.[0-9]+)?)-/.test(pl0.branch)) {
      if (json) usage('status --json needs a phase number (the journeys: gsdt-film journey --list)');
      return journeyList(pl0.top, '', true);
    }
  }
  const pl = filmPlace(repo, n0, 'status');
  const L = load(pl);
  const vs = loadVersions(pl, L).filter((v) => v.declared);
  const rf = filmResultFile(pl.pd, pl.p);
  const res: FilmResult | null = isFile(rf) ? filmResultParse(readText(rf)) : null;
  const state = filmState(pl.top, pl.pd, pl.p);
  const title = filmTitle(L.film, pl.top, pl.n, pl.pd);
  const planned = (k: FilmPartKey): string => path.join(L.dir.dir, filmVideoName(pl.p, title, k, '', L.film.otherLabel));
  const videoOf = (k: FilmPartKey): { path: string; seconds: number | null } => {
    const v = res?.videos.find((x) => x.part === k);
    return v ? { path: filmVideoPath(L.dir.dir, v.path), seconds: v.seconds } : { path: planned(k), seconds: null };
  };
  const resultOf = (id: string): FilmResult['scenes'][number] | null => res?.scenes.find((s) => s.id === id) ?? null;
  const parts = [L.film.main, L.film.other].filter((x) => x !== null);
  // the same words as the run's last line (filmResultSummary), plus whether it is current
  const sum = filmResultSummary(L.film, res);
  const headline = state === 'ok' ? `${sum.words}, and current`
    : state === 'stale' ? `${sum.words}, but ${filmWhat(state)}`
      : state === 'incomplete' ? sum.words
        : filmWhat(state);
  if (json) {
    const ps = parts.map((part) => {
      const sc = part.scenes.map((s) => {
        const r = resultOf(s.id);
        const rj = r === null ? 'null' : `{"filmed":${r.filmed},"seconds":${r.seconds},"code":${jstr(r.code)},"why":${jstr(r.why)}}`;
        return `{"id":${jstr(s.id)},"title":${jstr(s.title)},"as":[${s.as.map(jstr).join(',')}],"result":${rj}}`;
      });
      return `{"part":${jstr(part.key)},"story":${jstr(part.story)},"scenes":[${sc.join(',')}]}`;
    });
    const vid = (k: FilmPartKey): string => {
      const v = videoOf(k);
      return jstr(v.path);
    };
    const resultJ = (r: FilmResult | null): string => (r === null ? 'null' : `{"status":${jstr(r.status)},"taken":${jstr(r.taken)},"reason":${jstr(r.reason)}}`);
    const versions = vs.map((v) => {
      const s = versionStatus(pl, L, v);
      return `{"name":${jstr(v.name)},"file":${v.exists ? jstr(pl.rel(v.file)) : 'null'},"state":${jstr(s.state)},"what":${jstr(s.headline)},"title":${jstr(v.title)},"videos":{"main":${jstr(s.video('main').path)},"other":${v.film.other !== null ? jstr(s.video('other').path) : 'null'}},"result":${resultJ(s.res)}}`;
    });
    out(`{"phase":${jstr(pl.n)},"file":${jstr(pl.rel(L.filmFile))},"exists":${L.exists},"state":${jstr(state)},"what":${jstr(headline)},"title":${jstr(title)},"personas":${jstr(L.personas.state)},"parts":[${ps.join(',')}],"videos":{"main":${vid('main')},"other":${L.film.other !== null ? vid('other') : 'null'}},"filmDir":${jstr(L.dir.dir)},"result":${resultJ(res)},"versions":[${versions.join(',')}]}\n`);
    return 0;
  }
  if (!L.exists) {
    say(`⚠ phase ${pl.n}: no film file (${pl.rel(L.filmFile)})`);
    say(`  Next: gsdt-film init ${pl.n}`);
    return 0;
  }
  say(`${state === 'ok' ? '✔' : '⚠'} phase ${pl.n} film "${title}": ${headline}`);
  say(`  file: ${pl.rel(L.filmFile)}; personas: ${PERSONAS_FILE} is ${personasWhat(L.personas.state)}`);
  say(`  film dir: ${L.dir.dir}`);
  if (res !== null && res.reason !== '' && sum.status !== 'error') say(`  last run: ${res.status} — ${res.reason}`);
  for (const part of parts) {
    say(`  ${part.key === 'main' ? 'Main' : 'Other cases'} (${plural(part.scenes.length, 'scene', 'scenes')}):`);
    for (const s of part.scenes) {
      const r = resultOf(s.id);
      const rs = r === null ? '' : r.filmed ? `: filmed ${r.seconds} s` : `: left out — ${r.code !== '' ? `${r.code}: ` : ''}${r.why}`;
      say(`    ${s.id} — ${s.title}${s.as.length > 0 ? ` (as ${s.as.join(', ')})` : ''}${rs}`);
    }
    const v = videoOf(part.key);
    say(`    video: ${v.path}${v.seconds !== null ? ` (${v.seconds} s)` : ' (not made yet)'}`);
  }
  if (vs.length > 0) {
    // the other versions: their own result each, in the same words (never part of the flow's step)
    say('  Versions:');
    for (const v of vs) {
      const s = versionStatus(pl, L, v);
      say(`    ${v.name} (${v.exists ? path.basename(v.file) : `from ${path.basename(L.filmFile)}`}): ${s.headline}`);
      for (const part of [v.film.main, v.film.other].filter((x) => x !== null)) {
        const x = s.video(part.key);
        say(`      video: ${x.path}${x.seconds !== null ? ` (${x.seconds} s)` : ' (not made yet)'}`);
      }
    }
  }
  const errs = [...L.problems, ...vs.flatMap((v) => v.problems)].filter((p) => p.level === 'error').length;
  if (errs > 0) say(`  ✖ ${plural(errs, 'problem', 'problems')}: gsdt-film check ${pl.n}`);
  else if (state !== 'ok') say(`  Next: gsdt-film run ${pl.n}`);
  return 0;
}

/** a version's state, its words (as the base's) and its videos */
function versionStatus(pl: FilmPlace, L: Loaded, v: Version): { state: string; headline: string; res: FilmResult | null; video: (k: FilmPartKey) => { path: string; seconds: number | null } } {
  const res = isFile(v.resultFile) ? filmResultParse(readText(v.resultFile)) : null;
  const state = filmState(pl.top, pl.pd, pl.p, { version: v.name });
  const sum = filmResultSummary(v.film, res);
  const headline = state === 'ok' ? `${sum.words}, and current`
    : state === 'stale' ? `${sum.words}, but ${filmWhat(state)}`
      : state === 'incomplete' ? sum.words
        : filmWhat(state);
  const video = (k: FilmPartKey): { path: string; seconds: number | null } => {
    const x = res?.videos.find((y) => y.part === k);
    return x ? { path: filmVideoPath(L.dir.dir, x.path), seconds: x.seconds } : { path: path.join(L.dir.dir, filmVideoName(pl.p, v.title, k, v.name, v.film.otherLabel)), seconds: null };
  };
  return { state, headline, res, video };
}

// ── run ─────────────────────────────────────────────────────────────────────

type Runner = (job: FilmJob) => Promise<number>;
type JourneyRunner = (job: JourneyJob) => Promise<number>;

function cannot(reason: string, detail: string, next = '', sub = 'run'): never {
  err(`✖ gsdt-film ${sub}: the ${sub === 'journey' ? 'journeys' : 'film'} could not run — reason=${reason}: ${detail}\n`);
  if (next !== '') err(`  next: ${next}\n`);
  throw new Quit(3);
}

/** the runner module: GSD_FILM_RUNNER (an absolute path to a .mjs exporting runFilm / runJourneys; tests), else src/film-run.ts */
async function runnerModule(cannot: (reason: string, detail: string) => never, fn: 'runFilm' | 'runJourneys'): Promise<unknown> {
  const alt = process.env.GSD_FILM_RUNNER ?? '';
  if (alt !== '') {
    if (!path.isAbsolute(alt) || !isFile(alt)) cannot('no-runner', `GSD_FILM_RUNNER must be the absolute path of a .mjs file that exports ${fn} (got "${alt}")`);
    const m = (await import(pathToFileURL(alt).href)) as Record<string, unknown>;
    if (typeof m[fn] !== 'function') cannot('no-runner', `${alt} exports no ${fn}(job)`);
    return m[fn];
  }
  const m = (await import('../film-run.ts')) as Record<string, unknown>;
  if (typeof m[fn] !== 'function') cannot('no-runner', `src/film-run.ts exports no ${fn}(job)`);
  return m[fn];
}

/** the worst exit of several runs: 3 (could not film) over 1 (a scene left out) over 0 */
const worst = (codes: number[]): number => (codes.includes(3) ? 3 : codes.find((c) => c !== 0) ?? 0);

async function doRun(repo: string, n0: string, part: FilmPartKey | '', scene: string, version: string): Promise<number> {
  const pl = filmPlace(repo, n0, 'run');
  const L = load(pl);
  if (!L.exists) cannot('no-film', `no ${pl.rel(L.filmFile)}`, `gsdt-film init ${pl.n}, write the scenes, then gsdt-film run ${pl.n}`);
  for (const reason of ['no-personas', 'no-url', 'remote'] as const) {
    const p = L.problems.find((x) => x.reason === reason);
    if (p) cannot(reason, p.msg, reason === 'no-personas' ? 'gsdt-personas init, then fill it' : '');
  }
  const vs = loadVersions(pl, L).filter((v) => v.declared);
  versionAsked(vs, version);
  // the base first, then each version in the order of versions: (or the one asked)
  const plan: Array<Version | null> = version === '' ? [null, ...vs] : version === FILM_VERSION_BASE ? [null] : vs.filter((v) => v.name === version);
  const problems = [...L.problems, ...plan.flatMap((v) => v?.problems ?? [])];
  const errs = problems.filter((p) => p.level === 'error');
  if (errs.length > 0) {
    for (const p of problems) err(`${problemLine(p)}\n`);
    die(`${plural(errs.length, 'problem', 'problems')} in the film — nothing was filmed. Fix them (gsdt-film check ${pl.n}), then run again`);
  }
  if (part === 'other' && L.film.other === null) usage(`--part other: ${pl.rel(L.filmFile)} has no ## Other cases`);
  if (scene !== '') {
    const all = filmScenes(L.film).filter((s) => part === '' || s.part === part);
    if (!all.some((s) => s.id === scene)) usage(`--scene ${scene}: no such scene${part !== '' ? ` in ${part}` : ''} (scenes: ${all.map((s) => s.id).join(', ') || 'none'})`);
  }
  const code = filmCodeState(pl.top, pl.pd, pl.p, L.text);
  const jobOf = (v: Version | null): FilmJob => {
    const film = v === null ? L.film : v.film;
    const title = v === null ? filmTitle(L.film, pl.top, pl.n, pl.pd) : v.title;
    const name = v === null ? '' : v.name;
    return {
      checkout: pl.top,
      main: pl.main,
      n: pl.n,
      pd: pl.pd,
      p: pl.p,
      filmFile: v !== null && v.exists ? v.file : L.filmFile,
      resultFile: v === null ? filmResultFile(pl.pd, pl.p) : v.resultFile,
      film,
      personas: L.personas.doc,
      url: ((v !== null && v.film.url !== L.film.url ? filmUrl(pl.top, pl.pd, pl.p, pl.n, v.film, v.file) : L.url) as { ok: true; url: string }).url,
      title,
      seed: film.seedNone !== null ? '' : film.seed !== '' ? film.seed : FILM_SEED_DEFAULT,
      filmDir: L.dir.dir,
      videos: { main: path.join(L.dir.dir, filmVideoName(pl.p, title, 'main', name)), other: path.join(L.dir.dir, filmVideoName(pl.p, title, 'other', name, film.otherLabel)) },
      part,
      scene,
      code,
      filmHash: filmCurrentHash(L.text, v === null ? null : v.text, L.personas.text, name),
      env: process.env,
      version: name,
      look: v === null ? FILM_LOOK_BASE : v.look,
    };
  };
  const jobs = plan.map(jobOf);
  // from here the film passed its lint: a run that cannot film writes status: error with its reason
  // (filmResultError), so the flow's film step closes instead of naming the same run again
  const cannotFilm = (reason: string, detail: string, next = ''): never => {
    for (const job of jobs) filmResultError(job.resultFile, { code: job.code, filmHash: job.filmHash, reason: `${reason}: ${detail}`, secrets: filmSecrets(job.film, job.env).secrets });
    return cannot(reason, detail, next);
  };
  for (const tool of ['ffmpeg', 'ffprobe']) {
    if (commandOnPath(tool) === null) cannotFilm('no-ffmpeg', `${tool} is not on PATH — the film is put together with ffmpeg`, 'install ffmpeg (it brings ffprobe), then run again');
  }
  const run = (await runnerModule(cannotFilm, 'runFilm')) as Runner;
  if (jobs.length === 1) return run(jobs[0] as FilmJob);
  const codes: number[] = [];
  for (const job of jobs) {
    say(`▶ ${job.version === '' ? FILM_VERSION_BASE : job.version}: ${path.basename(job.filmFile)}`);
    codes.push(await run(job));
  }
  // one line per version, in the words of status (filmResultSummary)
  say('Versions:');
  for (const job of jobs) {
    const res = isFile(job.resultFile) ? filmResultParse(readText(job.resultFile)) : null;
    say(`  ${job.version === '' ? FILM_VERSION_BASE : job.version}: ${filmResultSummary(job.film, res).words}`);
  }
  return worst(codes);
}

// ── journeys ────────────────────────────────────────────────────────────────

type JScene = { phase: string; id: string; state: 'filmed' | 'missing' | 'problem'; words: string; take: string };
type JPlan = { j: Journey; title: string; story: string; scenes: JScene[]; problems: string[]; out: string; sheet: string };

/** the journeys file, its problems, and each journey's scenes against the results and takes of `version` */
function journeyPlans(top: string, version: string, quit: (reason: string, detail: string, next?: string) => never): { plans: JPlan[]; fileProblems: string[]; filmDir: string; app: string; declared: string[] } {
  const f = `${top}/${JOURNEYS_FILE}`;
  if (!isFile(f)) quit('no-journeys', `no ${JOURNEYS_FILE}`, `write the journeys there: ## Journey: <name>, story: <line>, then - <phase>: <scene id> lines`);
  const doc = journeysParse(readText(f));
  if (doc.journeys.length === 0) quit('no-journeys', `${JOURNEYS_FILE} defines no journey (## Journey: <name>)`);
  const dir = filmDir(top);
  if (dir.problem !== '') die(dir.problem);
  const phases = new Map<string, { pd: string; p: string; film: Film | null } | null>();
  const phase = (n: string): { pd: string; p: string; film: Film | null } | null => {
    if (!phases.has(n)) {
      const ph = phaseDir(top, `phase-${n}-`);
      const ff = ph === null ? '' : `${ph.pd}/${ph.p}${FILM_SUFFIX}`;
      phases.set(n, ph === null ? null : { pd: ph.pd, p: ph.p, film: isFile(ff) ? filmParse(readText(ff)) : null });
    }
    return phases.get(n) ?? null;
  };
  const declared = personasRead(top).doc.versions.filter((v) => v !== FILM_VERSION_BASE);
  const problems = journeyProblems(doc, (n) => {
    const ph = phase(n);
    return ph === null ? null : { p: ph.p, ids: ph.film === null ? null : filmScenes(ph.film).map((s) => s.id) };
  }, declared);
  const starts = doc.journeys.map((j) => j.line);
  const owner = (line: number): number => {
    let k = -1;
    starts.forEach((s, i) => { if (line >= s) k = i; });
    return k;
  };
  const fileProblems: string[] = [];
  const byJ = new Map<number, string[]>();
  for (const p of problems) {
    const k = owner(p.line);
    const text = `${JOURNEYS_FILE}:${p.line}: ${p.msg}`;
    fileProblems.push(text);
    if (k >= 0) byJ.set(k, [...(byJ.get(k) ?? []), text]);
  }
  const vflag = version === '' ? '' : ` --version ${version}`;
  let app = '';
  const plans = doc.journeys.map((j, k): JPlan => {
    const scenes = j.scenes.map((s): JScene => {
      const ph = phase(s.phase);
      const again = `gsdt-film run ${s.phase} --scene ${s.id}${vflag}`;
      if (ph === null || ph.film === null || !filmScenes(ph.film).some((x) => x.id === s.id)) return { phase: s.phase, id: s.id, state: 'problem', words: 'not in a film file', take: '' };
      if (app === '' && ph.film.app !== '') app = ph.film.app;
      const rf = filmResultFile(ph.pd, ph.p, version);
      const r = isFile(rf) ? filmResultParse(readText(rf)).scenes.find((x) => x.id === s.id) : undefined;
      const take = filmRawScene(dir.dir, filmRawKey(ph.p, version), s.id);
      if (r === undefined) return { phase: s.phase, id: s.id, state: 'missing', words: `not filmed yet (${again})`, take };
      if (!r.filmed) return { phase: s.phase, id: s.id, state: 'missing', words: `left out${r.code !== '' ? ` (${r.code})` : ''} (${again})`, take };
      if (!existsSync(take)) return { phase: s.phase, id: s.id, state: 'missing', words: `its take is gone (${again})`, take };
      return { phase: s.phase, id: s.id, state: 'filmed', words: 'filmed', take };
    });
    const title = journeyTitle(j, version);
    return { j, title, story: journeyStory(j, version), scenes, problems: byJ.get(k) ?? [], out: path.join(dir.dir, journeyVideoName(title, version)), sheet: journeySheet(dir.dir, title, version) };
  });
  return { plans, fileProblems, filmDir: dir.dir, app, declared };
}

/** the length of a video in seconds, one decimal, by ffprobe (null: no ffprobe, or it said nothing) */
function videoSeconds(file: string): number | null {
  if (commandOnPath('ffprobe') === null) return null;
  const r = spawnSyncX('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const t = r.status === 0 ? (r.stdout ?? '').trim() : '';
  const s = Number(t);
  return t !== '' && Number.isFinite(s) ? Math.round(s * 10) / 10 : null;
}

/** `gsdt-film journey --list` and `gsdt-film status` with no phase: each journey, its scenes, filmed or not; status adds each video made (every version) */
function journeyList(top: string, version: string, asStatus: boolean): number {
  const quit = (reason: string, detail: string, next = ''): never => {
    if (asStatus) {
      say(`⚠ no journeys — ${detail}${next !== '' ? `; ${next}` : ''}. A phase's film: gsdt-film status <N>`);
      throw new Quit(0);
    }
    return cannot(reason, detail, next, 'journey');
  };
  const { plans, fileProblems, filmDir: dir, declared } = journeyPlans(top, version, quit);
  say(`Journeys (${JOURNEYS_FILE}${version !== '' && version !== FILM_VERSION_BASE ? `, the ${version} version` : ''}):`);
  if (asStatus) say(`  film dir: ${dir}`);
  for (const pl of plans) {
    const miss = pl.scenes.filter((s) => s.state !== 'filmed').length;
    say(`  ${pl.j.name} — ${plural(pl.scenes.length, 'scene', 'scenes')}, ${miss === 0 ? 'all filmed' : `${miss} not filmed`}`);
    for (const s of pl.scenes) say(`    ${s.phase}: ${s.id} — ${s.words}`);
    if (asStatus) {
      // every version it was made in, from the film dir
      const made = ['', ...declared].map((v) => path.join(dir, journeyVideoName(journeyTitle(pl.j, v), v))).filter((f) => existsSync(f));
      for (const f of made) {
        const secs = videoSeconds(f);
        say(`    made: ${path.basename(f)}${secs !== null ? ` (${secs} s)` : ''}`);
      }
      if (made.length === 0) say('    not made yet');
      continue;
    }
    say(`    video: ${pl.out}${existsSync(pl.out) ? '' : ' (not made yet)'}`);
    if (version !== '' && journeyTitle(pl.j, version) === pl.j.name) say(`    note: no title[${version}]: — its card and its file use the base name and story`);
  }
  for (const p of fileProblems) say(`✖ ${p}`);
  return asStatus ? 0 : fileProblems.length > 0 ? 1 : 0;
}

async function doJourney(repo: string, name: string, version: string, list: boolean): Promise<number> {
  const pl = place(C, repo);
  const declared = personasRead(pl.top).doc.versions.filter((v) => v !== FILM_VERSION_BASE);
  if (version !== '' && version !== FILM_VERSION_BASE && !declared.includes(version)) usage(`--version ${version}: not a version of ${PERSONAS_FILE} ## Film (versions: ${declared.join(', ') || 'none — one video, the base'})`);
  const v = version === FILM_VERSION_BASE ? '' : version;
  if (list) {
    if (name !== '') usage('--list lists every journey: no name with it');
    return journeyList(pl.top, v, false);
  }
  const quit = (reason: string, detail: string, next = ''): never => cannot(reason, detail, next, 'journey');
  const { plans: all, fileProblems, filmDir: dir, app } = journeyPlans(pl.top, v, quit);
  const plans = name === '' ? all : all.filter((x) => x.j.name.toLowerCase() === name.toLowerCase() || x.title.toLowerCase() === name.toLowerCase());
  if (plans.length === 0) quit('no-journeys', `no journey "${name}" in ${JOURNEYS_FILE} (journeys: ${all.map((x) => x.j.name).join(', ')})`);
  for (const p of fileProblems) say(`✖ ${p}`);
  const ready: JPlan[] = [];
  let notMade = 0;
  for (const x of plans) {
    const miss = x.scenes.filter((s) => s.state !== 'filmed');
    if (x.problems.length > 0) {
      say(`✖ ${x.j.name}: not made — fix ${JOURNEYS_FILE} first`);
      notMade++;
    } else if (miss.length > 0) {
      say(`✖ ${x.j.name}: not made — ${plural(miss.length, 'scene', 'scenes')} not filmed`);
      for (const s of miss) say(`    ${s.phase}: ${s.id} — ${s.words}`);
      notMade++;
    } else ready.push(x);
  }
  let rc = 0;
  if (ready.length > 0) {
    for (const tool of ['ffmpeg', 'ffprobe']) {
      if (commandOnPath(tool) === null) cannot('no-ffmpeg', `${tool} is not on PATH — a journey is joined with ffmpeg`, 'install ffmpeg (it brings ffprobe), then run again', 'journey');
    }
    const run = (await runnerModule((r, d) => cannot(r, d, '', 'journey'), 'runJourneys')) as JourneyRunner;
    rc = await run({ checkout: pl.top, app, filmDir: dir, version: v, journeys: ready.map((x) => ({ name: x.title, story: x.story, takes: x.scenes.map((s) => s.take), out: x.out, sheet: x.sheet })), env: process.env });
  }
  if (rc === 3) return 3;
  return notMade > 0 ? 1 : rc;
}

// ── the command line ────────────────────────────────────────────────────────

async function run(argv: string[]): Promise<number> {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  let repo = '';
  let json = false;
  let part: FilmPartKey | '' = '';
  let partSet = false;
  let scene = '';
  let version = '';
  let list = false;
  const pos: string[] = [];
  const need = (i: number, what: string): string => {
    const v = args[i + 1];
    if (v === undefined || v.startsWith('--')) usage(`${args[i]} needs ${what}`);
    return v as string;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo':
        repo = need(i++, 'a path');
        break;
      case '--json':
        json = true;
        break;
      case '--part': {
        const v = need(i++, 'main or other');
        if (v !== 'main' && v !== 'other') usage(`--part is main or other, not "${v}"`);
        part = v as FilmPartKey;
        partSet = true;
        break;
      }
      case '--scene':
        scene = need(i++, 'a scene id');
        break;
      case '--version':
        version = need(i++, 'a version name');
        break;
      case '--list':
        list = true;
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        pos.push(a);
    }
  }
  if (!['init', 'check', 'status', 'run', 'journey'].includes(sub)) usage(`unknown subcommand: ${sub} (init, check, status, run, journey)`);
  if (version !== '' && !['init', 'run', 'journey'].includes(sub)) usage('--version goes with init, run and journey');
  if (list && sub !== 'journey') usage('--list goes with journey');
  if (sub === 'journey') {
    if (pos.length > 1) usage(`one journey name at most — quote a name with spaces (got: ${pos.join(' ')})`);
    if (json) usage('--json goes with status');
    if (partSet || scene !== '') usage('--part and --scene go with run');
    return doJourney(repo, pos[0] ?? '', version, list);
  }
  if (pos.length > 1) usage(`one phase number at most (got: ${pos.join(' ')})`);
  if (sub === 'init' && version === FILM_VERSION_BASE) usage(`--version base: the base is ${'<P>'}${FILM_SUFFIX} itself (gsdt-film init <N>)`);
  const n = pos[0] ?? '';
  if (n !== '' && !/^[0-9]+(\.[0-9]+)?$/.test(n)) usage(`invalid phase number: ${n}`);
  if (json && sub !== 'status') usage('--json goes with status');
  if ((partSet || scene !== '') && sub !== 'run') usage('--part and --scene go with run');
  switch (sub) {
    case 'init':
      return doInit(repo, n, version);
    case 'check':
      return doCheck(repo, n);
    case 'status':
      return doStatus(repo, n, json);
    default:
      return doRun(repo, n, part, scene, version);
  }
}

export async function main(argv: string[]): Promise<number> {
  try {
    return await run(argv);
  } catch (e) {
    if (e instanceof Quit) return e.code;
    throw e;
  }
}
