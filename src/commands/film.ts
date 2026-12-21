// gsdt-film — a video of each phase (docs/plan-film.md): the film file `<P>-FILM.md` (init), its
// lint (check), where it stands (status) and the run (run), which checks everything a run needs
// and then hands one `FilmJob` to the runner, src/film-run.ts (`runFilm`; tests swap it with
// GSD_FILM_RUNNER). Runs in the checkout that has the phase folder: the phase's worktree, or any
// checkout for a landed phase. Never commits. The format, the lint and the states are
// src/film.ts; the personas src/personas.ts. Launcher: bin/gsdt-film -> src/launch.mjs film.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { commandOnPath, confGet, isFile, phaseDir } from '../common.ts';
import { Quit, cli, place, readText, say } from '../domain-cli.ts';
import { specExamples } from '../domain.ts';
import {
  FILM_RESULT_SUFFIX,
  FILM_SEED_DEFAULT,
  filmCodeState,
  FILM_SUFFIX,
  filmDir,
  filmHash,
  filmParse,
  filmProblems,
  filmResultError,
  filmResultParse,
  filmResultSummary,
  filmScenes,
  filmState,
  filmTitle,
  filmUrl,
  filmSecrets,
  filmVideoName,
  filmVideoPath,
  filmWhat,
} from '../film.ts';
import type { Film, FilmJob, FilmPartKey, FilmProblem, FilmResult, FilmUrl } from '../film.ts';
import { PERSONAS_FILE, personasRead, personasWhat } from '../personas.ts';
import type { Personas, PersonasState } from '../personas.ts';
import { relUnder } from '../spawn.ts';
import { err, out } from '../stdio.ts';
import { uiField, uiTasks } from '../ui.ts';

export const HELP = `
gsdt-film — a video of each phase: the main video and the "other cases"
video, played by the people of .planning/PERSONAS.md, recorded in a real
browser, for the client.

The scenes are written in <P>-FILM.md in the phase folder: the walk's step
words (click: fill: select: press: see:) plus say: <caption>, go: <path>
and hold: <ms>. The videos go to the film dir, outside the repo (.gsd.conf
film_dir, else ~/Movies/<repo>-journeys, else ~/Videos/<repo>-journeys).

Usage:
  gsdt-film init [<N>]     write the stub of <P>-FILM.md: the defaults, the
                           phase's sign-in (LAYOUT), its jobs as scenes to
                           fill in, and its worked examples (SPEC) as a list
                           to pick from (never over a film file)
  gsdt-film check [<N>]    the lint, no browser: every problem with its line
  gsdt-film status [<N>] [--json]
                           the state, the scenes, the result of each, the
                           videos (read-only)
  gsdt-film run [<N>] [--part main|other] [--scene <id>]
                           check, then film: every part and scene, or one
                           part, or one scene (its id: the title in lower
                           case with dashes)

  <N>      the phase (default: the phase of this phase-<N>-* worktree). A
           landed phase is found in any checkout by its folder.
  --repo   the checkout to work in (default: the current one)

A run needs: the personas (gsdt-personas), the app running on this machine
(url: of the film file, else of <P>-LAYOUT.md, else .gsd.conf ui_url), a seed
(seed: <command>, or scripts/gsdt-film-seed.sh, or seed: none <reason>), and
ffmpeg and ffprobe on PATH. A {env:NAME} value (a password in a sign-in
fill:) is read from the environment and never written anywhere.

It never commits.

A run plays each scene in a headless Chromium of the project's Playwright
(never your own browser), refuses a bad take by reading the page (F1 a step
failed, F2 test-looking data, F3 a raw id, F4 a placeholder, F5 an error,
F6 a spinner that stays, F7 a caption quoting what is not on screen, F8 a
never-say word of the personas in a caption — the lint refuses it first),
and puts the videos together with ffmpeg. Raw takes and one tile sheet per video
go to <film dir>/.raw/<P>/. --scene films that scene again and joins it with
the earlier takes of the others; scenes left out by an earlier run are named
in one line, not as failures of this run.

Environment: GSD_PLAYWRIGHT_ROOT (a folder with Playwright, over app:),
GSDT_FILM_PACE=fast (short holds and quick typing: tests only),
GSDT_FILM_STEP_MS (one step's timeout, default 15000).

Exit: 0 done — run: 0 when each scene this run filmed was filmed (scenes it
did not film, of earlier runs or other parts, do not count; its last line
says whether the whole film is clean, as status does); status: 0 whatever the
state; 1 refused, problems in the film file (check, run), or a scene of this
run was left out (run); 3 the run could not run — reason=no-film |
no-personas | no-url | remote | no-ffmpeg | env | no-playwright | seed |
ffmpeg | crash | no-runner; 64 usage.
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

function doInit(repo: string, n0: string): number {
  const pl = filmPlace(repo, n0, 'init');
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
  for (const p of L.problems) say(problemLine(p));
  const errs = L.problems.filter((p) => p.level === 'error').length;
  const warns = L.problems.length - errs;
  if (errs > 0) {
    say(`✖ ${plural(errs, 'problem', 'problems')}${warns > 0 ? ` and ${plural(warns, 'warning', 'warnings')}` : ''} — fix them, then gsdt-film check ${pl.n}`);
    return 1;
  }
  say(`✔ ${pl.rel(L.filmFile)}: ready to film — ${counts(L.film)}${warns > 0 ? `, ${plural(warns, 'warning', 'warnings')}` : ''}`);
  return 0;
}

// ── status ──────────────────────────────────────────────────────────────────

function doStatus(repo: string, n0: string, json: boolean): number {
  const pl = filmPlace(repo, n0, 'status');
  const L = load(pl);
  const rf = `${pl.pd}/${pl.p}${FILM_RESULT_SUFFIX}`;
  const res: FilmResult | null = isFile(rf) ? filmResultParse(readText(rf)) : null;
  const state = filmState(pl.top, pl.pd, pl.p);
  const title = filmTitle(L.film, pl.top, pl.n, pl.pd);
  const planned = (k: FilmPartKey): string => path.join(L.dir.dir, filmVideoName(pl.p, title, k));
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
    const result = res === null ? 'null' : `{"status":${jstr(res.status)},"taken":${jstr(res.taken)},"reason":${jstr(res.reason)}}`;
    out(`{"phase":${jstr(pl.n)},"file":${jstr(pl.rel(L.filmFile))},"exists":${L.exists},"state":${jstr(state)},"what":${jstr(headline)},"title":${jstr(title)},"personas":${jstr(L.personas.state)},"parts":[${ps.join(',')}],"videos":{"main":${vid('main')},"other":${L.film.other !== null ? vid('other') : 'null'}},"filmDir":${jstr(L.dir.dir)},"result":${result}}\n`);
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
  const errs = L.problems.filter((p) => p.level === 'error').length;
  if (errs > 0) say(`  ✖ ${plural(errs, 'problem', 'problems')}: gsdt-film check ${pl.n}`);
  else if (state !== 'ok') say(`  Next: gsdt-film run ${pl.n}`);
  return 0;
}

// ── run ─────────────────────────────────────────────────────────────────────

type Runner = (job: FilmJob) => Promise<number>;

function cannot(reason: string, detail: string, next = ''): never {
  err(`✖ gsdt-film run: the film could not run — reason=${reason}: ${detail}\n`);
  if (next !== '') err(`  next: ${next}\n`);
  throw new Quit(3);
}

/** the runner: GSD_FILM_RUNNER (an absolute path to a .mjs exporting runFilm; tests), else src/film-run.ts */
async function runner(cannot: (reason: string, detail: string) => never): Promise<Runner> {
  const alt = process.env.GSD_FILM_RUNNER ?? '';
  if (alt !== '') {
    if (!path.isAbsolute(alt) || !isFile(alt)) cannot('no-runner', `GSD_FILM_RUNNER must be the absolute path of a .mjs file that exports runFilm (got "${alt}")`);
    const m = (await import(pathToFileURL(alt).href)) as { runFilm?: unknown };
    if (typeof m.runFilm !== 'function') cannot('no-runner', `${alt} exports no runFilm(job)`);
    return m.runFilm as Runner;
  }
  const m = await import('../film-run.ts');
  return m.runFilm;
}

async function doRun(repo: string, n0: string, part: FilmPartKey | '', scene: string): Promise<number> {
  const pl = filmPlace(repo, n0, 'run');
  const L = load(pl);
  if (!L.exists) cannot('no-film', `no ${pl.rel(L.filmFile)}`, `gsdt-film init ${pl.n}, write the scenes, then gsdt-film run ${pl.n}`);
  for (const reason of ['no-personas', 'no-url', 'remote'] as const) {
    const p = L.problems.find((x) => x.reason === reason);
    if (p) cannot(reason, p.msg, reason === 'no-personas' ? 'gsdt-personas init, then fill it' : '');
  }
  const errs = L.problems.filter((p) => p.level === 'error');
  if (errs.length > 0) {
    for (const p of L.problems) err(`${problemLine(p)}\n`);
    die(`${plural(errs.length, 'problem', 'problems')} in the film — nothing was filmed. Fix them (gsdt-film check ${pl.n}), then run again`);
  }
  if (part === 'other' && L.film.other === null) usage(`--part other: ${pl.rel(L.filmFile)} has no ## Other cases`);
  if (scene !== '') {
    const all = filmScenes(L.film).filter((s) => part === '' || s.part === part);
    if (!all.some((s) => s.id === scene)) usage(`--scene ${scene}: no such scene${part !== '' ? ` in ${part}` : ''} (scenes: ${all.map((s) => s.id).join(', ') || 'none'})`);
  }
  const title = filmTitle(L.film, pl.top, pl.n, pl.pd);
  const job: FilmJob = {
    checkout: pl.top,
    main: pl.main,
    n: pl.n,
    pd: pl.pd,
    p: pl.p,
    filmFile: L.filmFile,
    resultFile: `${pl.pd}/${pl.p}${FILM_RESULT_SUFFIX}`,
    film: L.film,
    personas: L.personas.doc,
    url: (L.url as { ok: true; url: string }).url,
    title,
    seed: L.film.seedNone !== null ? '' : L.film.seed !== '' ? L.film.seed : FILM_SEED_DEFAULT,
    filmDir: L.dir.dir,
    videos: { main: path.join(L.dir.dir, filmVideoName(pl.p, title, 'main')), other: path.join(L.dir.dir, filmVideoName(pl.p, title, 'other')) },
    part,
    scene,
    code: filmCodeState(pl.top, pl.pd, pl.p, L.text),
    filmHash: filmHash(L.text, L.personas.text),
    env: process.env,
  };
  // from here the film passed its lint: a run that cannot film writes status: error with its reason
  // (filmResultError), so the flow's film step closes instead of naming the same run again
  const cannotFilm = (reason: string, detail: string, next = ''): never => {
    filmResultError(job.resultFile, { code: job.code, filmHash: job.filmHash, reason: `${reason}: ${detail}`, secrets: filmSecrets(job.film, job.env).secrets });
    return cannot(reason, detail, next);
  };
  for (const tool of ['ffmpeg', 'ffprobe']) {
    if (commandOnPath(tool) === null) cannotFilm('no-ffmpeg', `${tool} is not on PATH — the film is put together with ffmpeg`, 'install ffmpeg (it brings ffprobe), then run again');
  }
  const run = await runner(cannotFilm);
  return run(job);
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
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        pos.push(a);
    }
  }
  if (!['init', 'check', 'status', 'run'].includes(sub)) usage(`unknown subcommand: ${sub} (init, check, status, run)`);
  if (pos.length > 1) usage(`one phase number at most (got: ${pos.join(' ')})`);
  const n = pos[0] ?? '';
  if (n !== '' && !/^[0-9]+(\.[0-9]+)?$/.test(n)) usage(`invalid phase number: ${n}`);
  if (json && sub !== 'status') usage('--json goes with status');
  if ((partSet || scene !== '') && sub !== 'run') usage('--part and --scene go with run');
  switch (sub) {
    case 'init':
      return doInit(repo, n);
    case 'check':
      return doCheck(repo, n);
    case 'status':
      return doStatus(repo, n, json);
    default:
      return doRun(repo, n, part, scene);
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
