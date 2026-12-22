// The REAL runner behind `gsdt-film run` (src/film-run.ts, docs/plan-film.md §3) in a real browser
// and a real ffmpeg, against the pages in tests/fixtures/film/: a clean film (two parts, a sign-in
// with a secret, two personas side by side, the seed), one scene per bad-take code F1–F7, a
// --scene retake, and a seed that fails.
//
// Needs a folder with Playwright and its Chromium installed, and ffmpeg + ffprobe on PATH:
//   GSD_PLAYWRIGHT_ROOT=<dir> node --test tests/node/film-browser.test.ts
// Without either it SKIPS, exit 0. GSD_TEST_REQUIRE_BROWSER=1 turns a missing browser into a
// failure; a missing ffmpeg fails only with GSD_TEST_REQUIRE_FFMPEG=1 too.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { filmResultParse } from '../../src/film.ts';
import type { FilmResult } from '../../src/film.ts';
import { HOST_PLAYWRIGHT_ROOT, PKG, WIN, baseEnv, gitOk, gsdt, has, hasnt, initRepo, is, mkWork, ok, pathWith, read, run, startServer, w } from './g4-env.ts';
import type { Env, Run, Server } from './g4-env.ts';

const PWROOT = HOST_PLAYWRIGHT_ROOT;
const NO_BROWSER: string | false =
  PWROOT === '' ? 'GSD_PLAYWRIGHT_ROOT is not set (a folder with playwright installed)'
    : !existsSync(path.join(PWROOT, 'node_modules/playwright/package.json')) && !existsSync(path.join(PWROOT, 'node_modules/@playwright/test/package.json')) ? `no playwright in ${PWROOT}/node_modules`
      : false;
if (NO_BROWSER !== false && process.env.GSD_TEST_REQUIRE_BROWSER === '1') throw new Error(`SKIP is a failure (GSD_TEST_REQUIRE_BROWSER=1): ${NO_BROWSER}`);
const hasTool = (t: string): boolean => spawnSync(t, ['-version'], { stdio: 'ignore' }).status === 0;
const NO_FFMPEG: string | false = !hasTool('ffmpeg') || !hasTool('ffprobe') ? 'ffmpeg and ffprobe are not on PATH' : false;
if (NO_FFMPEG !== false && process.env.GSD_TEST_REQUIRE_FFMPEG === '1') throw new Error(`SKIP is a failure (GSD_TEST_REQUIRE_FFMPEG=1): ${NO_FFMPEG}`);
const SKIP: string | false = NO_BROWSER !== false ? NO_BROWSER : NO_FFMPEG;
if (SKIP !== false) process.stdout.write(`SKIP: ${SKIP}\n`);

const BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH
  ?? (process.platform === 'darwin' ? path.join(homedir(), 'Library', 'Caches', 'ms-playwright')
    : WIN ? path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local'), 'ms-playwright')
      : path.join(process.env.XDG_CACHE_HOME ?? path.join(homedir(), '.cache'), 'ms-playwright'));

const W = mkWork('g4film-');
const EMPTY_GLOBAL = path.join(W, 'global', 'node_modules');
mkdirSync(EMPTY_GLOBAL, { recursive: true });
const ENV: Env = baseEnv(W, { GSD_NPM_GLOBAL_ROOT: EMPTY_GLOBAL, PLAYWRIGHT_BROWSERS_PATH: BROWSERS, GSDT_FILM_PACE: 'fast', GSDT_FILM_STEP_MS: '2500' });
ENV.PATH = pathWith(...(process.env.PATH ?? '').split(path.delimiter).filter((d) => d !== ''));
// the browser's profile and the runner's work folder are made under TMPDIR: here, so a leftover is seen
const TMP = path.join(W, 'tmp');
mkdirSync(TMP, { recursive: true });
ENV.TMPDIR = TMP;

const R = path.join(W, 'clinic');
const PD = path.join(R, '.planning/phases/03-rooms');
const FFILE = path.join(PD, '03-FILM.md');
const RFILE = path.join(PD, '03-FILM-RESULT.md');
const FILMS = path.join(W, 'films');
const SEEDLOG = path.join(W, 'seed.log');
const SECRET = 'Orchard-plum-73';
const MAIN = path.join(FILMS, '03 Rooms of the clinic.mp4');
const OTHER = path.join(FILMS, '03 Rooms of the clinic - other cases.mp4');
let PORT = 0;
const servers: Server[] = [];

const PERSONAS = `# Personas

## People
- Mona: front-desk lead at Green Valley Clinic — jobs: sets up the rooms; device: office computer; language: en
- Karim: clinic manager — jobs: approves new rooms; device: laptop; language: en

## World
- clinic: Green Valley Clinic, 14 Garden Road
- room: Garden Room, treatment room

## Rules
- never say: he, she
`;

const head = (seed: string): string => `# Film: 3 Rooms

title: Rooms of the clinic
url: http://127.0.0.1:${PORT}
seed: ${seed}
`;
const ADD_A_ROOM = `### Scene: Add a room
as: Mona
start: /rooms/
- say: Mona opens the rooms of Green Valley Clinic.
- click: Add room
- fill: Name = Garden Room
- select: Type = Treatment room
- click: Save
- see: Garden Room
- say: Mona sees "Garden Room" on the list.
- click: Rooms by floor
- see: Second floor
`;
const cleanFilm = (): string => `${head(`echo "$GSDT_FILM_PART:$GSDT_FILM_SCENE:$GSDT_FILM_URL" >> "${SEEDLOG}"`)}
## Sign in: Mona
start: /signin/
- fill: Username = mona
- fill: Password = {env:FILM_MONA_PASSWORD}
- click: Sign in
- see: Signed in as mona

## Main
story: Mona sets up the rooms of Green Valley Clinic.

${ADD_A_ROOM}
### Scene: Karim approves the room
as: Mona, Karim
fresh: yes
start: /rooms/
start[Karim]: /approvals/
- say: Mona asks Karim to approve the new room.
- [Karim] say: Karim opens the approvals.
- [Karim] click: Approve
- [Karim] see: approved by Karim
- say: Mona sees that the room is approved.

## Other cases
story: What the clinic is kept from doing.

### Scene: The same room twice
as: Mona
fresh: yes
start: /rooms/
- click: Add room
- fill: Name = Consulting Room 1
- click: Save
- see: already exists
- say: The same name is refused, with the reason.
`;
const bad = (title: string, start: string, steps: string): string => `### Scene: ${title}\nas: Mona\nstart: ${start}\n${steps}\n`;
const badFilm = (): string => `${head('none the pages are static')}
## Main
story: Every way a take goes wrong.

${bad('F1 a missing button', '/rooms/', '- say: Mona looks for the button.\n- click: Delete everything')}
${bad('F2 test data', '/bad/testdata.html', '- say: Mona reads the patients.')}
${bad('F3 a raw id', '/bad/uuid.html', '- say: Mona reads the booking.')}
${bad('F4 a placeholder', '/bad/placeholder.html', '- say: Mona is welcomed.')}
${bad('F5 an error', '/bad/error.html', '- say: Mona loads the report.\n- click: Load report\n- say: Mona reads it.')}
${bad('F6 a spinner', '/bad/spinner.html', '- say: Mona waits for the schedule.')}
${bad('F7 a caption that is not on screen', '/rooms/', '- say: Mona opens "Archived rooms".\n- hold: 200')}
${ADD_A_ROOM}`;
const retakeFilm = (quote: string): string => `${head('none the pages are static')}
## Main
story: Mona finds her way around the rooms.

${ADD_A_ROOM}
${bad('Open the floors', '/rooms/', `- say: Mona opens "${quote}".\n- click: Rooms by floor\n- see: Second floor`)}`;

const film = (args: string[], env: Env = {}): Run => gsdt(ENV, 'gsdt-film', ['run', '3', ...args], { cwd: R, env: { GSD_PLAYWRIGHT_ROOT: PWROOT, ...env } });
const result = (): FilmResult => filmResultParse(read(RFILE));
const probe = (f: string): { seconds: number; streams: string[]; size: string } => {
  const r = run(ENV, 'ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', f]);
  const j = JSON.parse(r.stdout) as { streams: Array<{ codec_type: string; width?: number; height?: number }>; format: { duration: string } };
  const v = j.streams.find((s) => s.codec_type === 'video');
  return { seconds: Number(j.format.duration), streams: j.streams.map((s) => s.codec_type), size: v ? `${v.width}x${v.height}` : '' };
};
const near = (label: string, got: number, want: number, tol: number): void => ok(`${label}: ${got.toFixed(2)} s, want ${want.toFixed(2)} ± ${tol}`, Math.abs(got - want) <= tol);
const filmedSum = (r: FilmResult, part: 'main' | 'other'): number => r.scenes.filter((s) => s.part === part && s.filmed).reduce((a, s) => a + s.seconds, 0);
const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d, { recursive: true }).map(String) : []);
const noChrome = (): void => {
  const p = spawnSync('pgrep', ['-f', W], { encoding: 'utf8' });
  ok(`no browser of this test is left running: ${p.stdout.trim()}`, (p.stdout ?? '').trim() === '');
  is('no work folder is left behind', readdirSync(TMP).filter((f) => f.startsWith('gsdt-film-')).join(' '), '');
};

test('setup: the pages are served, the repo has phase 3 and its personas', { skip: SKIP }, async () => {
  const s = await startServer(path.join(PKG, 'tests/fixtures/film'));
  servers.push(s);
  PORT = s.port;
  initRepo(ENV, R);
  w(path.join(R, '.gsd.conf'), `base = develop\ninstall = none\nfilm_dir = ${FILMS}\n`);
  w(path.join(R, '.planning/ROADMAP.md'), '# Roadmap\n\n## Phase Details\n\n### Phase 3: Rooms\n**Goal:** g\n');
  w(path.join(R, '.planning/PERSONAS.md'), PERSONAS);
  w(path.join(PD, '.keep'), '');
  gitOk(ENV, R, ['add', '-A']);
  gitOk(ENV, R, ['commit', '-qm', 'init']);
  gitOk(ENV, R, ['checkout', '-q', '-b', 'phase-3-rooms']);
});

test('a clean film: two videos, 1920x1080, the card and the scenes; the seed; two personas; the secret nowhere', { skip: SKIP }, () => {
  w(FFILE, cleanFilm());
  const missing = film([]);
  is('a {env:…} that is not set: exit 3', missing.status, 3);
  has('reason=env, naming the variable', missing.stderr, /reason=env: .*FILM_MONA_PASSWORD/);
  const r = film([], { FILM_MONA_PASSWORD: SECRET });
  is(`exit 0\n${r.out}`, r.status, 0);
  const res = result();
  is('status: clean', res.status, 'clean');
  is('every scene filmed', res.scenes.map((s) => `${s.id}:${s.filmed}`).join(' '), 'add-a-room:true karim-approves-the-room:true the-same-room-twice:true');
  for (const [f, part] of [[MAIN, 'main'], [OTHER, 'other']] as const) {
    ok(`${f} exists`, existsSync(f));
    const p = probe(f);
    is(`${part}: one video stream, no audio`, p.streams.join(','), 'video');
    is(`${part}: 1920x1080`, p.size, '1920x1080');
    near(`${part}: the card and the scenes`, p.seconds, 4 + filmedSum(res, part), 0.6);
    near(`${part}: the result's length`, res.videos.find((v) => v.part === part)?.seconds ?? 0, p.seconds, 0.2);
    ok(`${part}: its sheet`, existsSync(path.join(FILMS, '.raw', '03', `${part}-sheet.png`)));
    // the card and the scenes share every stream parameter: a reader never starts over at a join
    hasnt(`${part}: no change of stream parameters at a join`, run(ENV, 'ffmpeg', ['-hide_banner', '-i', f, '-vf', 'showinfo', '-f', 'null', '-']).stderr, 'Reconfiguring filter graph');
  }
  ok('the scenes have a length', res.scenes.every((s) => s.seconds > 1));
  has('one line per scene', r.stdout, /✔ add-a-room [0-9.]+ ?s/);
  has('the last line says what to do', r.stdout, /look at the sheets? once: .*main-sheet\.png/);
  // the seed: once per part, again for a fresh: yes scene that is not the part's first
  is('the seed ran per part and for fresh: yes', read(SEEDLOG).trim(), [`main::http://127.0.0.1:${PORT}`, `main:karim-approves-the-room:http://127.0.0.1:${PORT}`, `other::http://127.0.0.1:${PORT}`].join('\n'));
  // the secret
  for (const [what, text] of [['stdout', r.stdout], ['stderr', r.stderr], ['the result file', read(RFILE)], ['the film dir\'s names', walk(FILMS).join('\n')]] as const) hasnt(`${what} never holds the secret`, text, SECRET);
  ok('only the result file is written in the repo', gitOk(ENV, R, ['status', '--porcelain', '--untracked-files=all']).split('\n').filter((l) => l !== '').every((l) => /03-FILM(-RESULT)?\.md$/.test(l)));
  noChrome();
});

test('one scene per bad-take code: each left out with its code, the good one filmed', { skip: SKIP }, () => {
  w(FFILE, badFilm());
  const r = film([]);
  is(`exit 1\n${r.out}`, r.status, 1);
  const res = result();
  is('status: incomplete', res.status, 'incomplete');
  const code = (id: string): string => res.scenes.find((s) => s.id === id)?.code ?? '?';
  for (const [id, c] of [['f1-a-missing-button', 'F1'], ['f2-test-data', 'F2'], ['f3-a-raw-id', 'F3'], ['f4-a-placeholder', 'F4'], ['f5-an-error', 'F5'], ['f6-a-spinner', 'F6'], ['f7-a-caption-that-is-not-on-screen', 'F7']] as const) {
    is(`${id}: left out with ${c} (${res.scenes.find((s) => s.id === id)?.why ?? ''})`, code(id), c);
  }
  ok('each why names the line', res.scenes.filter((s) => !s.filmed).every((s) => /^line [0-9]+/.test(s.why) && s.why.length <= (s.code === 'F1' ? 260 : 160)));
  is('the good scene is filmed', res.scenes.find((s) => s.id === 'add-a-room')?.filmed, true);
  has('F1 names what is on screen, nearest first', res.scenes.find((s) => s.id === 'f1-a-missing-button')?.why ?? '', /on screen: .*"Add room"/);
  near('the video is the card and the good scene', probe(MAIN).seconds, 4 + filmedSum(res, 'main'), 0.6);
  has('the summary names a code', r.stdout, /✖ f2-test-data — F2: /);
  has('the last line says what to do', r.stdout, /gsdt-film run 3 --scene /);
  noChrome();
});

test('--scene: a retake films that scene only and joins it with the earlier take', { skip: SKIP }, () => {
  w(FFILE, retakeFilm('Archived floors'));
  const first = film([]);
  is(`exit 1\n${first.out}`, first.status, 1);
  is('the floors are left out with F7', result().scenes.map((s) => `${s.id}:${s.filmed ? 'filmed' : s.code}`).join(' '), 'add-a-room:filmed open-the-floors:F7');
  // a retake of the scene that passed: its own exit, the other scene's old failure in one plain line
  const again = film(['--scene', 'add-a-room']);
  is(`exit 0: the scene of this run was filmed\n${again.out}`, again.status, 0);
  has('this run\'s scene', again.stdout, /✔ add-a-room [0-9.]+ ?s/);
  hasnt('no ✖ for a scene this run did not film', again.stdout, '✖');
  has('the earlier failure, in one line', again.stdout, 'still left out from an earlier run: open-the-floors (F7)');
  has('the last line: the same words as status', again.stdout, 'incomplete — 1 scene left out (open-the-floors)');
  const st = gsdt(ENV, 'gsdt-film', ['status', '3'], { cwd: R });
  has('status says the same', st.stdout, 'incomplete — 1 scene left out (open-the-floors)');
  const raw = path.join(FILMS, '.raw', '03', 'add-a-room.mp4');
  const before = statSync(raw).mtimeMs;
  w(FFILE, retakeFilm('Rooms by floor'));
  const r = film(['--scene', 'open-the-floors']);
  is(`exit 0\n${r.out}`, r.status, 0);
  hasnt('add-a-room was not filmed again', r.stdout, /✔ add-a-room [0-9]/);
  has('its earlier take, in one line', r.stdout, 'from earlier takes: add-a-room');
  has('the last line', r.stdout, /clean \(runner-checked\) — look at the sheet once/);
  has('status says the same', gsdt(ENV, 'gsdt-film', ['status', '3'], { cwd: R }).stdout, 'clean (runner-checked), and current');
  is('…its raw take is the same file', statSync(raw).mtimeMs, before);
  const res = result();
  is('status: clean', res.status, 'clean');
  is('both scenes filmed', res.scenes.map((s) => `${s.id}:${s.filmed}`).join(' '), 'add-a-room:true open-the-floors:true');
  near('the video has both', probe(MAIN).seconds, 4 + filmedSum(res, 'main'), 0.6);
  noChrome();
});

test('two things with one name: the step goes to the one in the open dialog', { skip: SKIP }, () => {
  w(FFILE, `${head('none the pages are static')}
## Main
story: Mona adds a room type.

### Scene: Add a room type
as: Mona
start: /dialog/
- say: Mona adds a room type.
- click: New room type
- fill: Room type = Recovery room
- click: Save
- see: Room type Recovery room added.
`);
  const r = film([]);
  is(`exit 0\n${r.out}`, r.status, 0);
  is('filmed', result().scenes.map((s) => `${s.id}:${s.filmed ? 'filmed' : `${s.code} ${s.why}`}`).join(' '), 'add-a-room-type:filmed');
  noChrome();
});

test('a seed that fails: exit 3 reason=seed, its last line', { skip: SKIP }, () => {
  w(FFILE, retakeFilm('Rooms by floor').replace('seed: none the pages are static', 'seed: echo "starting"; echo "the clinic database is not running" >&2; exit 1'));
  const r = film([]);
  is(`exit 3\n${r.out}`, r.status, 3);
  has('reason=seed and its last line', r.stderr, /reason=seed: .*the clinic database is not running/);
  is('the result says error', result().status, 'error');
  noChrome();
});

test('no Playwright: exit 3 reason=no-playwright', { skip: SKIP }, () => {
  const r = film([], { GSD_PLAYWRIGHT_ROOT: undefined });
  is(`exit 3\n${r.out}`, r.status, 3);
  has('reason=no-playwright', r.stderr, 'reason=no-playwright');
});

// ── part 4: versions and journeys ──

const VPERSONAS = `${PERSONAS}
## Film
versions: ar, dark
- ar: locale=ar-EG; do: click: العربية
- dark: scheme=dark
`;
const LANG_FILM = (): string => `${head('none the pages are static')}
## Main
story: Mona adds the recovery room.

### Scene: Add a recovery room
as: Mona
start: /lang/
- say: Mona opens the rooms of Green Valley Clinic.
- see: Garden Room
- click: Add room
- see: Recovery Room added.
- say: Mona sees "Recovery Room added." under the list.
`;
const AR_FILM = `# Film: 3 الغرف

title: غرف العيادة

## Main
story: منى تضيف غرفة الإفاقة.

### Scene: إضافة غرفة إفاقة
as: Mona
start: /lang/
- say: تفتح منى «الغرف» في عيادة الوادي الأخضر.
- see: لغة المتصفح: ar-EG
- click: إضافة غرفة
- see: تمت إضافة غرفة الإفاقة.
- say: ترى منى «تمت إضافة غرفة الإفاقة.» تحت القائمة.
`;
const SCENE_ID = 'add-a-recovery-room';
/** the average luma of the app's pane in one frame (t = 1 s) of a composed take */
const paneLuma = (f: string): number => {
  const r = run(ENV, 'ffmpeg', ['-hide_banner', '-ss', '1', '-i', f, '-frames:v', '1', '-vf', 'crop=1400:700:260:160,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
  const m = /lavfi\.signalstats\.YAVG=([0-9.]+)/.exec(r.stderr);
  return m ? Number(m[1]) : -1;
};

/** where the browser draws the name tag and the text of a caption, and the parts of the top bar (left x of each box) */
const measure = (): { who: number; cap: number; capRight: number; whoLeft: number; title: number; scene: number; whoEn: number; capEn: number } => {
  const f = path.join(W, 'measure.mjs');
  w(f, `import { createRequire } from 'node:module';
const req = createRequire(${JSON.stringify(path.join(PWROOT, 'x.js'))});
let pw; try { pw = req('playwright'); } catch { pw = req('@playwright/test'); }
const c = await import(${JSON.stringify(pathToFileURL(path.join(PKG, 'src/film-compose.ts')).href)});
const b = await pw.chromium.launch({ headless: true });
const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const box = async (sel) => (await page.locator(sel).first().boundingBox());
await page.setContent(c.captionHtml('منى سالم', 'تفتح منى قائمة الغرف.'));
const who = await box('.who'), cap = await box('.cap');
await page.setContent(c.captionHtml('Mona', 'Mona opens the rooms.'));
const whoEn = await box('.who'), capEn = await box('.cap');
await page.setContent(c.bgHtml('غرف العيادة', 'إضافة غرفة', ['Mona'], c.paneLayout(1, null)));
const title = await box('.top > span:nth-child(1)'), scene = await box('.top > span:nth-child(3)');
await b.close();
process.stdout.write(JSON.stringify({ who: who.x, whoLeft: who.x, cap: cap.x, capRight: cap.x + cap.width, title: title.x, scene: scene.x, whoEn: whoEn.x, capEn: capEn.x }));
`);
  const r = run(ENV, process.execPath, [f]);
  is(`the measure ran\n${r.out}`, r.status, 0);
  return JSON.parse(r.stdout) as ReturnType<typeof measure>;
};

test('right to left, in the browser: the name tag right of the caption text, the phase title right of the scene title', { skip: SKIP }, () => {
  const m = measure();
  ok(`ar: the name tag (x ${m.whoLeft}) is to the right of the text (ends at ${m.capRight})`, m.whoLeft >= m.capRight);
  ok(`en: the name tag (x ${m.whoEn}) is to the left of the text (x ${m.capEn})`, m.whoEn < m.capEn);
  ok(`ar top bar: the phase title (x ${m.title}) is to the right of the scene title (x ${m.scene})`, m.title > m.scene);
  noChrome();
});

test('versions: the base, then ar (locale, a do: step, its film file, a right-to-left caption) and dark (the color scheme)', { skip: SKIP }, () => {
  w(path.join(R, '.planning/PERSONAS.md'), VPERSONAS.replace('language: en\n- Karim', 'language: en; name[ar]: منى سالم\n- Karim'));
  w(FFILE, LANG_FILM());
  w(path.join(PD, '03-FILM.ar.md'), AR_FILM);
  const c = gsdt(ENV, 'gsdt-film', ['check', '3'], { cwd: R });
  is(`check: exit 0\n${c.out}`, c.status, 0);
  const r = film([]);
  is(`exit 0\n${r.out}`, r.status, 0);
  has('the base first, then ar, then dark', r.stdout.split('\n').filter((l) => l.startsWith('▶ ')).join(' | '), '▶ base: 03-FILM.md | ▶ ar: 03-FILM.ar.md | ▶ dark: 03-FILM.md');
  for (const v of ['', '.ar', '.dark']) {
    const res = filmResultParse(read(path.join(PD, `03-FILM-RESULT${v}.md`)));
    is(`${v || 'base'}: every scene filmed (${res.scenes.map((s) => `${s.id}:${s.filmed ? 'filmed' : `${s.code} ${s.why}`}`).join(' ')})`, res.scenes.map((s) => `${s.id}:${s.filmed}`).join(' '), `${SCENE_ID}:true`);
    is(`${v || 'base'}: clean`, res.status, 'clean');
  }
  const AR = path.join(FILMS, '03 غرف العيادة (AR).mp4');
  const DARK = path.join(FILMS, '03 Rooms of the clinic (DARK).mp4');
  for (const f of [AR, DARK]) {
    ok(`${f} exists`, existsSync(f));
    is(`${f}: 1920x1080`, probe(f).size, '1920x1080');
  }
  has('the result names the ar video by its file name', read(path.join(PD, '03-FILM-RESULT.ar.md')), 'video: 03 غرف العيادة (AR).mp4');
  ok('each version its own raw folder', existsSync(path.join(FILMS, '.raw', '03.ar', `${SCENE_ID}.mp4`)) && existsSync(path.join(FILMS, '.raw', '03.dark', `${SCENE_ID}.mp4`)));
  const light = paneLuma(path.join(FILMS, '.raw', '03', `${SCENE_ID}.mp4`));
  const dark = paneLuma(path.join(FILMS, '.raw', '03.dark', `${SCENE_ID}.mp4`));
  ok(`the dark version's pane is dark (luma ${dark}), the base's light (luma ${light})`, light > 150 && dark >= 0 && dark < 80);
  has('status lists the versions', gsdt(ENV, 'gsdt-film', ['status', '3'], { cwd: R }).stdout, /ar \(03-FILM\.ar\.md\): clean \(runner-checked\), and current/);
  // a do: step that fails is that scene's bad take, and names the version's line
  w(path.join(R, '.planning/PERSONAS.md'), VPERSONAS.replace('do: click: العربية', 'do: click: Français'));
  const bad = film(['--version', 'ar']);
  is(`a failed do: step: exit 1\n${bad.out}`, bad.status, 1);
  has('F1 naming the version line, and what to do', filmResultParse(read(path.join(PD, '03-FILM-RESULT.ar.md'))).scenes[0]?.why ?? '', /\.planning\/PERSONAS\.md line [0-9]+, version ar: do: click: Français \(the step runs before every scene: make it safe to repeat\)/);
  w(path.join(R, '.planning/PERSONAS.md'), VPERSONAS);
  noChrome();
});

test('a journey: two scenes of two phases joined after a new card, re-encoded, 1920x1080, with its sheet', { skip: SKIP }, () => {
  const PD4 = path.join(R, '.planning/phases/04-floors');
  w(path.join(PD4, '04-FILM.md'), `${head('none the pages are static').replace('# Film: 3 Rooms', '# Film: 4 Floors').replace('title: Rooms of the clinic', 'title: Floors')}
## Main
story: Mona finds the rooms on each floor.

### Scene: The floors
as: Mona
start: /floor/
- say: Mona sees the rooms floor by floor.
- see: Second floor
`);
  const f4 = gsdt(ENV, 'gsdt-film', ['run', '4', '--version', 'base'], { cwd: R, env: { GSD_PLAYWRIGHT_ROOT: PWROOT } });
  is(`phase 4 filmed\n${f4.out}`, f4.status, 0);
  w(path.join(R, '.planning/FILM-JOURNEYS.md'), `# Journeys

## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic, floor by floor.
- 3: ${SCENE_ID}
- 4: the-floors
`);
  const before = gitOk(ENV, R, ['status', '--porcelain', '--untracked-files=all']);
  const j = gsdt(ENV, 'gsdt-film', ['journey'], { cwd: R, env: { GSD_PLAYWRIGHT_ROOT: PWROOT } });
  is(`exit 0\n${j.out}`, j.status, 0);
  const V = path.join(FILMS, 'Opening a new clinic.mp4');
  ok('one video', existsSync(V));
  const p = probe(V);
  is('1920x1080', p.size, '1920x1080');
  is('video only', p.streams.join(','), 'video');
  const takes = [path.join(FILMS, '.raw', '03', `${SCENE_ID}.mp4`), path.join(FILMS, '.raw', '04', 'the-floors.mp4')].map((f) => probe(f).seconds);
  near('the card and the two takes', p.seconds, 4 + (takes[0] as number) + (takes[1] as number), 0.6);
  hasnt('no change of stream parameters at a join', run(ENV, 'ffmpeg', ['-hide_banner', '-i', V, '-vf', 'showinfo', '-f', 'null', '-']).stderr, 'Reconfiguring filter graph');
  // the card first: the first frame is the dark card, not the app
  const first = run(ENV, 'ffmpeg', ['-hide_banner', '-i', V, '-frames:v', '1', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']).stderr;
  const y = Number(/YAVG=([0-9.]+)/.exec(first)?.[1] ?? '-1');
  ok(`the card comes first (the first frame is the dark card: luma ${y})`, y >= 0 && y < 60);
  ok('its sheet', existsSync(path.join(FILMS, '.raw', 'journeys', 'Opening a new clinic-sheet.png')));
  has('one line per journey', j.stdout, /✔ Opening a new clinic: .*Opening a new clinic\.mp4 \([0-9.]+s\)/);
  is('nothing is written in the repo (no result file for a journey)', gitOk(ENV, R, ['status', '--porcelain', '--untracked-files=all']), before);
  is('the film dir gets the video and the sheet only', walk(FILMS).filter((f) => /Opening a new clinic/.test(f)).sort().join(' | '), [path.join('.raw', 'journeys', 'Opening a new clinic-sheet.png'), 'Opening a new clinic.mp4'].join(' | '));
  noChrome();
});

test('teardown', { skip: SKIP }, () => {
  for (const s of servers) s.stop();
});
