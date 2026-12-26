// src/personas.ts and src/film.ts — the project's personas and a phase's film (docs/plan-film.md
// §1–§3, the parts with no browser): the two parsers (good files, every problem with its line,
// CRLF), the lint, the states, the film dir and the video names, the result file's round trip
// (a secret never in it), scene ids, the `never say` words as whole words.
// Run: node --test tests/ts/p19-film.test.ts
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  FILM_DIR_MARK,
  FILM_VERBS,
  FILM_RESULT_SUFFIX,
  filmDir,
  filmDirClaim,
  filmCodeState,
  filmHash,
  filmParse,
  filmProblems,
  filmResultParse,
  filmResultSummary,
  filmResultText,
  filmSceneId,
  filmSecrets,
  filmResultError,
  filmResultFile,
  filmScenes,
  filmState,
  filmStep,
  filmVideoName,
  filmVideoPath,
  filmVersionFile,
  filmVersionHash,
  filmVersionMerge,
  filmVersionProblems,
  filmWhat,
  filmCurrentHash,
  filmOtherLabel,
} from '../../src/film.ts';
import type { FilmProblem, FilmResult } from '../../src/film.ts';
import { FILM_VERSION_VERBS, PERSONAS_FILE, PERSONAS_STUB_TEXT, personaFind, personaName, personasFilmText, neverSay, neverSayHit, personaLine, personaNames, personasParse, personasProblems, personasRead, personasState, personasWhat } from '../../src/personas.ts';
import type { PersonasState } from '../../src/personas.ts';
import { FILM_WHY_F1_MAX, FILM_WHY_MAX, filmDoStepWhy, blankRuns, captionHoldMs, filmWhy, nearestNames, captionQuotes, errorHit, filmPace, filmStepMs, parseFrameStats, placeholderHits, quotesUnseen, rawIdHits, testDataHits, textCheck } from '../../src/film-checks.ts';
import type { FrameStat } from '../../src/film-checks.ts';
import { FILM_ENCODE, FILM_FINISH, bgHtml, captionHtml, cardHtml, cardArgs, concatArgs, concatList, ffmpegMajor, filmRawDir, filmRawKey, filmRawScene, filmResultMerge, filmSheet, filterScriptOpt, journeyArgs, paneLayout, sceneArgs, sheetArgs, sheetPlan, statsArgs, textDir } from '../../src/film-compose.ts';
import { JOURNEYS_FILE, journeyNameProblem, journeyProblems, journeySheet, journeyStory, journeyTitle, journeyVideoName, journeysParse } from '../../src/film-journey.ts';
import { repo, sh, tmp, write } from './helpers.ts';
import { TASK_VERBS } from '../../src/ui.ts';

const PERSONAS = `# Personas

## People
- Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en
- Karim: clinic manager — jobs: sets prices, reads the month's report; device: laptop; language: en; shift: mornings

## World
- clinic: Green Valley Clinic, 14 Garden Road
- doctor: Dr. Salma Adel, dentist
- visit price: 350.00
- patient: Omar Hassan, born 12 Mar 1988

## Rules
- Captions use names only.
- never say: he, she

## Film
versions: ar, dark
- ar: locale=ar-EG; do: click: العربية
- dark: scheme=dark

## Notes
- this section is not read: anything: here
`;

const FILM = `# Film: 3 Sites and rooms

title: Sites and rooms
url: http://localhost:3007
seed: scripts/gsdt-film-seed.sh
allow: Test Kitchen
allow: Room 0x1

## Sign in: Mona
start: /sign-in
- fill: Username = mona
- fill: Password = {env:FILM_MONA_PASSWORD}
- click: Sign in
- see: Today

## Main
story: Mona sets up the clinic's rooms on her first morning.

### Scene: Add the first room
as: Mona
start: /rooms
- say: Mona opens the rooms list. It is empty.
- click: Add room
- fill: Name = Room 101
- select: Type = Consulting room
- click: Save
- see: Room 101
- say: The room is on the list, ready to book.

### Scene: Karim approves it!
as: Mona, Karim
start: /rooms
start[Karim]: /approvals
at: 1280
- say: Karim sees the new room waiting.
- [Karim] click: Approve
- hold: 1500
- go: /rooms
- press: Enter

## Other cases

### Scene: The same room twice
as: Mona
fresh: yes
start: /rooms
- click: Add room
- fill: Name = Room 101
- click: Save
- see: A room with this name already exists
- say: The same name is refused, with the reason.
`;

const okPersonas = () => {
  const doc = personasParse(PERSONAS);
  return { state: 'ok' as PersonasState, doc };
};
const OK_OPTS = { url: { ok: true as const, url: 'http://localhost:3007' }, seedFound: true };
const lint = (film: string, personas = okPersonas(), opts: Partial<typeof OK_OPTS> & { url?: { ok: true; url: string } | { ok: false; error: string } } = {}): FilmProblem[] =>
  filmProblems(filmParse(film), personas, { ...OK_OPTS, ...opts });
const errors = (ps: FilmProblem[]): FilmProblem[] => ps.filter((p) => p.level === 'error');
const findP = (ps: FilmProblem[], re: RegExp): FilmProblem | undefined => ps.find((p) => re.test(p.msg));
const mustHave = (ps: FilmProblem[], re: RegExp, line?: number, level: 'error' | 'warn' = 'error'): void => {
  const p = ps.find((x) => re.test(x.msg) && (line === undefined || x.line === line)) ?? findP(ps, re);
  assert.ok(p, `no problem ${re} in:\n${ps.map((x) => `${x.line}: ${x.msg}`).join('\n')}`);
  assert.equal(p.level, level, `${re}: level`);
  if (line !== undefined) assert.equal(p.line, line, `${re}: line`);
};

// ── the personas file ───────────────────────────────────────────────────────

test('personas: people, world, rules, never say, versions', () => {
  const d = personasParse(PERSONAS);
  assert.deepEqual(personaNames(d), ['Mona', 'Karim']);
  const mona = d.people[0];
  assert.ok(mona);
  assert.equal(mona.role, 'front-desk lead at Green Valley Clinic');
  assert.deepEqual(mona.jobs, ['books visits', 'checks patients in']);
  assert.equal(mona.device, 'office computer');
  assert.equal(mona.language, 'en');
  assert.equal(mona.line, 4);
  assert.deepEqual(d.people[1]?.other, { shift: 'mornings' }, 'an unknown key is kept');
  assert.deepEqual(d.world.map((w) => w.kind), ['clinic', 'doctor', 'visit price', 'patient']);
  assert.equal(d.world[0]?.value, 'Green Valley Clinic, 14 Garden Road');
  assert.equal(d.rules.length, 2);
  assert.deepEqual(neverSay(d), ['he', 'she']);
  assert.deepEqual(d.versions, ['ar', 'dark']);
  assert.deepEqual(personasProblems(d), []);
  assert.equal(d.stub, false);
});

test('personas: CRLF reads the same', () => {
  const a = personasParse(PERSONAS);
  const b = personasParse(PERSONAS.replace(/\n/g, '\r\n'));
  assert.deepEqual(b, a);
});

test('personas: problems carry their line', () => {
  const t = `# Personas\n\n## People\n- Mona: front desk\n- mona: someone else\n- Omar:\n- Lina: — jobs: x\n- no colon at all\n- Sara: nurse — jobs x\n\n## World\n- just words\n`;
  const ps = personasProblems(personasParse(t));
  const at = (re: RegExp): number | undefined => ps.find((p) => re.test(p.msg))?.line;
  assert.equal(at(/two people are called "mona"/i), 5, 'a duplicate, case-insensitive');
  assert.equal(at(/Omar has no role/), 6);
  assert.equal(at(/Lina has no role/), 7);
  assert.equal(at(/not a person line/), 8);
  assert.equal(at(/"jobs x" is not <key>: <value>/), 9);
  assert.equal(at(/not a world line/), 12);
});

test('personas: the stub, the states, the words', () => {
  assert.equal(personasParse(PERSONAS_STUB_TEXT).stub, true);
  assert.deepEqual(personaNames(personasParse(PERSONAS_STUB_TEXT)), [], 'the stub comment\'s example is no person');
  const r = repo();
  assert.equal(personasState(r), 'missing');
  write(path.join(r, PERSONAS_FILE), PERSONAS_STUB_TEXT);
  assert.equal(personasState(r), 'stub');
  write(path.join(r, PERSONAS_FILE), '# Personas\n\n## People\n\n## World\n- clinic: x\n');
  assert.equal(personasState(r), 'stub', 'no person = stub');
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  assert.equal(personasState(r), 'ok');
  assert.equal(personasRead(r).doc.people.length, 2);
  for (const s of ['missing', 'stub', 'ok'] as const) assert.notEqual(personasWhat(s), '');
});

test('personas: a person as one line an agent can paste (gsdt-personas show)', () => {
  const d = personasParse(PERSONAS);
  assert.equal(personaLine(d.people[0]!), 'Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en');
  assert.equal(personaLine(d.people[1]!), "Karim: clinic manager — jobs: sets prices, reads the month's report; device: laptop; language: en; shift: mornings", 'an unknown key is kept, last');
  const bare = personasParse('# Personas\n\n## People\n- Lina: nurse\n');
  assert.equal(personaLine(bare.people[0]!), 'Lina: nurse', 'no keys: no dash');
  for (const p of d.people) assert.deepEqual(personasParse(`# P\n\n## People\n- ${personaLine(p)}\n`).people.map(({ line: _l, ...x }) => x), [(({ line: _l, ...x }) => x)(p)], `${p.name}: the line reads back the same`);
});

test('never say: whole words, any case', () => {
  const words = ['he', 'she'];
  assert.equal(neverSayHit('The shelf is full.', words), '', '"she" does not match "shelf"');
  assert.equal(neverSayHit('Then the theme loads', words), '');
  assert.equal(neverSayHit('She books it.', words), 'she');
  assert.equal(neverSayHit('Mona says HE is late', words), 'he');
  assert.equal(neverSayHit('Mona (he) books', words), 'he');
  assert.equal(neverSayHit('Nothing here', []), '');
});

// ── the film file ───────────────────────────────────────────────────────────

test('film: header, sign in, parts, scenes, steps', () => {
  const f = filmParse(FILM);
  assert.equal(f.title, 'Sites and rooms');
  assert.equal(f.url, 'http://localhost:3007');
  assert.equal(f.seed, 'scripts/gsdt-film-seed.sh');
  assert.equal(f.seedNone, null);
  assert.deepEqual(f.allow, ['Test Kitchen', 'Room 0x1']);
  assert.equal(f.signins.length, 1);
  const si = f.signins[0];
  assert.ok(si);
  assert.equal(si.name, 'Mona');
  assert.equal(si.start, '/sign-in');
  assert.equal(si.steps.length, 4);
  assert.deepEqual({ verb: si.steps[1]?.verb, arg: si.steps[1]?.arg, line: si.steps[1]?.line }, { verb: 'fill', arg: 'Password = {env:FILM_MONA_PASSWORD}', line: 12 });
  assert.ok(f.main);
  assert.equal(f.main.story, "Mona sets up the clinic's rooms on her first morning.");
  assert.deepEqual(f.main.scenes.map((s) => s.id), ['add-the-first-room', 'karim-approves-it']);
  const two = f.main.scenes[1];
  assert.ok(two);
  assert.deepEqual(two.as, ['Mona', 'Karim']);
  assert.equal(two.start, '/rooms');
  assert.deepEqual(two.startFor, { Karim: '/approvals' });
  assert.equal(two.at, 1280);
  assert.equal(two.part, 'main');
  assert.deepEqual(two.steps.map((s) => [s.who, s.verb, s.arg]), [
    ['', 'say', 'Karim sees the new room waiting.'],
    ['Karim', 'click', 'Approve'],
    ['', 'hold', '1500'],
    ['', 'go', '/rooms'],
    ['', 'press', 'Enter'],
  ]);
  assert.equal(two.line, 30);
  assert.ok(f.other);
  const o = f.other.scenes[0];
  assert.ok(o);
  assert.equal(o.fresh, true);
  assert.equal(o.part, 'other');
  assert.equal(f.main.scenes[0]?.fresh, false);
  assert.deepEqual(errors(lint(FILM)), []);
  assert.deepEqual(lint(FILM), [], 'a clean file has no warning either');
});

test('film: CRLF reads the same', () => {
  assert.deepEqual(filmParse(FILM.replace(/\n/g, '\r\n')), filmParse(FILM));
});

test('film: comments and fences are not read', () => {
  const f = filmParse(`${FILM}\n<!--\n### Scene: In a comment\nas: Mona\n-->\n`);
  assert.equal(f.other?.scenes.length, 1);
});

test('scene ids: lower case, dashes, unicode letters kept', () => {
  assert.equal(filmSceneId('Add the first room'), 'add-the-first-room');
  assert.equal(filmSceneId('  Karim approves it! '), 'karim-approves-it');
  assert.equal(filmSceneId('Réserver — une salle / 2'), 'réserver-une-salle-2');
  assert.equal(filmSceneId('حجز موعد'), 'حجز-موعد');
});

test('film lint: every problem with its line', () => {
  const t = `# Film

seed: none the app has no data yet
note: {env:SECRET_IN_HEADER}

## Sign in: Nobody
start: /in
- click: Go

## Sign in: Mona
start: /in
- say: hello
- fill: Password = {env:OK_HERE}

## Main
story: {env:NOT_HERE}

### Scene: Bad one
as: Mona, Karim, Lina
- [Omar] click: X
- [Karim] click: Approve
- jump: up
- fill: Name
- select: Type
- hold: 0
- hold: 60001
- hold: soon
- say: She saves it.
- fill: Name = {env:NOR_HERE}
- see: ok

### Scene: Empty

### Scene: Bad one

### Scene: Quiet
as: Mona
start: /a
- click: A
`;
  const ps = lint(t);
  mustHave(ps, /Nobody is not in .planning\/PERSONAS.md/, 6);
  mustHave(ps, /sign-in step must be one of/, 12);
  mustHave(ps, /\{env:…\} only in a sign-in fill: value/, 4);
  mustHave(ps, /\{env:…\} only in a sign-in fill: value/, 16);
  mustHave(ps, /\{env:…\} only in a sign-in fill: value/, 29);
  assert.ok(!ps.some((p) => p.line === 13), 'a sign-in fill value may hold {env:…}');
  mustHave(ps, /more than two personas/, 19);
  mustHave(ps, /Lina is not in .planning\/PERSONAS.md/, 19);
  mustHave(ps, /\[Omar\]: not one of the scene's personas/, 20);
  assert.ok(!ps.some((p) => p.line === 21), '[Karim] is in as:');
  mustHave(ps, /"jump" is not a step/, 22);
  mustHave(ps, /fill: needs "<field> = <value>"/, 23);
  mustHave(ps, /select: needs "<field> = <value>"/, 24);
  for (const l of [25, 26, 27]) assert.ok(ps.some((p) => p.line === l && /hold:/.test(p.msg)), `hold at ${l}`);
  const f8 = ps.find((p) => p.line === 28);
  assert.equal(f8?.code, 'F8', 'never say is F8');
  assert.match(f8?.msg ?? '', /"she"/);
  mustHave(ps, /has no start:/, 18);
  mustHave(ps, /two scenes have the id bad-one/, 34);
  mustHave(ps, /Empty has no step/, 32);
  mustHave(ps, /Quiet has no say:/, 36, 'warn');
  mustHave(ps, /no as:/, 32);
});

test('film lint: the file level', () => {
  mustHave(lint('# Film\n\nurl: http://localhost:1\n'), /no ## Main/);
  mustHave(lint(FILM, okPersonas(), { url: { ok: false, error: 'nothing set' } }), /no app address/);
  const remote = lint(FILM.replace('http://localhost:3007', 'https://app.example.org'), okPersonas(), { url: { ok: true, url: 'https://app.example.org' } });
  const r = findP(remote, /not this machine/);
  assert.equal(r?.reason, 'remote');
  assert.equal(findP(lint(FILM, okPersonas(), { url: { ok: false, error: 'x' } }), /no app address/)?.reason, 'no-url');
  const noSeed = FILM.replace('seed: scripts/gsdt-film-seed.sh\n', '');
  mustHave(lint(noSeed, okPersonas(), { seedFound: false }), /no seed/);
  assert.ok(!findP(lint(noSeed, okPersonas(), { seedFound: true }), /no seed/), 'scripts/gsdt-film-seed.sh found');
  assert.ok(!findP(lint(FILM.replace('seed: scripts/gsdt-film-seed.sh', 'seed: none the demo data ships with the app'), okPersonas(), { seedFound: false }), /seed/));
  mustHave(lint(FILM.replace('seed: scripts/gsdt-film-seed.sh', 'seed: none'), okPersonas(), { seedFound: false }), /seed: none needs a reason/, 5);
  const stub = lint(FILM, { state: 'stub', doc: personasParse(PERSONAS_STUB_TEXT) });
  const np = findP(stub, /PERSONAS.md is not filled/);
  assert.equal(np?.reason, 'no-personas');
  assert.ok(!findP(stub, /is not in .planning\/PERSONAS.md/), 'no persona-name noise when there are no personas');
  const dup = personasParse(`${PERSONAS}`.replace('- Karim:', '- MONA: x\n- Karim:'));
  const dp = findP(lint(FILM, { state: 'ok', doc: dup }), /two people are called/);
  assert.equal(dp?.file, PERSONAS_FILE, 'a problem of the personas file names that file');
  assert.equal(dp?.line, 5);
  mustHave(lint(FILM.replace(/## Other cases[\s\S]*$/, '## Other cases\n')), /## Other cases has no scene/, undefined, 'warn');
  mustHave(lint('# Film\n\n## Main\n'), /## Main has no scene/);
});

test('film lint: a fill:/select: value or a caption the bad-take check would refuse is a warning (F2–F4)', () => {
  const t = FILM
    .replace('- fill: Name = Room 101\n- select: Type = Consulting room', '- fill: Name = test\n- select: Type = {{type}}')
    .replace('- say: Karim sees the new room waiting.', '- say: Karim sees room 3f2a9c1e-77b0-4d2c-9a51-0c6d2e4f8b13 waiting.')
    .replace("story: Mona sets up the clinic's rooms on her first morning.", 'story: Test User sets up the rooms.');
  const ps = lint(t);
  const at = (needle: string): number => t.split('\n').findIndex((l) => l.includes(needle)) + 1;
  mustHave(ps, /F2.*test data.*"test"/, at('fill: Name = test'), 'warn');
  mustHave(ps, /F4.*placeholder/, at('{{type}}'), 'warn');
  mustHave(ps, /F3.*raw id/, at('3f2a9c1e'), 'warn');
  mustHave(ps, /F2.*"test"/, at('story: Test User'), 'warn');
  assert.deepEqual(errors(ps), [], 'warnings only: check does not fail on them');
  assert.ok(!ps.some((p) => p.code === 'F2' && p.line === at('fill: Password')), 'a sign-in is off camera');
  assert.deepEqual(lint(FILM).filter((p) => /F[2-4]/.test(p.code ?? '')), [], 'real-looking values pass');
  assert.deepEqual(lint(t.replace('allow: Test Kitchen', 'allow: Test User')).filter((p) => p.line === at('story: Test User')), [], 'allow: lifts it');
});

// ── the film dir and the video names ────────────────────────────────────────

test('filmDir: film_dir, else ~/Movies or ~/Videos, never inside the repo', () => {
  const r = repo(path.join(tmp(), 'shop'));
  const home = tmp();
  const env = { HOME: home, USERPROFILE: home } as NodeJS.ProcessEnv;
  assert.deepEqual(filmDir(r, env), { dir: path.join(home, 'Videos', 'shop-journeys'), problem: '' });
  mkdirSync(path.join(home, 'Movies'));
  assert.deepEqual(filmDir(r, env), { dir: path.join(home, 'Movies', 'shop-journeys'), problem: '' });
  write(path.join(r, '.gsd.conf'), 'film_dir = ~/clips/shop\n');
  assert.deepEqual(filmDir(r, env), { dir: path.join(home, 'clips', 'shop'), problem: '' });
  write(path.join(r, '.gsd.conf'), 'film_dir = videos\n');
  const inside = filmDir(r, env);
  assert.equal(inside.dir, path.join(r, 'videos'));
  assert.match(inside.problem, /inside the repo/);
});

test('filmDirClaim: a folder made by hand gets one warning, then the marker; nothing of it is touched', () => {
  const base = tmp('claim');
  const fresh = path.join(base, 'new', 'films');
  assert.equal(filmDirClaim(fresh), '', 'a new folder: no warning');
  assert.ok(existsSync(path.join(fresh, FILM_DIR_MARK)), 'the marker');
  assert.equal(filmDirClaim(fresh), '', 'its own folder: no warning');
  const empty = path.join(base, 'empty');
  mkdirSync(empty);
  assert.equal(filmDirClaim(empty), '', 'an empty folder: no warning');
  const byHand = path.join(base, 'journeys');
  mkdirSync(byHand);
  writeFileSync(path.join(byHand, 'old take.mp4'), 'x');
  assert.equal(filmDirClaim(byHand), `⚠ ${byHand} already has files this command did not make — videos go there too (film_dir in .gsd.conf changes it)`);
  assert.deepEqual(readdirSync(byHand).sort(), [FILM_DIR_MARK, 'old take.mp4'], 'its files are kept; the marker is added');
  assert.equal(filmDirClaim(byHand), '', 'once');
});

test('filmVideoName: <NN> <title>.mp4, safe in a file name', () => {
  assert.equal(filmVideoName('03', 'Sites and rooms', 'main'), '03 Sites and rooms.mp4');
  assert.equal(filmVideoName('03.1', 'Sites and rooms', 'other'), '03.1 Sites and rooms - other cases.mp4');
  assert.equal(filmVideoName('07', 'Rooms: add / edit?  "fast"', 'main'), '07 Rooms add edit fast.mp4');
  assert.equal(filmVideoName('07', 'Ends with a dot.', 'main'), '07 Ends with a dot.mp4');
});

// ── the result file ─────────────────────────────────────────────────────────

const RESULT: FilmResult = {
  status: 'incomplete',
  code: 'abc123+def456',
  film: 'f'.repeat(64),
  taken: '2026-12-21 10:00',
  reason: '',
  scenes: [
    { id: 'add-the-first-room', part: 'main', filmed: true, seconds: 21.4, code: '', why: '' },
    { id: 'karim-approves-it', part: 'main', filmed: false, seconds: 0, code: 'F2', why: 'visible text looks like test data: "foo"' },
    { id: 'the-same-room-twice', part: 'other', filmed: true, seconds: 12, code: '', why: '' },
  ],
  videos: [
    { part: 'main', path: '/films/03 Sites and rooms.mp4', seconds: 30.5 },
    { part: 'other', path: '/films/03 Sites and rooms - other cases.mp4', seconds: 16 },
  ],
};

test('the result file: round trip', () => {
  const t = filmResultText(RESULT, []);
  assert.match(t, /^status: incomplete$/m);
  assert.match(t, /^- add-the-first-room: filmed 21.4$/m);
  assert.match(t, /^- karim-approves-it: left out — F2: visible text looks like test data: "foo"$/m);
  const back: FilmResult = { ...RESULT, videos: RESULT.videos.map((v) => ({ ...v, path: path.basename(v.path) })) };
  assert.deepEqual(filmResultParse(t), back, 'a video is read back by its file name');
  assert.deepEqual(filmResultParse(t.replace(/\n/g, '\r\n')), back, 'CRLF');
  const err: FilmResult = { ...RESULT, status: 'error', reason: 'seed: the seed exited 2', scenes: [], videos: [] };
  assert.deepEqual(filmResultParse(filmResultText(err, [])), err);
  assert.equal(FILM_RESULT_SUFFIX, '-FILM-RESULT.md');
});

test('the result file: a secret never reaches it', () => {
  const f = filmParse(FILM);
  const { secrets, missing } = filmSecrets(f, { FILM_MONA_PASSWORD: 's3cret-pw' });
  assert.deepEqual(missing, []);
  assert.deepEqual(secrets, [['FILM_MONA_PASSWORD', 's3cret-pw']]);
  assert.deepEqual(filmSecrets(f, {}).missing, ['FILM_MONA_PASSWORD']);
  const leaky: FilmResult = { ...RESULT, reason: 'typed s3cret-pw', scenes: [{ id: 'x', part: 'main', filmed: false, seconds: 0, code: 'F1', why: 'the field showed s3cret-pw' }] };
  const t = filmResultText(leaky, secrets);
  assert.ok(!t.includes('s3cret-pw'), t);
  assert.ok(t.includes('{env:FILM_MONA_PASSWORD}'));
});

// ── the state ───────────────────────────────────────────────────────────────

test('filmState: none, missing, incomplete, stale, ok', () => {
  const r = repo();
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  const pd = path.join(r, '.planning/phases/03-rooms');
  mkdirSync(pd, { recursive: true });
  assert.equal(filmState(r, pd, '03'), 'missing', 'no film file');
  write(path.join(pd, '03-FILM.md'), FILM);
  assert.equal(filmState(r, pd, '03'), 'missing', 'no result');
  const hash = filmHash(FILM, PERSONAS);
  const code = 'nope';
  const ALL: FilmResult = { ...RESULT, scenes: RESULT.scenes.map((x) => ({ ...x, filmed: true, seconds: 10, code: '', why: '' })) };
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'clean', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'ok');
  assert.equal(filmState(r, pd, '03', { code: 'other' }), 'stale', 'the code changed');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'clean', film: 'old', code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'stale', 'the film or the personas changed');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'incomplete', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'incomplete');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'clean', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'incomplete', 'a scene left out: incomplete, whatever the status line says');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'incomplete', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'ok', 'every scene filmed: clean, whatever order the runs came in');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'error', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'incomplete', 'an error is incomplete too');
  write(path.join(r, '.gsd.conf'), 'film = off\n');
  assert.equal(filmState(r, pd, '03', { code }), 'none');
  // the personas changed after the take: stale
  write(path.join(r, '.gsd.conf'), '');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'clean', film: hash, code }, []));
  write(path.join(r, PERSONAS_FILE), `${PERSONAS}- one more rule\n`);
  assert.equal(filmState(r, pd, '03', { code }), 'stale');
});

test('filmState: a .gsd.conf line that no screen depends on leaves the film as it is; one from 0.47.0 still counts', () => {
  const r = repo();
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  write(path.join(r, 'app.js'), 'one\n');
  write(path.join(r, '.gsd.conf'), 'ui_gates = warn\nplanner = gsd\n');
  const pd = path.join(r, '.planning/phases/03-rooms');
  write(path.join(pd, '03-FILM.md'), FILM);
  const ALL: FilmResult = { ...RESULT, status: 'clean', film: filmHash(FILM, PERSONAS), scenes: RESULT.scenes.map((x) => ({ ...x, filmed: true, seconds: 10, code: '', why: '' })) };
  const took = (code: string): void => void write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, code }, []));
  took(filmCodeState(r, pd, '03', FILM));
  assert.equal(filmState(r, pd, '03'), 'ok');
  write(path.join(r, '.gsd.conf'), 'ui_gates = warn\nplanner = gsdt\n');
  assert.equal(filmState(r, pd, '03'), 'ok');
  write(path.join(r, '.gsd.conf'), 'ui_gates = strict\nplanner = gsdt\n');
  assert.equal(filmState(r, pd, '03'), 'stale');
  // the hash of all files, as 0.47.0 took it
  sh(r, 'git', ['add', '-A', '--', '.', ':(exclude).planning']);
  took(`${sh(r, 'git', ['write-tree']).trim()}+none`);
  assert.equal(filmState(r, pd, '03'), 'ok');
  took(sh(r, 'git', ['write-tree']).trim());
  assert.equal(filmState(r, pd, '03'), 'stale', 'a film always names the layout too');
  took(filmCodeState(r, pd, '03', FILM));
  assert.equal(filmState(r, pd, '03'), 'ok');
  write(path.join(r, 'app.js'), 'two\n');
  assert.equal(filmState(r, pd, '03'), 'stale');
});

test('filmResultSummary: one answer for the run\'s last line and for status', () => {
  const film = filmParse(FILM);
  const sum = (r: FilmResult | null): string => { const x = filmResultSummary(film, r); return `${x.status}: ${x.words}`; };
  const filmed = (id: string, part: 'main' | 'other') => ({ id, part, filmed: true, seconds: 9, code: '', why: '' });
  const left = (id: string, part: 'main' | 'other', code = 'F2') => ({ id, part, filmed: false, seconds: 0, code, why: 'x' });
  const R = (scenes: FilmResult['scenes'], status: FilmResult['status'] = 'incomplete', reason = ''): FilmResult => ({ ...RESULT, status, reason, scenes });
  assert.equal(sum(null), 'none: not filmed yet');
  assert.equal(sum(R([filmed('add-the-first-room', 'main'), filmed('karim-approves-it', 'main'), filmed('the-same-room-twice', 'other')])), 'clean: clean (runner-checked)', 'whatever the status line says');
  assert.equal(sum(R([filmed('add-the-first-room', 'main'), filmed('karim-approves-it', 'main')], 'clean')), 'incomplete: incomplete — Other cases not filmed yet');
  assert.equal(sum(R([filmed('add-the-first-room', 'main'), left('karim-approves-it', 'main'), filmed('the-same-room-twice', 'other')], 'clean')), 'incomplete: incomplete — 1 scene left out (karim-approves-it)');
  assert.equal(sum(R([filmed('add-the-first-room', 'main'), filmed('the-same-room-twice', 'other')])), 'incomplete: incomplete — 1 scene not filmed yet (karim-approves-it)');
  assert.equal(sum(R([left('add-the-first-room', 'main', 'F1'), left('karim-approves-it', 'main')])), 'incomplete: incomplete — 2 scenes left out (add-the-first-room, karim-approves-it); Other cases not filmed yet');
  assert.equal(sum(R([filmed('add-the-first-room', 'main')], 'error', 'seed: the database is not running')), 'error: could not finish — seed: the database is not running');
});

// ── the runner's pure parts (src/film-checks.ts, src/film-compose.ts) ──────

test('captionHoldMs: max(1800, 55 × length), scaled by the pace', () => {
  assert.equal(captionHoldMs('short'), 1800);
  assert.equal(captionHoldMs('x'.repeat(40)), 2200);
  assert.equal(captionHoldMs('x'.repeat(40), 0.5), 1100);
  assert.equal(filmPace({}).caption, 1);
  assert.ok(filmPace({ GSDT_FILM_PACE: 'fast' }).caption < 0.5, 'fast is for tests');
  assert.equal(filmStepMs({}), 15000);
  assert.equal(filmStepMs({ GSDT_FILM_STEP_MS: '3000' }), 3000);
  assert.equal(filmStepMs({ GSDT_FILM_STEP_MS: 'soon' }), 15000);
});

test('F2 testDataHits: strong markers anywhere; test only when it looks like data; null only as a whole cell; allow lifts', () => {
  const w = (t: string, allow: string[] = []): string[] => testDataHits(t, allow).map((h) => h.what);
  // the strong markers, as whole words or tokens
  assert.deepEqual(w('foo bar'), ['foo']);
  assert.deepEqual(w('Room foobar'), ['foobar']);
  assert.deepEqual(w('baz and asdf'), ['baz', 'asdf']);
  assert.deepEqual(w('Lorem ipsum dolor sit amet'), ['lorem ipsum']);
  assert.deepEqual(w('QWERTY room'), ['qwerty']);
  assert.deepEqual(w('Dummy patient'), ['dummy']);
  assert.deepEqual(w('mail mona@example.com now'), ['example.com']);
  assert.deepEqual(w('Name [object Object]'), ['[object Object]']);
  assert.deepEqual(w('Owner: Undefined'), ['undefined']);
  assert.deepEqual(w('Price: NaN'), ['NaN']);
  assert.deepEqual(w('Nan Goldin, nan'), [], 'NaN in its exact case only');
  assert.deepEqual(w('TODO: price'), ['TODO']);
  assert.deepEqual(w('todo list for today'), [], 'TODO in upper case only');
  assert.deepEqual(w('UAT South'), ['UAT']);
  assert.deepEqual(w('Uat is a name'), [], 'UAT in upper case only');
  // bar alone is a real word
  for (const t of ['Juice Bar', '20 bar', '°C % bar lux', 'Bar chart']) assert.deepEqual(w(t), [], t);
  // test: only when it looks like data
  for (const t of ['test', 'Test 2', 'testing', 'tests', 'TEST', 'test test', 'Test A']) assert.deepEqual(w(t), ['test'], `a line that is just test: ${t}`);
  for (const t of ['test123', 'test1 room', 'test_user', 'user-test', 'qa.test@x.org', 'mona@test.com', 'Test User', 'test name', 'Test Clinic', 'TEST PATIENT']) assert.deepEqual(w(t), ['test'], t);
  for (const t of ['Blood test', 'Test results', 'Stress test booked', 'Testing the latest contest', 'Blood test.', 'Room test 4', 'A test of patience', 'Run the test again']) assert.deepEqual(w(t), [], t);
  // null
  assert.deepEqual(w('Room 101\tnull\t350.00'), ['null'], 'a whole cell');
  assert.deepEqual(w('null'), ['null'], 'a whole line');
  assert.deepEqual(w('The value is null here'), [], 'null in a sentence is a word');
  assert.deepEqual(w('Green Valley Clinic\nRoom 101'), []);
  // allow:
  assert.deepEqual(w('The Test Kitchen opens\nTest Kitchen', ['Test Kitchen']), [], 'allow:');
  assert.deepEqual(w('Test Kitchen\ntest', ['Test Kitchen']), ['test'], 'allow lifts that text only');
  assert.ok(testDataHits('Room 4\nTest User', [])[0]?.near.includes('Test User'));
});

test('F3 rawIdHits: a UUID or 24+ hex characters', () => {
  assert.equal(rawIdHits('Booking 3f2a9c1e-77b0-4d2c-9a51-0c6d2e4f8b13 saved').length, 1);
  assert.equal(rawIdHits('id 64b7f0c2a9e4d1f3b8c5a7e9').length, 1, '24 hex');
  assert.equal(rawIdHits('id 64b7f0c2a9e4d1f3b8c5a7e').length, 0, '23 hex');
  assert.equal(rawIdHits('Room 101, booked by Omar Hassan, 350.00').length, 0);
  assert.equal(rawIdHits('ref 64b7f0c2a9e4d1f3b8c5a7e9', ['ref 64b7f0c2a9e4d1f3b8c5a7e9']).length, 0, 'allow:');
});

test('F4 placeholderHits: {{…}}, ${…}, a bare %s', () => {
  assert.deepEqual(placeholderHits('Hello {{name}}').map((h) => h.what), ['{{name}}']);
  assert.deepEqual(placeholderHits('Total ${total}').map((h) => h.what), ['${total}']);
  assert.deepEqual(placeholderHits('Saved %s rooms').map((h) => h.what), ['%s']);
  assert.deepEqual(placeholderHits('50% sure, 100%s? no: %sx'), [], '%s only as a word');
  assert.deepEqual(placeholderHits('Price $350 {one}'), []);
  assert.deepEqual(placeholderHits('{{brand}}', ['{{brand}}']), [], 'allow:');
});

test('F5 errorHit: a page error, a 5xx, an error alert — unless a see: names the alert', () => {
  assert.equal(errorHit([], [], [], []), '');
  assert.match(errorHit([], ['TypeError: x is undefined'], [], []), /page error: TypeError/);
  assert.match(errorHit([], [], ['500 GET http://localhost/api/rooms'], []), /500 GET/);
  assert.match(errorHit(['Something went wrong'], [], [], []), /alert: "Something went wrong"/);
  assert.match(errorHit(['Saving failed: the name is taken'], [], [], []), /alert/);
  assert.equal(errorHit(['Room 101 saved'], [], [], []), '', 'an alert with no error word');
  assert.equal(errorHit(['Saving failed: a room named Garden Room already exists.'], [], [], ['already exists']), '', 'a refusal on purpose');
  assert.equal(errorHit(['Saving FAILED: room already EXISTS'], [], [], ['Already exists']), '', 'any case');
  assert.match(errorHit(['Saving failed: server error'], [], [], ['already exists']), /alert/, 'another text');
  assert.match(errorHit([], ['ReferenceError: y'], [], ['ReferenceError']), /page error/, 'a see: never excuses a page error');
});

test('F7 captionQuotes and quotesUnseen', () => {
  assert.deepEqual(captionQuotes('Mona types "Garden Room" and presses “Save”.'), ['Garden Room', 'Save']);
  assert.deepEqual(captionQuotes('No quote here, it\'s fine.'), []);
  assert.deepEqual(captionQuotes('An "" empty quote'), []);
  assert.deepEqual(quotesUnseen(['Garden Room', 'Save'], ['Rooms\nGARDEN  room\nSave']), [], 'any case, spaces folded');
  assert.deepEqual(quotesUnseen(['Garden Room', 'Archive'], ['Garden Room', 'Save']), ['Archive']);
});

test('F1 nearestNames: shared words first, then edit distance; at most n, each cut to 40', () => {
  const names = ['Cancel', 'Add room type', 'Rooms', 'Delete room type', 'Save', 'Help', 'Add room type', 'A very long button name that goes on and on and on'];
  assert.deepEqual(nearestNames('Save room type', names, 5), ['Add room type', 'Delete room type', 'Save', 'Rooms', 'Help']);
  assert.deepEqual(nearestNames('Sav', ['Help', 'Save', 'Seven'], 2), ['Save', 'Seven'], 'no shared word: the nearest spelling');
  assert.deepEqual(nearestNames('x', [], 5), []);
  assert.deepEqual(nearestNames('x', ['', '  '], 5), [], 'empty names are not names');
  const long = nearestNames('long button', names, 1)[0] ?? '';
  assert.ok(long.length <= 40 && long.endsWith('…'), long);
  assert.ok(nearestNames('Add', ['Add room type', 'Add room type'], 5).length === 1, 'each name once');
});

test('filmWhy: one line, cut to 160; F1 may say more (the names on screen)', () => {
  const long = 'x'.repeat(400);
  assert.equal(filmWhy(3, 'click: Save', long).length, FILM_WHY_MAX);
  assert.equal(filmWhy(3, 'click: Save', long, FILM_WHY_F1_MAX).length, FILM_WHY_F1_MAX);
  assert.ok(FILM_WHY_F1_MAX >= 250 && FILM_WHY_F1_MAX <= 270);
});

test('textCheck: F4 before F3 before F2, with the first hit', () => {
  assert.equal(textCheck('All good: Green Valley Clinic', []), null);
  assert.equal(textCheck('Hello {{name}}, test', [])?.code, 'F4');
  assert.equal(textCheck('id 3f2a9c1e-77b0-4d2c-9a51-0c6d2e4f8b13, test', [])?.code, 'F3');
  assert.equal(textCheck('Room 4\nTest User', [])?.code, 'F2');
  assert.equal(textCheck('Blood test, 20 bar', []), null);
});

test('blankRuns: short runs of near-white frames between two frames that are not', () => {
  const s = (ymins: number[]): FrameStat[] => ymins.map((ymin, n) => ({ n, ymin }));
  assert.deepEqual(blankRuns(s([16, 16, 240, 250, 16, 16])), [[2, 3]]);
  assert.deepEqual(blankRuns(s([240, 240, 16, 16])), [], 'at the start: a real blank page');
  assert.deepEqual(blankRuns(s([16, 16, 240, 240])), [], 'at the end');
  assert.deepEqual(blankRuns(s([16, ...Array(11).fill(250), 16])), [], 'longer than 10: left alone');
  assert.deepEqual(blankRuns(s([16, ...Array(10).fill(250), 16])), [[1, 10]]);
  assert.deepEqual(blankRuns(s([16, 240, 16, 236, 236, 30, 234, 16])), [[1, 1], [3, 4]], '234 is not blank');
  assert.deepEqual(blankRuns(s([16, 240, 16]), 0), [], 'maxRun 0 drops nothing');
});

test('parseFrameStats: the metadata=print lines', () => {
  const t = [
    '[Parsed_metadata_4 @ 0x1] frame:0    pts:0       pts_time:0',
    '[Parsed_metadata_4 @ 0x1] lavfi.signalstats.YMIN=16',
    'frame:1    pts:1       pts_time:0.04',
    'lavfi.signalstats.YMIN=241',
    'something else',
  ].join('\n');
  assert.deepEqual(parseFrameStats(t), [{ n: 0, ymin: 16 }, { n: 1, ymin: 241 }]);
  assert.deepEqual(parseFrameStats(''), []);
});

test('ffmpegMajor and the filter-script option', () => {
  assert.equal(ffmpegMajor('ffmpeg version 9.1 Copyright (c) 2000-2026 the FFmpeg developers'), 9);
  assert.equal(ffmpegMajor('ffmpeg version 6.1.1-3ubuntu5 Copyright (c) 2000-2023'), 6);
  assert.equal(ffmpegMajor('ffmpeg version n7.0.2 Copyright'), 7);
  assert.equal(ffmpegMajor('ffmpeg version N-118212-g1234 Copyright'), 99, 'a build from master is new');
  assert.equal(ffmpegMajor('nothing'), 0);
  assert.equal(filterScriptOpt(7), '-/filter_complex');
  assert.equal(filterScriptOpt(9), '-/filter_complex');
  assert.equal(filterScriptOpt(6), '-filter_complex_script');
  assert.equal(filterScriptOpt(0), '-filter_complex_script');
});

test('paneLayout: one pane is a 1280 viewport scaled up to the pane; two panes; and at:', () => {
  const one = paneLayout(1, null);
  assert.deepEqual(one.view, { width: 1280, height: 730 }, 'the pane\'s aspect ratio');
  assert.deepEqual(one.panes, [{ x: 180, y: 70, w: 1560, h: 890 }], 'scaled up ~22%');
  assert.ok(Math.abs(1560 / 1280 - 1.22) < 0.01);
  const two = paneLayout(2, null);
  assert.deepEqual(two.view, { width: 1180, height: 1000 }, 'two panes keep their sizes');
  assert.deepEqual(two.panes, [{ x: 14, y: 118, w: 940, h: 796 }, { x: 966, y: 118, w: 940, h: 796 }]);
  const narrow = paneLayout(1, 375);
  assert.deepEqual(narrow.view, { width: 375, height: 730 });
  assert.deepEqual(narrow.panes, [{ x: 731, y: 70, w: 458, h: 890 }], 'scaled by height only, centred: not stretched across the pane');
  const mid = paneLayout(1, 1100);
  assert.deepEqual(mid.view, { width: 1100, height: 628 });
  assert.deepEqual(mid.panes, [{ x: 180, y: 70, w: 1560, h: 890 }], 'scaled to fit the pane (1.42x)');
  const small = paneLayout(1, 1000);
  assert.ok((small.panes[0]?.w ?? 0) / 1000 <= 1.5, 'never above 1.5x');
  const wide = paneLayout(1, 1920);
  assert.deepEqual(wide.view, { width: 1920, height: 1096 });
  assert.deepEqual(wide.panes, [{ x: 180, y: 70, w: 1560, h: 890 }], 'scaled down to the pane');
  assert.deepEqual(paneLayout(1, 1280), one);
  for (const l of [one, two, narrow, mid, small, wide, paneLayout(2, 375)]) for (const p of l.panes) assert.ok(p.w % 2 === 0 && p.h % 2 === 0 && p.x >= 0 && p.x + p.w <= 1920 && p.y + p.h <= 960, JSON.stringify(p));
  for (const l of [one, narrow, mid, small, wide]) assert.ok(l.view.width % 2 === 0 || l.view.width === 375, JSON.stringify(l.view));
});

test('sceneArgs: one pane, captions by time, the filter graph through a file', () => {
  const panes = [{ x: 180, y: 70, w: 1560, h: 890, file: '/raw/a.webm', skip: 2.345, drop: [] as Array<[number, number]> }];
  const captions = [{ png: '/t/cap-0.png', start: 0, end: 3.5, pane: 0 }, { png: '/t/cap-1.png', start: 3.5, end: 9.25, pane: 0 }];
  const r = sceneArgs({ bg: '/t/bg.png', panes, captions, outline: null, total: 9.25, out: '/o/s.mp4', filterFile: '/t/f.txt', major: 9 });
  assert.equal(r.graph, [
    '[1:v]setpts=PTS-STARTPTS,fps=25,scale=1560:890:flags=lanczos[p0]',
    '[0:v][p0]overlay=180:70:eof_action=repeat[s0]',
    "[s0][2:v]overlay=0:960:enable='between(t,0.00,3.50)'[c0]",
    "[c0][3:v]overlay=0:960:enable='between(t,3.50,9.25)'[c1]",
    `[c1]${FILM_FINISH}[out]`,
  ].join(';'));
  assert.deepEqual(r.args, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-loop', '1', '-t', '9.25', '-i', '/t/bg.png',
    '-ss', '2.35', '-i', '/raw/a.webm',
    '-loop', '1', '-t', '9.25', '-i', '/t/cap-0.png',
    '-loop', '1', '-t', '9.25', '-i', '/t/cap-1.png',
    '-/filter_complex', '/t/f.txt', '-map', '[out]', '-t', '9.25',
    ...FILM_ENCODE, '/o/s.mp4',
  ]);
  const old = sceneArgs({ bg: '/t/bg.png', panes, captions, outline: null, total: 9.25, out: '/o/s.mp4', filterFile: '/t/f.txt', major: 6 });
  assert.ok(old.args.includes('-filter_complex_script') && !old.args.includes('-/filter_complex'), 'ffmpeg 6');
  assert.deepEqual(FILM_ENCODE, ['-r', '25', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-profile:v', 'high', '-level:v', '4.0', '-g', '50', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-chroma_sample_location', 'left', '-movflags', '+faststart', '-an']);
});

test('sceneArgs: two panes, the outline on whoever speaks, dropped blank frames', () => {
  const panes = [
    { x: 14, y: 118, w: 940, h: 796, file: '/raw/a.webm', skip: 1, drop: [[12, 14], [40, 40]] as Array<[number, number]> },
    { x: 966, y: 118, w: 940, h: 796, file: '/raw/b.webm', skip: 1.5, drop: [] as Array<[number, number]> },
  ];
  const captions = [
    { png: '/t/c0.png', start: 0, end: 2, pane: 0 },
    { png: '/t/c1.png', start: 2, end: 4, pane: 1 },
    { png: '/t/c2.png', start: 4, end: 6, pane: 0 },
  ];
  const r = sceneArgs({ bg: '/t/bg.png', panes, captions, outline: '/t/outline.png', total: 6, out: '/o/s.mp4', filterFile: '/t/f.txt', major: 7 });
  assert.equal(r.graph, [
    "[1:v]setpts=PTS-STARTPTS,fps=25,select='not(between(n,12,14)+between(n,40,40))',fps=25,scale=940:796:flags=lanczos[p0]",
    '[0:v][p0]overlay=14:118:eof_action=repeat[s0]',
    '[2:v]setpts=PTS-STARTPTS,fps=25,scale=940:796:flags=lanczos[p1]',
    '[s0][p1]overlay=966:118:eof_action=repeat[s1]',
    '[6:v]split=2[fr0][fr1]',
    "[s1][fr0]overlay=8:112:enable='between(t,0.00,2.00)+between(t,4.00,6.00)'[h0]",
    "[h0][fr1]overlay=960:112:enable='between(t,2.00,4.00)'[h1]",
    "[h1][3:v]overlay=0:960:enable='between(t,0.00,2.00)'[c0]",
    "[c0][4:v]overlay=0:960:enable='between(t,2.00,4.00)'[c1]",
    "[c1][5:v]overlay=0:960:enable='between(t,4.00,6.00)'[c2]",
    `[c2]${FILM_FINISH}[out]`,
  ].join(';'));
  assert.deepEqual(r.args.slice(0, 18), ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '6.00', '-i', '/t/bg.png', '-ss', '1.00', '-i', '/raw/a.webm', '-ss', '1.50', '-i', '/raw/b.webm']);
  assert.equal(r.args.filter((a) => a === '-i').length, 7, 'bg, two panes, three captions, the outline');
  const quiet = sceneArgs({ bg: '/t/bg.png', panes, captions: [], outline: '/t/outline.png', total: 6, out: '/o/s.mp4', filterFile: '/t/f.txt', major: 7 });
  assert.ok(!quiet.graph.includes('split'), 'no caption: no outline');
});

test('the card and every scene end in the same pinned picture settings, so the join never changes the stream', () => {
  const tail = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
  const pairs = [['-pix_fmt', 'yuv420p'], ['-color_range', 'tv'], ['-colorspace', 'bt709'], ['-color_primaries', 'bt709'], ['-color_trc', 'bt709'], ['-chroma_sample_location', 'left'], ['-profile:v', 'high'], ['-level:v', '4.0'], ['-g', '50']];
  const card = cardArgs('/t/card.png', 4, '/o/card.mp4');
  assert.equal(card[card.indexOf('-vf') + 1], `fps=25,${tail}`);
  const panes = [{ x: 180, y: 70, w: 1560, h: 890, file: '/raw/a.webm', skip: 0, drop: [] as Array<[number, number]> }];
  for (const major of [6, 9]) {
    const scene = sceneArgs({ bg: '/t/bg.png', panes, captions: [], outline: null, total: 3, out: '/o/s.mp4', filterFile: '/t/f.txt', major });
    assert.ok(scene.graph.endsWith(`[s0]${tail}[out]`), scene.graph);
    for (const args of [card, scene.args]) {
      for (const [k, v] of pairs) assert.equal(args[args.indexOf(k) + 1], v, `${k} ${v}`);
    }
  }
});

test('statsArgs, cardArgs, concat, sheet', () => {
  assert.deepEqual(statsArgs('/raw/a.webm', 1.234), ['-hide_banner', '-nostats', '-ss', '1.23', '-i', '/raw/a.webm', '-vf', 'setpts=PTS-STARTPTS,fps=25,scale=32:18:flags=area,signalstats,metadata=print:key=lavfi.signalstats.YMIN', '-f', 'null', '-']);
  assert.deepEqual(cardArgs('/t/card.png', 4, '/o/card.mp4'), ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '4.00', '-i', '/t/card.png', '-vf', `fps=25,${FILM_FINISH}`, '-t', '4.00', ...FILM_ENCODE, '/o/card.mp4']);
  assert.equal(concatList(['/a/card.mp4', "/b/it's.mp4"]), "file '/a/card.mp4'\nfile '/b/it'\\''s.mp4'\n");
  assert.deepEqual(concatArgs('/t/list.txt', '/o/v.mp4'), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', '/t/list.txt', '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', '/o/v.mp4']);
  assert.deepEqual(sheetPlan(12), { every: 5, n: 3, cols: 3, rows: 1 });
  assert.deepEqual(sheetPlan(60), { every: 5, n: 12, cols: 6, rows: 2 });
  assert.deepEqual(sheetPlan(600), { every: 25, n: 24, cols: 6, rows: 4 }, 'at most 24 tiles');
  assert.deepEqual(sheetPlan(0.5), { every: 5, n: 1, cols: 1, rows: 1 });
  assert.deepEqual(sheetArgs('/o/v.mp4', '/o/s.png', 12), ['-hide_banner', '-loglevel', 'error', '-y', '-i', '/o/v.mp4', '-vf', "select='isnan(prev_selected_t)+gte(t-prev_selected_t,5)',scale=480:-2,tile=3x1", '-frames:v', '1', '/o/s.png']);
});

test('the raw takes and the sheets: where they go', () => {
  assert.equal(filmRawDir('/m/app-journeys', '03'), path.join('/m/app-journeys', '.raw', '03'));
  assert.equal(filmRawScene('/m/app-journeys', '03', 'add-a-room'), path.join('/m/app-journeys', '.raw', '03', 'add-a-room.mp4'));
  assert.equal(filmSheet('/m/app-journeys', '03', 'other'), path.join('/m/app-journeys', '.raw', '03', 'other-sheet.png'));
});

test('filmResultMerge: a --scene retake keeps the other scenes and parts of the earlier result', () => {
  const scenes = [
    { id: 'a', part: 'main' as const },
    { id: 'b', part: 'main' as const },
    { id: 'c', part: 'other' as const },
  ];
  const old: FilmResult = {
    status: 'incomplete', code: 'c0', film: 'f0', taken: 't0', reason: '',
    scenes: [
      { id: 'a', part: 'main', filmed: true, seconds: 10, code: '', why: '' },
      { id: 'b', part: 'main', filmed: false, seconds: 0, code: 'F2', why: 'test' },
      { id: 'c', part: 'other', filmed: true, seconds: 7, code: '', why: '' },
      { id: 'gone', part: 'other', filmed: true, seconds: 3, code: '', why: '' },
    ],
    videos: [{ part: 'main', path: '/v/main.mp4', seconds: 14 }, { part: 'other', path: '/v/other.mp4', seconds: 11 }],
  };
  const run = { scenes: [{ id: 'b', part: 'main' as const, filmed: true, seconds: 8, code: '', why: '' }], videos: [{ part: 'main' as const, path: '/v/main.mp4', seconds: 22 }], parts: ['main' as const] };
  const m = filmResultMerge(old, run, scenes);
  assert.equal(m.status, 'clean');
  assert.deepEqual(m.scenes.map((s) => `${s.id}:${s.filmed}:${s.seconds}`), ['a:true:10', 'b:true:8', 'c:true:7'], 'film order; a scene no longer in the film is dropped');
  assert.deepEqual(m.videos, [{ part: 'main', path: '/v/main.mp4', seconds: 22 }, { part: 'other', path: '/v/other.mp4', seconds: 11 }]);
  const fresh = filmResultMerge(null, run, scenes);
  assert.equal(fresh.status, 'incomplete', 'a and c were never filmed');
  assert.deepEqual(fresh.scenes.map((s) => s.id), ['b']);
  const none = filmResultMerge(old, { scenes: [{ id: 'b', part: 'main', filmed: false, seconds: 0, code: 'F1', why: 'x' }], videos: [], parts: ['main'] }, scenes);
  assert.equal(none.status, 'incomplete');
  assert.deepEqual(none.videos, [{ part: 'other', path: '/v/other.mp4', seconds: 11 }], 'a part run with no video made lists none');
});

test('the rendered pictures escape every text', () => {
  const x = '<img src=x onerror=alert(1)> & "q"';
  for (const h of [bgHtml(x, x, [x, x], paneLayout(2, null)), captionHtml(x, x), cardHtml(x, x, x)]) {
    assert.ok(!h.includes('<img'), h);
    assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;'));
  }
  assert.ok(!bgHtml('T', '', ['Mona'], paneLayout(1, null)).includes('Mona'), 'one pane: no name over it');
  assert.ok(!/style="[^"]*font-family:[^"]*"[A-Za-z ]+"/.test(captionHtml('a', 'b')), 'a quoted font name would end the style attribute');
});

// ── part 2: the flow step (docs/plan-film.md §4) ───────────────────────────

test('the result file: a video is written by its file name only (no machine path); the reader keeps an older absolute one', () => {
  const t = filmResultText(RESULT, []);
  assert.match(t, /^video: 03 Sites and rooms\.mp4$/m);
  assert.match(t, /^video: 03 Sites and rooms - other cases\.mp4$/m);
  assert.ok(!t.includes('/films/'), t);
  assert.deepEqual(filmResultParse(t).videos.map((v) => v.path), ['03 Sites and rooms.mp4', '03 Sites and rooms - other cases.mp4']);
  assert.equal(filmVideoPath('/films', '03 Sites and rooms.mp4'), path.join('/films', '03 Sites and rooms.mp4'), 'a name: in the film dir');
  assert.equal(filmVideoPath('/films', '/old/03 x.mp4'), '/old/03 x.mp4', 'an older result with a full path: as written');
});

test('filmResultError: status error with the reason, the earlier scenes and videos kept', () => {
  const r = repo();
  const rf = path.join(r, `03${FILM_RESULT_SUFFIX}`);
  filmResultError(rf, { code: 'c1', filmHash: 'h1', reason: 'no-ffmpeg: ffmpeg is not on PATH', secrets: [] });
  let res = filmResultParse(readFileSync(rf, 'utf8'));
  assert.equal(res.status, 'error');
  assert.equal(res.reason, 'no-ffmpeg: ffmpeg is not on PATH');
  assert.deepEqual([res.code, res.film], ['c1', 'h1']);
  assert.match(res.taken, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  write(rf, filmResultText(RESULT, []));
  filmResultError(rf, { code: 'c2', filmHash: 'h2', reason: 'env: S3CRET-VALUE missing', secrets: [['X', 'S3CRET-VALUE']] });
  res = filmResultParse(readFileSync(rf, 'utf8'));
  assert.equal(res.status, 'error');
  assert.equal(res.scenes.length, 3, 'the earlier scenes are kept');
  assert.equal(res.videos.length, 2, 'the earlier videos are kept');
  assert.ok(!readFileSync(rf, 'utf8').includes('S3CRET-VALUE'), 'redacted');
});

test('FILM_VERBS: the walk\'s five step words first (written out: no import is read while the modules load)', () => {
  assert.deepEqual(FILM_VERBS.slice(0, TASK_VERBS.length), TASK_VERBS);
  assert.deepEqual(FILM_VERBS.slice(TASK_VERBS.length), ['say', 'go', 'hold']);
});

test('filmStep: none (film = off, no screens, ui_gates = off, the UI exemption), missing (open), incomplete, stale, ok (closed)', () => {
  const r = repo();
  const pd = path.join(r, '.planning/phases/03-rooms');
  mkdirSync(pd, { recursive: true });
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  const code = 'c';
  const st = (merged = false): ReturnType<typeof filmStep> => filmStep(r, pd, '03', { merged, code });
  // no screens
  assert.deepEqual(st(), { state: 'none', open: false, why: 'the phase has no screens' });
  write(path.join(pd, '03-UI-SPEC.md'), '# spec\n');
  // missing: no film file, then no result
  let s = st();
  assert.equal(s.state, 'missing');
  assert.equal(s.open, true, 'missing is the only open state');
  assert.equal(s.why, 'the phase has no video yet (no 03-FILM.md)');
  write(path.join(pd, '03-FILM.md'), FILM);
  s = st();
  assert.deepEqual([s.state, s.open, s.why], ['missing', true, 'the film never ran (no 03-FILM-RESULT.md)']);
  const hash = filmHash(FILM, PERSONAS);
  const ALL: FilmResult = { ...RESULT, scenes: RESULT.scenes.map((x) => ({ ...x, filmed: true, seconds: 10, code: '', why: '' })) };
  // incomplete: scenes left out, or the run could not film — closed (debt, never a loop)
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, film: hash, code }, []));
  s = st();
  assert.deepEqual([s.state, s.open], ['incomplete', false]);
  assert.equal(s.why, 'incomplete — 1 scene left out (karim-approves-it)');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'error', reason: 'no-ffmpeg: ffmpeg is not on PATH', scenes: [], videos: [], film: hash, code }, []));
  s = st();
  assert.deepEqual([s.state, s.open, s.why], ['incomplete', false, 'could not finish — no-ffmpeg: ffmpeg is not on PATH']);
  // stale — closed
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'clean', film: 'old', code }, []));
  s = st();
  assert.deepEqual([s.state, s.open, s.why], ['stale', false, filmWhat('stale')]);
  // ok
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...ALL, status: 'clean', film: hash, code }, []));
  assert.deepEqual(st(), { state: 'ok', open: false, why: '' });
  // each none, flipped one at a time from an open step
  rmSync(path.join(pd, `03${FILM_RESULT_SUFFIX}`));
  assert.equal(st().state, 'missing');
  write(path.join(r, '.gsd.conf'), 'film = off\n');
  assert.deepEqual(st(), { state: 'none', open: false, why: 'film = off in .gsd.conf' });
  write(path.join(r, '.gsd.conf'), 'ui_gates = off\n');
  assert.deepEqual(st(), { state: 'none', open: false, why: 'ui_gates = off' });
  write(path.join(r, '.gsd.conf'), '');
  assert.equal(st().open, true);
  // the UI exemption: the phase's UI review is already on the base branch (not for a merged phase: doctor)
  write(path.join(pd, '03-UI-REVIEW.md'), '# review\n');
  sh(r, 'git', ['add', '-A']);
  sh(r, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review']);
  const ex = st();
  assert.equal(ex.state, 'none');
  assert.match(ex.why, /03-UI-REVIEW\.md\) is already on the base branch/);
  assert.equal(st(true).state, 'missing', 'merged: the exemption is not asked (every landed phase has its review on the base)');
});

// ── part 4: versions (docs/plan-film.md §6) ─────────────────────────────────

test('personas ## Film: the versions and how each is made', () => {
  const d = personasParse(PERSONAS);
  assert.deepEqual(d.versions, ['ar', 'dark']);
  assert.deepEqual(d.versionLines.map((v) => [v.name, v.locale, v.scheme, v.steps.map((s) => `${s.verb}: ${s.arg}`).join('|')]), [['ar', 'ar-EG', '', 'click: العربية'], ['dark', '', 'dark', '']]);
  assert.equal(d.versionLines[0]?.line, 19);
  assert.equal(d.versionLines[0]?.steps[0]?.line, 19, 'a do: step carries its line in PERSONAS.md');
  assert.deepEqual(personasProblems(d), []);
  const two = personasParse('## People\n- Mona: desk\n\n## Film\nversions: ar\n- ar: locale=ar; do: click: العربية; do: fill: Search = غرفة; scheme=light\n');
  assert.deepEqual(two.versionLines[0]?.steps.map((s) => `${s.verb}: ${s.arg}`), ['click: العربية', 'fill: Search = غرفة']);
  assert.equal(two.versionLines[0]?.scheme, 'light');
});

test('personas ## Film: every problem with its line', () => {
  const t = '## People\n- Mona: desk\n\n## Film\nversions: ar, dark, Big, base, x_y, ar, plain\n- ar: locale=ar-EG; size=big\n- dark: scheme=dim\n- fr: locale=fr\n- plain:\n- ar2: locale=\n';
  const ps = personasProblems(personasParse(t));
  const at = (re: RegExp): number | undefined => ps.find((p) => re.test(p.msg))?.line;
  assert.equal(at(/"Big".*lower case/), 5);
  assert.equal(at(/"base" is the default video/), 5);
  assert.equal(at(/"x_y".*letters, digits and -/), 5);
  assert.equal(at(/"ar" is listed twice/), 5);
  assert.equal(at(/ar: "size=big" is not locale=, scheme= or do:/), 6, 'an unknown key');
  assert.equal(at(/dark: scheme= is dark or light, not "dim"/), 7);
  assert.equal(at(/a line for "fr", which versions: does not list/), 8);
  assert.equal(at(/plain: says nothing/), 9);
  assert.equal(at(/"ar2", which versions: does not list/), 10);
  const noLine = personasProblems(personasParse('## People\n- Mona: desk\n\n## Film\nversions: ar\n'));
  assert.equal(noLine[0]?.line, 5);
  assert.match(noLine[0]?.msg ?? '', /the version ar has no line \(- ar: locale=<tag>; scheme=dark\|light; do: <step>\): the runner would not know what makes it different/);
  const badStep = personasProblems(personasParse('## People\n- Mona: desk\n\n## Film\nversions: ar\n- ar: do: say: hi; do: click:; locale=a\n'));
  assert.ok(badStep.some((p) => /ar: do: "say" is not an off-camera step \(click, fill, select, press, see\)/.test(p.msg)), JSON.stringify(badStep));
  assert.ok(badStep.some((p) => /ar: do: click: needs a name/.test(p.msg)), JSON.stringify(badStep));
  assert.ok(badStep.some((p) => /ar: locale= is a language tag \(ar-EG, en\), not "a"/.test(p.msg)), JSON.stringify(badStep));
});

const AR_FILM = `# Film: 3 الغرف

title: المواقع والغرف

## Main
story: منى تجهز غرف العيادة في أول صباح لها.

### Scene: إضافة أول غرفة
as: Mona
start: /rooms
- say: تفتح منى قائمة الغرف.
- click: إضافة غرفة
- fill: الاسم = غرفة 101
- select: النوع = غرفة كشف
- click: حفظ
- see: غرفة 101
- say: الغرفة «غرفة 101» في القائمة.

### Scene: كريم يوافق
as: Mona, Karim
start: /rooms
start[Karim]: /approvals
- [Karim] click: موافقة
- say: يوافق كريم.

## Other cases

### Scene: نفس الغرفة مرتين
as: Mona
fresh: yes
start: /rooms
- click: إضافة غرفة
- say: يُرفض الاسم نفسه.
`;

test('a version film file: ids are the base file\'s by position; url, seed, app and sign-ins come from the base', () => {
  const base = filmParse(FILM);
  const v = filmVersionMerge(base, filmParse(AR_FILM));
  assert.deepEqual(filmScenes(v).map((s) => s.id), ['add-the-first-room', 'karim-approves-it', 'the-same-room-twice']);
  assert.deepEqual(filmScenes(v).map((s) => s.title), ['إضافة أول غرفة', 'كريم يوافق', 'نفس الغرفة مرتين'], 'the titles are the version\'s');
  assert.equal(v.title, 'المواقع والغرف');
  assert.equal(v.url, 'http://localhost:3007');
  assert.equal(v.seed, 'scripts/gsdt-film-seed.sh');
  assert.deepEqual(v.signins.map((s) => s.name), ['Mona']);
  assert.deepEqual(v.allow, ['Test Kitchen', 'Room 0x1'], 'the base\'s allow: too');
  assert.equal(v.main?.story, 'منى تجهز غرف العيادة في أول صباح لها.');
  const own = filmVersionMerge(base, filmParse(AR_FILM.replace('title: المواقع والغرف\n', 'title: المواقع\nurl: http://localhost:4000\nseed: none static\n')));
  assert.equal(own.url, 'http://localhost:4000', 'its own url: wins');
  assert.equal(own.seedNone, 'static');
  assert.equal(own.seed, '');
  const none = filmVersionMerge(base, null);
  assert.deepEqual(none, base, 'no version file: the base film');
  assert.equal(filmVersionMerge(filmParse(FILM.replace('title: Sites and rooms\n', '')), filmParse(AR_FILM.replace('title: المواقع والغرف\n', ''))).title, '', 'no title in either: the phase\'s name');
});

test('a version film file: the lint holds it to the base (parts, scenes, people, fresh) and to the declared names', () => {
  const base = filmParse(FILM);
  const vp = (text: string, name = 'ar', declared = ['ar', 'dark']): FilmProblem[] => filmVersionProblems(base, filmParse(text), { name, declared, file: '03-FILM.ar.md' });
  assert.deepEqual(vp(AR_FILM), []);
  const one = (text: string, re: RegExp, o: { name?: string; declared?: string[] } = {}): void => {
    const ps = vp(text, o.name, o.declared);
    assert.ok(ps.some((p) => re.test(p.msg) && p.level === 'error' && p.file === '03-FILM.ar.md'), `${re} in:\n${ps.map((p) => `${p.line}: ${p.msg}`).join('\n')}`);
  };
  one(AR_FILM.replace(/## Other cases[\s\S]*$/, ''), /## Other cases: the base film has it, this version has not/);
  one(AR_FILM.replace('### Scene: كريم يوافق\nas: Mona, Karim\nstart: /rooms\nstart[Karim]: /approvals\n- [Karim] click: موافقة\n- say: يوافق كريم.\n', ''), /## Main has 1 scene, the base film 2: a version has the same scenes in the same order/);
  one(AR_FILM.replace('as: Mona, Karim', 'as: Karim, Mona'), /scene 2 \(karim-approves-it\): as: Karim, Mona — the base film has as: Mona, Karim/);
  one(AR_FILM.replace('fresh: yes\n', ''), /scene 1 of ## Other cases \(the-same-room-twice\): fresh: no — the base film has fresh: yes/);
  one(AR_FILM, /03-FILM\.ar\.md is for the version "fr", which .planning\/PERSONAS\.md ## Film versions: does not list \(ar, dark\)/, { name: 'fr' });
  const line = vp(AR_FILM.replace('as: Mona, Karim', 'as: Karim')).find((p) => /as: Karim/.test(p.msg));
  assert.equal(line?.line, 20, 'the line of the version file');
});

test('a version: the video names, the raw folder, the result file', () => {
  assert.equal(filmVideoName('03', 'المواقع والغرف', 'main', 'ar'), '03 المواقع والغرف (AR).mp4');
  assert.equal(filmVideoName('03', 'Sites and rooms', 'other', 'dark'), '03 Sites and rooms - other cases (DARK).mp4');
  assert.equal(filmVideoName('03', 'Sites and rooms', 'main', ''), '03 Sites and rooms.mp4', 'the base: no suffix');
  assert.equal(filmRawKey('03', ''), '03');
  assert.equal(filmRawKey('03', 'ar'), '03.ar');
  assert.equal(filmRawScene('/m/f', filmRawKey('03', 'ar'), 'add-a-room'), path.join('/m/f', '.raw', '03.ar', 'add-a-room.mp4'));
  assert.equal(filmResultFile('/pd', '03', ''), path.join('/pd', '03-FILM-RESULT.md'));
  assert.equal(filmResultFile('/pd', '03', 'ar'), path.join('/pd', '03-FILM-RESULT.ar.md'));
  assert.equal(filmVersionFile('/pd', '03', 'ar'), path.join('/pd', '03-FILM.ar.md'));
});

test('a version: its state from its own result; filmStep and the base state never look at it', () => {
  const r = repo();
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  const pd = path.join(r, '.planning/phases/03-rooms');
  mkdirSync(pd, { recursive: true });
  write(path.join(pd, '03-UI-SPEC.md'), '# spec\n');
  write(path.join(pd, '03-FILM.md'), FILM);
  const code = 'c';
  const ALL: FilmResult = { ...RESULT, status: 'clean', code, scenes: RESULT.scenes.map((x) => ({ ...x, filmed: true, seconds: 10, code: '', why: '' })) };
  write(path.join(pd, '03-FILM-RESULT.md'), filmResultText({ ...ALL, film: filmHash(FILM, PERSONAS) }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'ok');
  assert.equal(filmState(r, pd, '03', { code, version: 'ar' }), 'missing', 'no result of the version');
  assert.deepEqual(filmStep(r, pd, '03', { code }), { state: 'ok', open: false, why: '' }, 'a version not filmed never opens the step');
  write(path.join(pd, '03-FILM-RESULT.ar.md'), filmResultText({ ...ALL, film: filmVersionHash(FILM, null, PERSONAS) }, []));
  assert.equal(filmState(r, pd, '03', { code, version: 'ar' }), 'ok', 'filmed from the base film file');
  write(path.join(pd, '03-FILM.ar.md'), AR_FILM);
  assert.equal(filmState(r, pd, '03', { code, version: 'ar' }), 'stale', 'its film file came after');
  write(path.join(pd, '03-FILM-RESULT.ar.md'), filmResultText({ ...RESULT, film: filmVersionHash(FILM, AR_FILM, PERSONAS), code }, []));
  assert.equal(filmState(r, pd, '03', { code, version: 'ar' }), 'incomplete');
  assert.deepEqual(filmStep(r, pd, '03', { code }), { state: 'ok', open: false, why: '' }, 'an incomplete version never opens the step');
  assert.notEqual(filmVersionHash(FILM, null, PERSONAS), filmVersionHash(FILM, AR_FILM, PERSONAS));
});

test('F7: “…” and «…» quote too; a dir= on every caption and card text', () => {
  assert.deepEqual(captionQuotes('الغرفة «غرفة 101» في القائمة و“حفظ”.'), ['غرفة 101', 'حفظ']);
  assert.deepEqual(quotesUnseen(['غرفة 101'], ['الغرف\nغرفة 101 (غرفة كشف)']), []);
  assert.match(captionHtml('Mona', 'تفتح منى قائمة الغرف.'), /<span class="cap" dir="rtl">تفتح منى قائمة الغرف\.<\/span>/);
  const card = cardHtml('المواقع والغرف', 'Other cases', 'منى تجهز الغرف.');
  assert.match(card, /<div dir="rtl"[^>]*>المواقع والغرف<\/div>/);
  assert.match(card, /<div dir="ltr"[^>]*>Other cases<\/div>/);
  assert.match(card, /<div dir="rtl"[^>]*>منى تجهز الغرف\.<\/div>/);
  assert.match(bgHtml('المواقع', 'إضافة', ['Mona'], paneLayout(1, null)), /<span dir="rtl"[^>]*>المواقع<\/span>/);
});

test('never say: the words apply as written — a translated caption is not held to a translation of them', () => {
  const p = okPersonas();
  const ps = filmProblems(filmVersionMerge(filmParse(FILM), filmParse(AR_FILM)), p, OK_OPTS);
  assert.ok(!ps.some((x) => x.code === 'F8'), JSON.stringify(ps));
  const lit = filmProblems(filmVersionMerge(filmParse(FILM), filmParse(AR_FILM.replace('- say: يوافق كريم.', '- say: يوافق كريم she.'))), p, OK_OPTS);
  assert.ok(lit.some((x) => x.code === 'F8'), 'the word itself, written in the version: refused');
});

test('a version with no title of its own takes the base\'s; the off-camera step words are the walk\'s', () => {
  assert.equal(filmVersionMerge(filmParse(FILM), filmParse(AR_FILM.replace('title: المواقع والغرف\n', ''))).title, 'Sites and rooms');
  assert.deepEqual(FILM_VERSION_VERBS, TASK_VERBS);
});

// ── part 4: journeys ────────────────────────────────────────────────────────

const JOURNEYS = `# Journeys

<!-- ## Journey: Not read -->
## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic and takes the first booking.
- 3: add-a-room
- 3: add-a-room-type
- 4.1: take-a-booking

## Notes
- not a journey: anything

## Journey: Closing the day
- 4.1: close-the-till
`;

test('journeys: the parser — name, story, the scenes in order, each with its line; CRLF reads the same', () => {
  const d = journeysParse(JOURNEYS);
  assert.deepEqual(d.journeys.map((j) => [j.name, j.story, j.line, j.scenes.map((s) => `${s.phase}:${s.id}@${s.line}`).join(' ')]), [
    ['Opening a new clinic', 'Mona sets up Green Valley Clinic and takes the first booking.', 4, '3:add-a-room@6 3:add-a-room-type@7 4.1:take-a-booking@8'],
    ['Closing the day', '', 13, '4.1:close-the-till@14'],
  ]);
  assert.deepEqual(d.problems, []);
  assert.deepEqual(journeysParse(JOURNEYS.replace(/\n/g, '\r\n')), d);
  assert.equal(JOURNEYS_FILE, '.planning/FILM-JOURNEYS.md');
});

test('journeys: every problem with its line', () => {
  const t = '## Journey: A\n- 3: add-a-room\n- 9: x\n- 3: nope\n- 5: y\n\n## Journey: a\n- 3: add-a-room\n\n## Journey: Empty\n\n## Journey: A/B?\n- 3: add-a-room\n- 3 add-a-room\n\n## Journey:\n## Journey: Ends with a dot.\n- 3: add-a-room\n';
  const lookup = (n: string): { ids: string[] | null; p: string } | null => (n === '3' ? { p: '03', ids: ['add-a-room', 'the-same-room-twice'] } : n === '5' ? { p: '05', ids: null } : null);
  const ps = journeyProblems(journeysParse(t), lookup, []);
  assert.deepEqual(ps.map((p) => `${p.line}: ${p.msg}`), [
    '3: phase 9 has no folder in .planning/phases/',
    "4: phase 3's film has no scene nope (scenes: add-a-room, the-same-room-twice)",
    '5: phase 5 has no film file (05-FILM.md): gsdt-film init 5',
    '7: two journeys are called "a" (lines 1 and 7)',
    '10: the journey "Empty" has no scene (- <phase>: <scene id>)',
    '12: "A/B?" cannot be a file name (no < > : " / \\ | ? *)',
    '14: not a scene line (- <phase>: <scene id>): 3 add-a-room',
    '16: a journey heading names it: ## Journey: <name>',
    '17: "Ends with a dot." cannot be a file name (no dot or space at either end, no double space)',
  ]);
  assert.equal(journeyNameProblem('Opening a new clinic'), '');
  assert.equal(journeyNameProblem('افتتاح عيادة جديدة'), '', 'any script');
});

test('journeys: the video and sheet names; the join re-encodes through the pinned settings, the card first', () => {
  assert.equal(journeyVideoName('Opening a new clinic'), 'Opening a new clinic.mp4');
  assert.equal(journeyVideoName('Opening a new clinic', 'ar'), 'Opening a new clinic (AR).mp4');
  assert.equal(journeySheet('/f', 'Opening a new clinic', 'ar'), path.join('/f', '.raw', 'journeys', 'Opening a new clinic (AR)-sheet.png'));
  const a = journeyArgs('/t/card.png', 4, ['/raw/03/a.mp4', '/raw/04.1/b.mp4'], '/f/.J.mp4.part-1');
  assert.deepEqual(a.slice(0, 16), ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '4.00', '-i', '/t/card.png', '-i', '/raw/03/a.mp4', '-i', '/raw/04.1/b.mp4', '-filter_complex', a[15] as string]);
  const g = a[15] as string;
  const norm = (i: number): string => `[${i}:v]setpts=PTS-STARTPTS,fps=25,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0b1220,${FILM_FINISH}[v${i}]`;
  assert.equal(g, `${norm(0)};${norm(1)};${norm(2)};[v0][v1][v2]concat=n=3:v=1:a=0[out]`, 'every input through FILM_FINISH, the card first');
  assert.ok(!a.includes('copy'), 'never a stream copy: an older take may carry other parameters');
  assert.deepEqual(a.slice(16), ['-map', '[out]', ...FILM_ENCODE, '-f', 'mp4', '/f/.J.mp4.part-1']);
});

// ── part 4, fix round: what the first real try of versions and journeys found ──

test('the film hash: the base holds People, World and Rules only; a version adds its own line; an older whole-file hash still counts', () => {
  const r = repo();
  const pd = path.join(r, '.planning/phases/03-rooms');
  mkdirSync(pd, { recursive: true });
  write(path.join(pd, '03-FILM.md'), FILM);
  const code = 'c';
  const ALL: FilmResult = { ...RESULT, status: 'clean', code, scenes: RESULT.scenes.map((x) => ({ ...x, filmed: true, seconds: 10, code: '', why: '' })) };
  const noFilm = PERSONAS.replace(/## Film\n[\s\S]*?(?=## Notes)/, '');
  const onlyAr = PERSONAS.replace('versions: ar, dark', 'versions: ar').replace('- dark: scheme=dark\n', '');
  const take = (personas: string, v: string): void => write(path.join(pd, `03-FILM-RESULT${v === '' ? '' : `.${v}`}.md`), filmResultText({ ...ALL, film: filmCurrentHash(FILM, null, personas, v) }, []));
  const st = (v: string): string => filmState(r, pd, '03', { code, version: v });
  write(path.join(r, PERSONAS_FILE), noFilm);
  take(noFilm, '');
  assert.equal(st(''), 'ok');
  write(path.join(r, PERSONAS_FILE), onlyAr);
  assert.equal(st(''), 'ok', 'declaring a version after the base was filmed: the base stays current');
  take(onlyAr, 'ar');
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  assert.equal(st('ar'), 'ok', 'adding dark touches ar not');
  take(PERSONAS, 'dark');
  assert.deepEqual(['', 'ar', 'dark'].map(st), ['ok', 'ok', 'ok']);
  write(path.join(r, PERSONAS_FILE), PERSONAS.replace('- ar: locale=ar-EG; do: click: العربية', '- ar: do: click: العربية'));
  assert.deepEqual(['', 'ar', 'dark'].map(st), ['ok', 'stale', 'ok'], 'its own line changed: ar only');
  write(path.join(r, PERSONAS_FILE), PERSONAS.replace('- this section is not read: anything: here', '- other notes'));
  assert.deepEqual(['', 'ar', 'dark'].map(st), ['ok', 'ok', 'ok'], 'a section the film never reads');
  write(path.join(r, PERSONAS_FILE), PERSONAS.replace('visit price: 350.00', 'visit price: 400.00'));
  assert.deepEqual(['', 'ar', 'dark'].map(st), ['stale', 'stale', 'stale'], 'a ## World line: all');
  // a result written before: the hash of the whole file still counts while the file is the same
  write(path.join(r, PERSONAS_FILE), PERSONAS);
  write(path.join(pd, '03-FILM-RESULT.md'), filmResultText({ ...ALL, film: filmHash(FILM, PERSONAS) }, []));
  write(path.join(pd, '03-FILM-RESULT.ar.md'), filmResultText({ ...ALL, film: filmVersionHash(FILM, null, PERSONAS) }, []));
  assert.deepEqual(['', 'ar'].map(st), ['ok', 'ok']);
  assert.equal(personasFilmText(PERSONAS).includes('## Film'), false);
  assert.match(personasFilmText(PERSONAS, 'ar'), /- ar: locale=ar-EG; do: click: العربية/);
  assert.doesNotMatch(personasFilmText(PERSONAS, 'ar'), /dark|Notes/);
});

const TJ = `# Journeys

## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic.
title[ar]: افتتاح عيادة جديدة
story[ar]: منى تجهز عيادة الوادي الأخضر.
- 3: add-a-room

## Journey: Closing the day
- 3: add-a-room
title[fr]: La fin de la journée
`;

test('journeys: title[<version>] and story[<version>]; a version that is not declared is a problem', () => {
  const d = journeysParse(TJ);
  const [a, b] = d.journeys;
  assert.equal(journeyTitle(a!, 'ar'), 'افتتاح عيادة جديدة');
  assert.equal(journeyStory(a!, 'ar'), 'منى تجهز عيادة الوادي الأخضر.');
  assert.equal(journeyTitle(a!, ''), 'Opening a new clinic');
  assert.equal(journeyStory(a!, ''), 'Mona sets up Green Valley Clinic.');
  assert.equal(journeyTitle(b!, 'ar'), 'Closing the day', 'none: the base name');
  assert.equal(journeyStory(b!, 'ar'), '', 'none: the base story');
  assert.equal(journeyVideoName(journeyTitle(a!, 'ar'), 'ar'), 'افتتاح عيادة جديدة (AR).mp4');
  const lookup = (): { ids: string[]; p: string } => ({ p: '03', ids: ['add-a-room'] });
  assert.deepEqual(journeyProblems(d, lookup, ['ar', 'dark']).map((p) => `${p.line}: ${p.msg}`), ['11: title[fr]: — fr is not a version of .planning/PERSONAS.md ## Film (versions: ar, dark)']);
  const badName = journeysParse('## Journey: A\ntitle[ar]: A/B\n- 3: add-a-room\n');
  assert.deepEqual(journeyProblems(badName, lookup, ['ar']).map((p) => `${p.line}: ${p.msg}`), ['2: "A/B" cannot be a file name (no < > : " / \\ | ? *)']);
});

test('textDir: the first strong character decides', () => {
  assert.equal(textDir('تفتح منى قائمة الغرف.'), 'rtl');
  assert.equal(textDir('“غرفة 101” is ready'), 'rtl', 'quotes and digits are not strong');
  assert.equal(textDir('101 שלום'), 'rtl', 'Hebrew');
  assert.equal(textDir('Mona opens «الغرف»'), 'ltr');
  assert.equal(textDir('2026 — 12'), 'ltr', 'nothing strong: ltr');
  assert.equal(textDir(''), 'ltr');
});

test('right to left: the caption bar, the top bar and the card follow their text', () => {
  const ar = captionHtml('دينا مصطفى', 'تفتح دينا قائمة الغرف.');
  assert.match(ar, /<div class="bar" dir="rtl"[^>]*display:flex/);
  assert.ok(ar.indexOf('class="who"') < ar.indexOf('class="cap"'), 'the name tag first: on the right in rtl');
  assert.match(ar, /<span class="cap" dir="rtl">تفتح دينا قائمة الغرف\.<\/span>/);
  assert.match(captionHtml('Mona', 'Mona opens the rooms.'), /<div class="bar" dir="ltr"/);
  assert.match(captionHtml('', 'تفتح القائمة.'), /<div class="bar" dir="rtl"/);
  assert.doesNotMatch(captionHtml('', 'x'), /class="who"/);
  const bg = bgHtml('غرف العيادة', 'إضافة غرفة', ['Mona'], paneLayout(1, null));
  assert.match(bg, /<div class="top" dir="rtl"[^>]*display:flex/);
  assert.ok(bg.indexOf('غرف العيادة') < bg.indexOf('إضافة غرفة'), 'the phase title first, the scene after it (right to left)');
  assert.match(bgHtml('Rooms', 'Add a room', ['Mona'], paneLayout(1, null)), /<div class="top" dir="ltr"/);
  const card = cardHtml('غرف العيادة', 'حالات أخرى', 'منى تضيف غرفة.');
  assert.match(card, /<body dir="rtl"/);
  assert.match(card, /<div dir="rtl"[^>]*>حالات أخرى<\/div>/);
  assert.match(cardHtml('Rooms', '', 'Mona adds a room.'), /<body dir="ltr"/);
});

test('a person\'s name in a version: name[<version>]; the steps still use the base name', () => {
  const t = PERSONAS.replace('language: en\n', 'language: en; name[ar]: منى سالم\n').replace('shift: mornings', 'shift: mornings; name[fr]: Karim B');
  const d = personasParse(t);
  const mona = personaFind(d, 'Mona')!;
  assert.deepEqual(mona.names, { ar: 'منى سالم' });
  assert.deepEqual(mona.other, {}, 'not an other key');
  assert.equal(personaName(mona, 'ar'), 'منى سالم');
  assert.equal(personaName(mona, 'dark'), 'Mona', 'none: the base name');
  assert.equal(personaName(mona, ''), 'Mona');
  assert.equal(personaFind(d, 'منى سالم'), null, 'the id is the base name');
  assert.match(personaLine(mona), /; name\[ar\]: منى سالم$/);
  assert.deepEqual(personasParse(`## People\n- ${personaLine(mona)}\n`).people[0]?.names, { ar: 'منى سالم' }, 'reads back the same');
  assert.deepEqual(personasProblems(d).map((p) => `${p.line}: ${p.msg}`), ['5: Karim: name[fr] — fr is not a version of ## Film (versions: ar, dark)']);
});

test('other: <label> in a film file: the card and the file name of the other cases video', () => {
  const f = filmParse(FILM.replace('title: Sites and rooms', 'title: Sites and rooms\nother: When things go another way'));
  assert.equal(f.otherLabel, 'When things go another way');
  assert.equal(filmOtherLabel(f), 'When things go another way');
  assert.equal(filmOtherLabel(filmParse(FILM)), 'Other cases', 'default');
  assert.equal(filmVideoName('03', 'Sites and rooms', 'other', '', f.otherLabel), '03 Sites and rooms - When things go another way.mp4');
  assert.equal(filmVideoName('03', 'المواقع والغرف', 'other', 'ar', 'حالات أخرى'), '03 المواقع والغرف - حالات أخرى (AR).mp4');
  assert.equal(filmVideoName('03', 'Sites and rooms', 'other'), '03 Sites and rooms - other cases.mp4', 'default unchanged');
  const ar = filmVersionMerge(f, filmParse(AR_FILM.replace('title: المواقع والغرف', 'title: المواقع والغرف\nother: حالات أخرى')));
  assert.equal(ar.otherLabel, 'حالات أخرى');
  assert.equal(filmVersionMerge(f, filmParse(AR_FILM)).otherLabel, 'When things go another way', 'none in the version: the base\'s, as title:');
});

test('a do: step of a version that fails says it runs before every scene', () => {
  const why = filmDoStepWhy({ line: 19, version: 'ar', verb: 'click', arg: 'العربية', err: 'no button "العربية" on screen' });
  assert.equal(why, '.planning/PERSONAS.md line 19, version ar: do: click: العربية (the step runs before every scene: make it safe to repeat): no button "العربية" on screen');
  assert.match(filmDoStepWhy({ line: 19, version: 'ar', verb: 'click', arg: 'x', err: 'y'.repeat(400) }), /make it safe to repeat/, 'the hint is never cut');
});
