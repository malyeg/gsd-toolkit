// src/personas.ts and src/film.ts — the project's personas and a phase's film (docs/plan-film.md
// §1–§3, the parts with no browser): the two parsers (good files, every problem with its line,
// CRLF), the lint, the states, the film dir and the video names, the result file's round trip
// (a secret never in it), scene ids, the `never say` words as whole words.
// Run: node --test tests/ts/p19-film.test.ts
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  FILM_RESULT_SUFFIX,
  filmDir,
  filmHash,
  filmParse,
  filmProblems,
  filmResultParse,
  filmResultText,
  filmSceneId,
  filmSecrets,
  filmState,
  filmVideoName,
} from '../../src/film.ts';
import type { FilmProblem, FilmResult } from '../../src/film.ts';
import { PERSONAS_FILE, PERSONAS_STUB_TEXT, neverSay, neverSayHit, personaNames, personasParse, personasProblems, personasRead, personasState, personasWhat } from '../../src/personas.ts';
import type { PersonasState } from '../../src/personas.ts';
import { repo, tmp, write } from './helpers.ts';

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
  assert.deepEqual(filmResultParse(t), RESULT);
  assert.deepEqual(filmResultParse(t.replace(/\n/g, '\r\n')), RESULT, 'CRLF');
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
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'clean', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'ok');
  assert.equal(filmState(r, pd, '03', { code: 'other' }), 'stale', 'the code changed');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'clean', film: 'old', code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'stale', 'the film or the personas changed');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'incomplete', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'incomplete');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'error', film: hash, code }, []));
  assert.equal(filmState(r, pd, '03', { code }), 'incomplete', 'an error is incomplete too');
  write(path.join(r, '.gsd.conf'), 'film = off\n');
  assert.equal(filmState(r, pd, '03', { code }), 'none');
  // the personas changed after the take: stale
  write(path.join(r, '.gsd.conf'), '');
  write(path.join(pd, `03${FILM_RESULT_SUFFIX}`), filmResultText({ ...RESULT, status: 'clean', film: hash, code }, []));
  write(path.join(r, PERSONAS_FILE), `${PERSONAS}- one more rule\n`);
  assert.equal(filmState(r, pd, '03', { code }), 'stale');
});
