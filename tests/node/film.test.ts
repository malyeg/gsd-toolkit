// The personas file and a phase's film (docs/plan-film.md §1–§3, no browser), black box: the
// commands gsdt-personas (init, status, refusals, --json) and gsdt-film (init with and without the
// LAYOUT's jobs and the SPEC's worked examples, check, status, and run up to the runner: every
// pre-flight reason with exit 3, usage errors, and a stub runner through GSD_FILM_RUNNER).
// Everything runs in throwaway repos with a throwaway HOME.
// Run: node --test tests/node/film.test.ts
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import { HOME, PKG, gsdt, git, lf, tmp, write } from './g1-helpers.ts';
import type { Run } from './g1-helpers.ts';

const PFILE = '.planning/PERSONAS.md';
const PD = '.planning/phases/03-sites-and-rooms';
const FFILE = `${PD}/03-FILM.md`;
const RFILE = `${PD}/03-FILM-RESULT.md`;
const read = (f: string): string => lf(readFileSync(f, 'utf8'));
const has = (what: string, text: string, pat: string | RegExp): void => assert.ok(typeof pat === 'string' ? text.includes(pat) : pat.test(text), `${what}: no ${String(pat)} in:\n${text}`);
const hasnt = (what: string, text: string, pat: string | RegExp): void => assert.ok(!(typeof pat === 'string' ? text.includes(pat) : pat.test(text)), `${what}: unexpected ${String(pat)} in:\n${text}`);

const PERSONAS = `# Personas

## People
- Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en
- Karim: clinic manager — jobs: sets prices; device: laptop; language: en

## World
- clinic: Green Valley Clinic, 14 Garden Road
- visit price: 350.00

## Rules
- Captions use names only.
- never say: he, she
`;

const FILM = `# Film: 3 Sites and rooms

url: http://localhost:3007
seed: none the demo data ships with the app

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
- say: Mona opens the rooms list.
- click: Add room
- fill: Name = Room 101
- click: Save
- see: Room 101

## Other cases

### Scene: The same room twice
as: Mona
fresh: yes
start: /rooms
- click: Add room
- fill: Name = Room 101
- click: Save
- see: A room with this name already exists
`;

const ROADMAP = '# Roadmap\n\n## Phase Details\n\n### Phase 3: Sites and rooms\n**Goal:** g\n';

/** a fake ffmpeg and ffprobe, first on PATH */
const FAKE_BIN = ((): string => {
  const d = tmp('fake-bin');
  for (const n of ['ffmpeg', 'ffprobe']) {
    writeFileSync(path.join(d, n), '#!/bin/sh\nexit 0\n');
    chmodSync(path.join(d, n), 0o755);
  }
  return d;
})();
const HOST_PATH = process.env.PATH ?? '';
const withFfmpeg = { PATH: [FAKE_BIN, path.join(PKG, 'bin'), HOST_PATH].join(path.delimiter) };
/** a PATH with git and nothing else (no ffmpeg anywhere) */
const NO_FFMPEG = ((): Record<string, string> => {
  const d = tmp('git-only');
  const g = HOST_PATH.split(path.delimiter).map((x) => path.join(x, 'git')).find((x) => existsSync(x));
  assert.ok(g, 'git on PATH');
  symlinkSync(g, path.join(d, 'git'));
  return { PATH: [d, path.join(PKG, 'bin')].join(path.delimiter) };
})();

/** a repo with phase 3's folder (and the personas when asked) */
function project(name: string, o: { personas?: string; film?: string; conf?: string; extra?: Record<string, string> } = {}): string {
  const r = tmp(name);
  git(r, 'init', '-q', '-b', 'develop');
  write(path.join(r, '.gsd.conf'), o.conf ?? 'base = develop\n');
  write(path.join(r, '.planning/ROADMAP.md'), ROADMAP);
  write(path.join(r, PD, '.keep'), '');
  if (o.personas !== undefined) write(path.join(r, PFILE), o.personas);
  if (o.film !== undefined) write(path.join(r, FFILE), o.film);
  for (const [f, t] of Object.entries(o.extra ?? {})) write(path.join(r, f), t);
  git(r, 'add', '-A');
  git(r, 'commit', '-q', '-m', 'c');
  return r;
}
const personas = (cwd: string, ...args: string[]): Run => gsdt('personas', args, { cwd });
const film = (cwd: string, args: string[], env: Record<string, string | undefined> = withFfmpeg): Run => gsdt('film', args, { cwd, env });

describe('gsdt-personas', () => {
  it('help, usage errors', () => {
    const h = gsdt('personas', ['--help']);
    assert.equal(h.status, 0);
    for (const c of ['gsdt-personas init', 'gsdt-personas status [--json]', 'gsdt-personas show [<Name>] [--json]', 'reason=no-personas', '.planning/PERSONAS.md', 'Exit:']) has('--help', h.stdout, c);
    has('the help says a state is not a failure', h.stdout.replace(/\s+/g, ' '), 'status: 0 also when the file is missing or still the stub');
    has('…and what a problem is', h.stdout.replace(/\s+/g, ' '), 'two people with one name, a person with no role');
    assert.equal(gsdt('personas', []).status, 64, 'no subcommand');
    const u = gsdt('personas', ['nope']);
    assert.equal(u.status, 64);
    has('names the subcommands', u.stderr, 'unknown subcommand: nope (init, status, show)');
    assert.equal(gsdt('personas', ['status', '--nope']).status, 64);
    assert.equal(gsdt('personas', ['init', '--json']).status, 64, '--json goes with status or show');
    assert.equal(personas(tmp('not-git'), 'status').status, 1, 'not a git repo');
  });

  it('init: needs .planning/, writes the stub, never over a filled file', () => {
    const r = tmp('pinit');
    git(r, 'init', '-q', '-b', 'develop');
    const no = personas(r, 'init');
    assert.equal(no.status, 1);
    has('says why', no.stderr, 'no .planning/');
    write(path.join(r, '.planning/PROJECT.md'), '# P\n');
    const i = personas(r, 'init');
    assert.equal(i.status, 0, i.out);
    has('the path', i.stdout, `${PFILE} (stub) written`);
    has('the stub line', read(path.join(r, PFILE)), '<!-- gsd:personas-stub');
    const again = personas(r, 'init');
    assert.equal(again.status, 0, 'the stub again: nothing to do');
    has('says so', again.stdout, 'still the stub');
    write(path.join(r, PFILE), PERSONAS);
    const filled = personas(r, 'init');
    assert.equal(filled.status, 1, 'a filled file is never overwritten');
    has('says why', filled.stderr, 'not overwritten');
    assert.equal(read(path.join(r, PFILE)), PERSONAS);
  });

  it('status: missing, stub, ok, problems, --json', () => {
    const r = project('pstatus');
    const m = personas(r, 'status');
    assert.equal(m.status, 0);
    has('missing', m.stdout, `${PFILE}: missing`);
    has('next', m.stdout, 'gsdt-personas init');
    write(path.join(r, PFILE), '# Personas\n\n<!-- gsd:personas-stub — x -->\n\n## People\n');
    has('stub', personas(r, 'status').stdout, 'not filled yet');
    write(path.join(r, PFILE), PERSONAS);
    const ok = personas(r, 'status');
    assert.equal(ok.status, 0, ok.out);
    has('ok', ok.stdout, `✔ ${PFILE}: filled — 2 people, 2 world lines, 2 rules`);
    has('a person with the role', ok.stdout, 'Mona: front-desk lead at Green Valley Clinic');
    has('never say', ok.stdout, 'never say: he, she');
    const j = JSON.parse(personas(r, 'status', '--json').stdout) as { state: string; people: Array<{ name: string; role: string; jobs: string[] }>; world: number; rules: number; neverSay: string[]; problems: unknown[] };
    assert.equal(j.state, 'ok');
    assert.deepEqual(j.people.map((p) => p.name), ['Mona', 'Karim']);
    assert.deepEqual(j.people[0]?.jobs, ['books visits', 'checks patients in']);
    assert.equal(j.world, 2);
    assert.equal(j.rules, 2);
    assert.deepEqual(j.neverSay, ['he', 'she']);
    assert.deepEqual(j.problems, []);
    // ## Film: the versions and how each is made
    write(path.join(r, PFILE), `${PERSONAS}\n## Film\nversions: ar, dark\n- ar: locale=ar-EG; do: click: العربية\n- dark: scheme=dark\n`);
    const v = personas(r, 'status');
    assert.equal(v.status, 0, v.out);
    has('the versions in words', v.stdout, 'Versions: ar (locale=ar-EG; do: click: العربية), dark (scheme=dark)');
    const vj = JSON.parse(personas(r, 'status', '--json').stdout) as { versions: string[]; versionLines: Array<{ name: string; locale: string; scheme: string; do: string[]; line: number }> };
    assert.deepEqual(vj.versions, ['ar', 'dark']);
    assert.deepEqual(vj.versionLines, [{ name: 'ar', locale: 'ar-EG', scheme: '', do: ['click: العربية'], line: 17 }, { name: 'dark', locale: '', scheme: 'dark', do: [], line: 18 }]);
    const sj = JSON.parse(personas(r, 'show', '--json').stdout) as { versionLines: Array<{ name: string }> };
    assert.deepEqual(sj.versionLines.map((x) => x.name), ['ar', 'dark'], 'show --json too');
    write(path.join(r, PFILE), `${PERSONAS}\n## Film\nversions: ar\n`);
    const nl = personas(r, 'status');
    assert.equal(nl.status, 1, 'a version with no line is a problem');
    has('with the line', nl.stdout, `${PFILE}:16: the version ar has no line`);
    write(path.join(r, PFILE), `${PERSONAS.replace('- Karim:', '- mona: twin\n- Karim:')}`);
    const bad = personas(r, 'status');
    assert.equal(bad.status, 1, 'problems: exit 1');
    has('with the line', bad.stdout, `${PFILE}:5: two people are called "mona"`);
    const bj = personas(r, 'status', '--json');
    assert.equal(bj.status, 1);
    assert.equal((JSON.parse(bj.stdout) as { problems: Array<{ line: number }> }).problems[0]?.line, 5);
  });

  it('show: the people as lines to paste, one person, --json, exit 3 without a filled file', () => {
    const r = project('pshow');
    const m = personas(r, 'show');
    assert.equal(m.status, 3, 'missing: exit 3');
    has('the reason', m.stderr, 'reason=no-personas');
    has('what to do', m.stderr, 'gsdt-personas init');
    write(path.join(r, PFILE), '# Personas\n\n<!-- gsd:personas-stub — x -->\n\n## People\n');
    const st = personas(r, 'show', '--json');
    assert.equal(st.status, 3, 'stub: exit 3');
    has('the reason', st.stderr, 'reason=no-personas');
    assert.equal(st.stdout, '', 'nothing on stdout');
    write(path.join(r, PFILE), PERSONAS);
    const all = personas(r, 'show');
    assert.equal(all.status, 0, all.out);
    assert.equal(all.stdout, 'Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en\nKarim: clinic manager — jobs: sets prices; device: laptop; language: en\n');
    const one = personas(r, 'show', 'karim');
    assert.equal(one.status, 0, 'a name, any case');
    assert.equal(one.stdout, 'Karim: clinic manager — jobs: sets prices; device: laptop; language: en\n');
    const no = personas(r, 'show', 'Omar');
    assert.equal(no.status, 1, 'not a person: refused');
    has('names the people', no.stderr, 'Omar is not in .planning/PERSONAS.md (people: Mona, Karim)');
    const j = JSON.parse(personas(r, 'show', '--json').stdout) as { file: string; people: Array<{ name: string; role: string; jobs: string[]; device: string; language: string }> };
    assert.equal(j.file, PFILE);
    assert.deepEqual(j.people.map((p) => p.name), ['Mona', 'Karim']);
    assert.equal(j.people[0]?.device, 'office computer');
    const jo = JSON.parse(personas(r, 'show', 'Mona', '--json').stdout) as { name: string; jobs: string[]; language: string };
    assert.equal(jo.name, 'Mona');
    assert.deepEqual(jo.jobs, ['books visits', 'checks patients in']);
    assert.equal(jo.language, 'en');
    write(path.join(r, PFILE), `${PERSONAS.replace('language: en\n', 'language: en; name[ar]: منى سالم\n')}\n## Film\nversions: ar\n- ar: do: click: العربية\n`);
    const jn = JSON.parse(personas(r, 'show', 'Mona', '--json').stdout) as { names: Record<string, string>; other: Record<string, string> };
    assert.deepEqual([jn.names, jn.other], [{ ar: 'منى سالم' }, {}], 'a version\'s name: names, not other');
    write(path.join(r, PFILE), PERSONAS);
    assert.equal(personas(r, 'show', 'Mona', 'Karim').status, 64, 'one name at most');
    assert.equal(personas(r, 'status', 'Mona').status, 64, 'a name goes with show');
  });

  it('runs in a worktree too (the checkout it stands in)', () => {
    const r = project('pwt', { personas: PERSONAS });
    const wt = `${r}-phase-3`;
    git(r, 'worktree', 'add', '-q', '-b', 'phase-3-sites-and-rooms', wt);
    has('ok in the worktree', personas(wt, 'status').stdout, '✔ ');
  });
});

describe('gsdt-film init', () => {
  it('help, usage, the phase', () => {
    const h = gsdt('film', ['--help']);
    assert.equal(h.status, 0);
    for (const c of ['gsdt-film init [<N>]', 'gsdt-film check [<N>]', 'gsdt-film status [<N>] [--json]', 'gsdt-film run [<N>] [--part main|other] [--scene <id>]', 'reason=', 'no-ffmpeg', 'env |', 'GSDT_FILM_PACE=fast', 'Exit:']) has('--help', h.stdout, c);
    const flat = h.stdout.replace(/\s+/g, ' ');
    has('run: the exit is about this run\'s scenes', flat, 'run: 0 when each scene this run filmed was filmed');
    has('status: 0 whatever the state', flat, 'status: 0 whatever the state');
    assert.equal(gsdt('film', []).status, 64);
    assert.equal(gsdt('film', ['nope']).status, 64);
    const r = project('fusage', { personas: PERSONAS });
    assert.equal(film(r, ['init', 'x']).status, 64, 'not a phase number');
    assert.equal(film(r, ['init', '3', '4']).status, 64, 'two numbers');
    assert.equal(film(r, ['check', '3', '--json']).status, 64, '--json goes with status');
    assert.equal(film(r, ['status', '3', '--part', 'main']).status, 64, '--part goes with run');
    const none = film(r, ['init']);
    assert.equal(none.status, 1, 'no number on the base branch');
    has('says how', none.stderr, 'needs a phase number');
    const nofolder = film(r, ['init', '9']);
    assert.equal(nofolder.status, 1);
    has('says why', nofolder.stderr, 'no .planning/phases/ folder for phase 9');
  });

  it('writes the stub: no LAYOUT, no SPEC', () => {
    const r = project('finit', { personas: PERSONAS });
    const i = film(r, ['init', '3']);
    assert.equal(i.status, 0, i.out);
    has('the path', i.stdout, `${FFILE} written`);
    const t = read(path.join(r, FFILE));
    has('the title', t, '# Film: 3 Sites and rooms');
    has('the defaults as comments', t, 'default: Sites and rooms');
    has('a sign-in example', t, '## Sign in: <Name>');
    has('main', t, '\n## Main\n');
    has('other cases', t, '\n## Other cases\n');
    has('the first persona', t, 'as: Mona');
    const again = film(r, ['init', '3']);
    assert.equal(again.status, 1, 'never over a film file');
    has('says why', again.stderr, 'already there');
  });

  it('the jobs of the LAYOUT as scenes, its sign-in as a real block, the worked examples as a list to pick from', () => {
    const layout = 'url: http://localhost:3007\nuser: front desk\n\n## Sign in\nstart: /login\n- fill: Email = {env:CLINIC_USER}\n- fill: Password = {env:CLINIC_PASSWORD}\n- click: Log in\n- see: Today\n\n## Tasks\n\n### T1: Book a visit\nstart: /visits\nbudget: 4\n- click: New visit\n\n### T2: Check a patient in\nstart: /today\nbudget: 2\n- click: Check in\n';
    const spec = `# Spec\n\n## Worked examples\n- EX-1: a visit on a holiday — not: booked anyway\n- EX-2: two visits at 9:00 for one doctor — not: both kept\n- EX-3: ${'a very long example '.repeat(8)}— not: x\n`;
    const r = project('finit2', { personas: PERSONAS, extra: { [`${PD}/03-LAYOUT.md`]: layout, [`${PD}/03-SPEC.md`]: spec } });
    assert.equal(film(r, ['init', '3']).status, 0);
    const t = read(path.join(r, FFILE));
    has('job 1', t, '### Scene: Book a visit');
    has('job 2', t, '### Scene: Check a patient in');
    const other = t.slice(t.indexOf('\n## Other cases'));
    has('the examples are a list to pick from', other, '<!-- pick the cases worth showing:');
    has('example 1', other, 'EX-1: a visit on a holiday');
    has('example 2', other, 'EX-2: two visits at 9:00 for one doctor');
    assert.ok(!other.includes('a very long example '.repeat(6)), 'an example is cut to 100 characters');
    hasnt('no scene per example', t, '### Scene: EX-');
    assert.equal((other.match(/^### Scene:/gm) ?? []).length, 1, 'one placeholder scene');
    hasnt('no template scene when there are jobs', t.slice(0, t.indexOf('\n## Other cases')), /^### Scene: </m);
    // the layout's own sign-in, as a real block for the first persona
    has('the sign-in block', t, '\n## Sign in: Mona\nstart: /login\n- fill: Email = {env:CLINIC_USER}\n- fill: Password = {env:CLINIC_PASSWORD}\n- click: Log in\n- see: Today\n');
    hasnt('not the generic example', t, '{env:FILM_<NAME>_PASSWORD}');
    has('where the url comes from', t, 'default: http://localhost:3007 (the url: of 03-LAYOUT.md; write url: when the app runs elsewhere)');
    const c = film(r, ['check', '3'], { ...withFfmpeg });
    hasnt('the sign-in block passes the lint', c.out, 'Sign in: Mona');
  });

  it('the url line says it is the phase\'s own port', () => {
    const r = project('finit3', { personas: PERSONAS, conf: 'base = develop\nui_url = http://localhost:{port:5173}\n' });
    assert.equal(film(r, ['init', '3']).status, 0);
    has('this phase\'s own port', read(path.join(r, FFILE)), "default: http://localhost:5176 (this phase's own port; write url: when the app runs elsewhere)");
    has('no layout sign-in: the generic example, in the comment', read(path.join(r, FFILE)), '## Sign in: <Name>');
  });
});

describe('gsdt-film check and status', () => {
  it('check: the stub has problems; a good file is clean', () => {
    const r = project('fcheck', { personas: PERSONAS });
    film(r, ['init', '3']);
    const c = film(r, ['check', '3']);
    assert.equal(c.status, 1, c.out);
    has('file:line', c.out, new RegExp(`✖ ${FFILE.replace(/\./g, '\\.')}:[0-9]+: `));
    write(path.join(r, FFILE), FILM);
    const ok = film(r, ['check', '3']);
    assert.equal(ok.status, 0, ok.out);
    has('the counts', ok.stdout, `✔ ${FFILE}: ready to film — main: 1 scene, other cases: 1 scene, 1 warning`);
    has('the warning, which does not fail', ok.out, 'The same room twice has no say:');
    write(path.join(r, FFILE), FILM.replace('- say: Mona opens the rooms list.', '- say: She opens the rooms list.'));
    const f8 = film(r, ['check', '3']);
    assert.equal(f8.status, 1);
    has('F8', f8.out, 'a caption holds "she"');
  });

  it('check: no personas, a remote app', () => {
    const r = project('fcheck2', { film: FILM });
    const c = film(r, ['check', '3']);
    assert.equal(c.status, 1);
    has('personas', c.out, `${PFILE} is missing`);
    write(path.join(r, PFILE), PERSONAS);
    write(path.join(r, FFILE), FILM.replace('http://localhost:3007', 'https://clinic.example.org'));
    has('remote', film(r, ['check', '3']).out, 'is not this machine');
  });

  it('status: the state, the scenes, the results, --json; read-only', () => {
    const r = project('fstatus', { personas: PERSONAS });
    const m = film(r, ['status', '3']);
    assert.equal(m.status, 0);
    has('no film yet', m.stdout, 'gsdt-film init 3');
    write(path.join(r, FFILE), FILM);
    const s = film(r, ['status', '3']);
    has('not filmed', s.stdout, 'not filmed yet');
    has('the scene', s.stdout, 'add-the-first-room');
    has('the video path', s.stdout, path.join(HOME, 'Videos', `${path.basename(r)}-journeys`, '03 Sites and rooms.mp4'));
    write(path.join(r, RFILE), '# Film result\n\nstatus: incomplete\ncode: x\nfilm: y\ntaken: 2026-12-21 10:00\n\n## Main\nvideo: /v/03 Sites and rooms.mp4\nlength: 12\n- add-the-first-room: filmed 12\n\n## Other cases\n- the-same-room-twice: left out — F2: visible text looks like test data: "foo"\n');
    const s2 = film(r, ['status', '3']);
    has('incomplete, with the same words as the run', s2.stdout, 'incomplete — 1 scene left out (the-same-room-twice)');
    has('a filmed scene', s2.stdout, 'filmed 12 s');
    has('a scene left out', s2.stdout, 'left out — F2: visible text looks like test data');
    const j = JSON.parse(film(r, ['status', '3', '--json']).stdout) as { state: string; parts: Array<{ part: string; scenes: Array<{ id: string; result: { filmed: boolean } | null }> }>; videos: { main: string } };
    assert.equal(j.state, 'incomplete');
    assert.equal(j.parts[0]?.scenes[0]?.id, 'add-the-first-room');
    assert.equal(j.parts[0]?.scenes[0]?.result?.filmed, true);
    assert.equal(j.parts[1]?.scenes[0]?.result?.filmed, false);
    assert.equal(git(r, 'status', '--porcelain', '--', PD).stdout.split('\n').filter((l) => l !== '').length, 2, 'status wrote nothing (the two files are the test\'s)');
    // a part never run: incomplete, whatever the status line says
    write(path.join(r, RFILE), '# Film result\n\nstatus: clean\ncode: x\nfilm: y\ntaken: 2026-12-21 10:00\n\n## Main\nvideo: /v/03 Sites and rooms.mp4\nlength: 12\n- add-the-first-room: filmed 12\n');
    has('a part never run', film(r, ['status', '3']).stdout, 'incomplete — Other cases not filmed yet');
    has('the film dir', film(r, ['status', '3']).stdout, `film dir: ${path.join(HOME, 'Videos', `${path.basename(r)}-journeys`)}`);
    // the result names a video by its file name (no machine path in a committed file); status prints it whole
    write(path.join(r, RFILE), '# Film result\n\nstatus: clean\ncode: x\nfilm: y\ntaken: 2026-12-21 10:00\n\n## Main\nvideo: 03 Sites and rooms.mp4\nlength: 12\n- add-the-first-room: filmed 12\n');
    const full = path.join(HOME, 'Videos', `${path.basename(r)}-journeys`, '03 Sites and rooms.mp4');
    has('a file name: the full path in the film dir', film(r, ['status', '3']).stdout, `video: ${full} (12 s)`);
    assert.equal((JSON.parse(film(r, ['status', '3', '--json']).stdout) as { videos: { main: string } }).videos.main, full, '--json too');
  });
});

describe('gsdt-film run (up to the runner)', () => {
  const STUB = ((): string => {
    const d = tmp('stub-runner');
    const f = path.join(d, 'runner.mjs');
    writeFileSync(f, `import { writeFileSync } from 'node:fs';
const film = await import(${JSON.stringify(pathToFileURL(path.join(PKG, 'src/film.ts')).href)});
export async function runFilm(job) {
  const { env, ...rest } = job;
  writeFileSync(env.STUB_OUT, JSON.stringify(rest));
  film.filmResultWrite(job, { status: 'clean', code: job.code, film: job.filmHash, taken: 'now', reason: 'typed ' + env.FILM_MONA_PASSWORD, scenes: [], videos: [] });
  return Number(env.STUB_RC ?? '0');
}
`);
    return f;
  })();

  it('every pre-flight reason: exit 3 and reason=<word>', () => {
    const r = project('frun', { personas: PERSONAS });
    const nofilm = film(r, ['run', '3']);
    assert.equal(nofilm.status, 3, nofilm.out);
    const noResult = (what: string): void => assert.ok(!existsSync(path.join(r, RFILE)), `${what}: nothing to film yet — no result file (the flow's film step stays open)`);
    noResult('no-film');
    has('no-film', nofilm.stderr, 'reason=no-film');
    write(path.join(r, FFILE), FILM);
    write(path.join(r, PFILE), '# Personas\n');
    const nop = film(r, ['run', '3']);
    assert.equal(nop.status, 3, nop.out);
    has('no-personas', nop.stderr, 'reason=no-personas');
    noResult('no-personas');
    write(path.join(r, PFILE), PERSONAS);
    write(path.join(r, FFILE), FILM.replace('https://x', '').replace('url: http://localhost:3007\n', ''));
    const nourl = film(r, ['run', '3']);
    assert.equal(nourl.status, 3, nourl.out);
    has('no-url', nourl.stderr, 'reason=no-url');
    noResult('no-url');
    write(path.join(r, FFILE), FILM.replace('http://localhost:3007', 'http://10.0.0.5:3007'));
    const remote = film(r, ['run', '3']);
    assert.equal(remote.status, 3, remote.out);
    has('remote', remote.stderr, 'reason=remote');
    noResult('remote');
    write(path.join(r, FFILE), FILM);
    const noff = film(r, ['run', '3'], NO_FFMPEG);
    assert.equal(noff.status, 3, noff.out);
    has('no-ffmpeg', noff.stderr, 'reason=no-ffmpeg');
    // could not film at all, after the film passed its lint: a result with status: error, so the flow's film step closes
    const errorResult = (what: string, reason: string): void => {
      const t = read(path.join(r, RFILE));
      has(`${what}: status error`, t, /^status: error$/m);
      has(`${what}: the reason`, t, new RegExp(`^reason: ${reason}: `, 'm'));
      hasnt(`${what}: the secret`, t, 'pw-s3cret');
      rmSync(path.join(r, RFILE));
    };
    errorResult('no-ffmpeg', 'no-ffmpeg');
    // the real runner: a {env:…} that is not set, then no Playwright (none in the repo, an empty global root)
    const noenv = film(r, ['run', '3']);
    assert.equal(noenv.status, 3, noenv.out);
    has('reason=env, the name only', noenv.stderr, /reason=env: .*FILM_MONA_PASSWORD/);
    errorResult('env', 'env');
    const nopw = film(r, ['run', '3'], { ...withFfmpeg, FILM_MONA_PASSWORD: 'pw-s3cret', GSD_NPM_GLOBAL_ROOT: tmp('no-global') });
    assert.equal(nopw.status, 3, nopw.out);
    has('reason=no-playwright', nopw.stderr, 'reason=no-playwright');
    hasnt('the secret is never printed', nopw.out, 'pw-s3cret');
    errorResult('no-playwright', 'no-playwright');
    const rel = film(r, ['run', '3'], { ...withFfmpeg, GSD_FILM_RUNNER: 'runner.mjs' });
    assert.equal(rel.status, 3, 'GSD_FILM_RUNNER must be an absolute path to a file');
    has('says so', rel.stderr, 'reason=no-runner');
    errorResult('no-runner', 'no-runner');
  });

  it('lint problems stop it with exit 1 before anything runs; usage errors 64', () => {
    const r = project('frun2', { personas: PERSONAS, film: FILM.replace('- click: Save\n- see: Room 101', '- jump: Save') });
    const out = path.join(tmp('o'), 'job.json');
    const l = film(r, ['run', '3'], { ...withFfmpeg, GSD_FILM_RUNNER: STUB, STUB_OUT: out });
    assert.equal(l.status, 1, l.out);
    has('the problem', l.out, '"jump" is not a step');
    assert.ok(!existsSync(out), 'the runner never ran');
    assert.ok(!existsSync(path.join(r, RFILE)), 'lint problems: no result file (the agent fixes the film; the step stays open)');
    write(path.join(r, FFILE), FILM);
    assert.equal(film(r, ['run', '3', '--part', 'side']).status, 64);
    assert.equal(film(r, ['run', '3', '--part']).status, 64);
    const sc = film(r, ['run', '3', '--scene', 'nope']);
    assert.equal(sc.status, 64);
    has('names the scenes', sc.stderr, 'add-the-first-room');
    assert.equal(film(r, ['run', '3', '--part', 'other', '--scene', 'add-the-first-room']).status, 64, 'the scene is not in that part');
    write(path.join(r, FFILE), FILM.replace(/## Other cases[\s\S]*$/, ''));
    assert.equal(film(r, ['run', '3', '--part', 'other']).status, 64, 'no ## Other cases');
  });

  it('hands the job to GSD_FILM_RUNNER and passes its exit code through', () => {
    const r = project('frun3', { personas: PERSONAS, film: FILM });
    const wt = `${r}-phase-3`;
    git(r, 'worktree', 'add', '-q', '-b', 'phase-3-sites-and-rooms', wt);
    const out = path.join(tmp('o'), 'job.json');
    const env = { ...withFfmpeg, GSD_FILM_RUNNER: STUB, STUB_OUT: out, STUB_RC: '1', FILM_MONA_PASSWORD: 'pw-s3cret' };
    const x = film(wt, ['run', '--part', 'main', '--scene', 'add-the-first-room'], env);
    assert.equal(x.status, 1, x.out);
    const job = JSON.parse(readFileSync(out, 'utf8')) as Record<string, unknown> & { film: { main: { scenes: Array<{ id: string }> } }; personas: { people: unknown[] }; videos: { main: string; other: string } };
    assert.equal(job.n, '3');
    assert.equal(job.p, '03');
    assert.equal(job.checkout, wt);
    assert.equal(job.part, 'main');
    assert.equal(job.scene, 'add-the-first-room');
    assert.equal(job.url, 'http://localhost:3007');
    assert.equal(job.title, 'Sites and rooms');
    assert.equal(job.seed, '');
    assert.equal(job.film.main.scenes[0]?.id, 'add-the-first-room');
    assert.equal(job.personas.people.length, 2);
    assert.equal(job.filmDir, path.join(HOME, 'Videos', `${path.basename(r)}-journeys`));
    assert.equal(job.videos.main, path.join(job.filmDir as string, '03 Sites and rooms.mp4'));
    assert.equal(job.videos.other, path.join(job.filmDir as string, '03 Sites and rooms - other cases.mp4'));
    assert.equal(job.resultFile, path.join(wt, RFILE));
    const res = read(path.join(wt, RFILE));
    hasnt('the secret never reaches the result file', res, 'pw-s3cret');
    has('…it is redacted', res, '{env:FILM_MONA_PASSWORD}');
    assert.equal(film(wt, ['run'], { ...env, STUB_RC: '0' }).status, 0, 'exit 0 passed through');
    hasnt('it never commits', git(wt, 'log', '--oneline', '-1').stdout, 'film');
    mkdirSync(path.join(HOME, 'Movies'), { recursive: true });
    const m = JSON.parse((film(wt, ['run'], { ...env, STUB_RC: '0' }), readFileSync(out, 'utf8'))) as { filmDir: string };
    assert.equal(m.filmDir, path.join(HOME, 'Movies', `${path.basename(r)}-journeys`), '~/Movies when it exists');
  });

  it('a film dir inside the repo is refused', () => {
    const r = project('frun4', { personas: PERSONAS, film: FILM, conf: 'base = develop\nfilm_dir = videos\n' });
    const x = film(r, ['run', '3'], { ...withFfmpeg, GSD_FILM_RUNNER: STUB, STUB_OUT: path.join(tmp('o'), 'j.json') });
    assert.equal(x.status, 1, x.out);
    has('says why', x.out, 'inside the repo');
  });
});

// ── part 4: versions and journeys (docs/plan-film.md §6) ───────────────────

const VPERSONAS = `${PERSONAS}
## Film
versions: ar, dark
- ar: locale=ar-EG; do: click: العربية
- dark: scheme=dark
`;
const AR_FILM = `# Film: 3 المواقع والغرف

title: المواقع والغرف

## Main
story: منى تجهز غرف العيادة.

### Scene: إضافة أول غرفة
as: Mona
start: /rooms
- say: تفتح منى قائمة الغرف.
- click: إضافة غرفة
- fill: الاسم = غرفة 101
- click: حفظ
- see: غرفة 101

## Other cases

### Scene: نفس الغرفة مرتين
as: Mona
fresh: yes
start: /rooms
- click: إضافة غرفة
- say: يُرفض الاسم نفسه.
`;
const AR_FFILE = `${PD}/03-FILM.ar.md`;

/** a runner that records every job it gets (one JSON line each) and writes a clean or left-out result */
const VSTUB = ((): string => {
  const d = tmp('vstub-runner');
  const f = path.join(d, 'runner.mjs');
  writeFileSync(f, `import { appendFileSync } from 'node:fs';
const film = await import(${JSON.stringify(pathToFileURL(path.join(PKG, 'src/film.ts')).href)});
export async function runFilm(job) {
  const { env, ...rest } = job;
  appendFileSync(env.STUB_OUT, JSON.stringify(rest) + '\\n');
  const rc = Number(env['STUB_RC_' + (job.version || 'base')] ?? '0');
  if (rc === 3) { film.filmResultError(job.resultFile, { code: job.code, filmHash: job.filmHash, reason: 'seed: the seed exited 1', secrets: [] }); return 3; }
  const scenes = film.filmScenes(job.film).map((s, i) => ({ id: s.id, part: s.part, filmed: !(rc === 1 && i === 0), seconds: 9, code: rc === 1 && i === 0 ? 'F1' : '', why: rc === 1 && i === 0 ? 'line 9: x' : '' }));
  film.filmResultWrite(job, { status: rc === 1 ? 'incomplete' : 'clean', code: job.code, film: job.filmHash, taken: 'now', reason: '', scenes, videos: [{ part: 'main', path: job.videos.main, seconds: 13 }] });
  return rc;
}
export async function runJourneys(job) {
  const { env, ...rest } = job;
  appendFileSync(env.STUB_OUT, JSON.stringify(rest) + '\\n');
  return Number(env.STUB_RC_JOURNEY ?? '0');
}
`);
  return f;
})();
type Job = { version: string; resultFile: string; filmFile: string; title: string; videos: { main: string; other: string }; look: { locale: string; scheme: string; steps: Array<{ verb: string; arg: string; line: number }>; line: number }; film: { main: { scenes: Array<{ id: string; title: string }> } }; scene: string; part: string; filmHash: string };
const jobs = (f: string): Job[] => (existsSync(f) ? read(f).split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Job) : []);

describe('gsdt-film versions', () => {
  it('init --version: a copy of the base with what to translate; never over a file; only a declared name', () => {
    const r = project('vinit', { personas: VPERSONAS });
    const nobase = film(r, ['init', '3', '--version', 'ar']);
    assert.equal(nobase.status, 1, nobase.out);
    has('the base first', nobase.stderr, 'gsdt-film init 3');
    write(path.join(r, FFILE), FILM);
    const i = film(r, ['init', '3', '--version', 'ar']);
    assert.equal(i.status, 0, i.out);
    has('the path', i.stdout, `${AR_FFILE} written`);
    const t = read(path.join(r, AR_FFILE));
    has('what to translate', t, 'Translate: title:, story:, the scene titles, every say: caption, and every');
    has('what to leave', t, 'Leave: the people (as:, [Name]), fresh:, at:, start: paths, {env:…}, the seed.');
    has('the base text', t, '### Scene: Add the first room');
    assert.ok(t.startsWith('# Film: 3 Sites and rooms\n\n<!--\nThe ar version of 03-FILM.md'), t.slice(0, 120));
    assert.equal(film(r, ['init', '3', '--version', 'ar']).status, 1, 'never over a version file');
    const nd = film(r, ['init', '3', '--version', 'fr']);
    assert.equal(nd.status, 1, nd.out);
    has('names the declared ones', nd.stderr, 'fr is not a version of .planning/PERSONAS.md ## Film (versions: ar, dark)');
    assert.equal(film(r, ['init', '3', '--version', 'base']).status, 64, 'base is the film file itself');
    assert.equal(film(r, ['check', '3', '--version', 'ar']).status, 64, '--version goes with init, run and journey');
  });

  it('check: the base and every version file; a version file out of step with the base, or not declared', () => {
    const r = project('vcheck', { personas: VPERSONAS, film: FILM, extra: { [AR_FFILE]: AR_FILM } });
    const c = film(r, ['check', '3']);
    assert.equal(c.status, 0, c.out);
    has('the base', c.stdout, `✔ ${FFILE}: ready to film`);
    has('the ar file', c.stdout, `✔ ${AR_FFILE}: ready to film (the ar version)`);
    has('dark has no file', c.stdout, `✔ dark: filmed from ${FFILE} (no ${PD}/03-FILM.dark.md)`);
    write(path.join(r, AR_FFILE), AR_FILM.replace('fresh: yes\n', ''));
    const f = film(r, ['check', '3']);
    assert.equal(f.status, 1, f.out);
    has('fresh differs', f.out, `✖ ${AR_FFILE}:19: scene 1 of ## Other cases (the-same-room-twice): fresh: no — the base film has fresh: yes`);
    write(path.join(r, AR_FFILE), AR_FILM);
    write(path.join(r, `${PD}/03-FILM.fr.md`), AR_FILM);
    const u = film(r, ['check', '3']);
    assert.equal(u.status, 1, u.out);
    has('undeclared', u.out, 'is for the version "fr", which .planning/PERSONAS.md ## Film versions: does not list (ar, dark)');
  });

  it('run: the base, then each version in the order of versions:; --version films one; each its own files', () => {
    const r = project('vrun', { personas: VPERSONAS, film: FILM, extra: { [AR_FFILE]: AR_FILM } });
    const out = path.join(tmp('o'), 'jobs.jsonl');
    const env = { ...withFfmpeg, GSD_FILM_RUNNER: VSTUB, STUB_OUT: out, FILM_MONA_PASSWORD: 'pw' };
    const x = film(r, ['run', '3'], env);
    assert.equal(x.status, 0, x.out);
    const js = jobs(out);
    assert.deepEqual(js.map((j) => j.version), ['', 'ar', 'dark']);
    const [b, ar, dark] = js as [Job, Job, Job];
    assert.equal(b.resultFile, path.join(r, RFILE));
    assert.equal(ar.resultFile, path.join(r, `${PD}/03-FILM-RESULT.ar.md`));
    assert.equal(dark.resultFile, path.join(r, `${PD}/03-FILM-RESULT.dark.md`));
    assert.equal(ar.filmFile, path.join(r, AR_FFILE));
    assert.equal(dark.filmFile, path.join(r, FFILE), 'no dark file: filmed from the base');
    assert.equal(ar.title, 'المواقع والغرف');
    assert.equal(dark.title, 'Sites and rooms');
    assert.equal(path.basename(ar.videos.main), '03 المواقع والغرف (AR).mp4');
    assert.equal(path.basename(ar.videos.other), '03 المواقع والغرف - other cases (AR).mp4');
    assert.equal(path.basename(dark.videos.main), '03 Sites and rooms (DARK).mp4');
    assert.equal(path.basename(b.videos.main), '03 Sites and rooms.mp4');
    assert.deepEqual([ar.look.locale, ar.look.scheme, ar.look.steps.map((s) => `${s.verb}: ${s.arg}`).join('|'), ar.look.line], ['ar-EG', '', 'click: العربية', 17]);
    assert.deepEqual([dark.look.locale, dark.look.scheme], ['', 'dark']);
    assert.deepEqual([b.look.locale, b.look.scheme, b.look.steps.length], ['', '', 0]);
    assert.deepEqual(ar.film.main.scenes.map((s) => `${s.id}=${s.title}`), ['add-the-first-room=إضافة أول غرفة'], 'the base ids, the version titles');
    has('each version is named', x.stdout, '▶ ar: 03-FILM.ar.md');
    has('…and its summary', x.stdout, /^ {2}ar: clean \(runner-checked\)$/m);
    has('…dark too', x.stdout, /^ {2}dark: clean \(runner-checked\)$/m);
    rmSync(out);
    assert.equal(film(r, ['run', '3', '--version', 'dark', '--scene', 'add-the-first-room'], env).status, 0);
    assert.deepEqual(jobs(out).map((j) => `${j.version}:${j.scene}`), ['dark:add-the-first-room'], '--version with --scene');
    rmSync(out);
    assert.equal(film(r, ['run', '3', '--version', 'base'], env).status, 0);
    assert.deepEqual(jobs(out).map((j) => j.version), [''], '--version base: the default video only');
    assert.equal(film(r, ['run', '3', '--version', 'fr'], env).status, 64, 'not declared');
    // exit: 1 when a version left a scene out, 3 when one could not film — and the next still runs
    rmSync(out);
    const one = film(r, ['run', '3'], { ...env, STUB_RC_ar: '1' });
    assert.equal(one.status, 1, one.out);
    assert.deepEqual(jobs(out).map((j) => j.version), ['', 'ar', 'dark'], 'a left-out scene does not stop the next version');
    has('the summary names it', one.stdout, /^ {2}ar: incomplete — 1 scene left out \(add-the-first-room\)$/m);
    rmSync(out);
    const three = film(r, ['run', '3'], { ...env, STUB_RC_ar: '3', STUB_RC_dark: '1' });
    assert.equal(three.status, 3, three.out);
    assert.deepEqual(jobs(out).map((j) => j.version), ['', 'ar', 'dark'], 'a version that cannot film does not stop the next');
    has('the summary names each', three.stdout, /^ {2}ar: could not finish — seed: the seed exited 1$/m);
    has('…and dark', three.stdout, /^ {2}dark: incomplete/m);
    // a version file with a lint problem: nothing is filmed
    rmSync(out);
    write(path.join(r, AR_FFILE), AR_FILM.replace('as: Mona\nstart: /rooms\n- say: تفتح', 'as: Karim\nstart: /rooms\n- say: تفتح'));
    const l = film(r, ['run', '3'], env);
    assert.equal(l.status, 1, l.out);
    has('the problem', l.out, 'as: Karim — the base film has as: Mona');
    assert.deepEqual(jobs(out), [], 'nothing was filmed');
  });

  it('status: the base and each declared version, in the same words; the flow and the finish never look at them', () => {
    const r = project('vstatus', { personas: VPERSONAS, film: FILM, extra: { [AR_FFILE]: AR_FILM } });
    const out = path.join(tmp('o'), 'jobs.jsonl');
    const env = { ...withFfmpeg, GSD_FILM_RUNNER: VSTUB, STUB_OUT: out, FILM_MONA_PASSWORD: 'pw' };
    const s0 = film(r, ['status', '3']);
    has('versions listed', s0.stdout, /^ {2}Versions:$/m);
    has('ar not filmed', s0.stdout, /^ {4}ar \(03-FILM\.ar\.md\): not filmed yet$/m);
    has('dark from the base file', s0.stdout, /^ {4}dark \(from 03-FILM\.md\): not filmed yet$/m);
    assert.equal(film(r, ['run', '3', '--version', 'ar'], { ...env, STUB_RC_ar: '1' }).status, 1);
    const s1 = film(r, ['status', '3']);
    has('ar incomplete', s1.stdout, /^ {4}ar \(03-FILM\.ar\.md\): incomplete — 1 scene left out \(add-the-first-room\)$/m);
    has('its video', s1.stdout, '03 المواقع والغرف (AR).mp4');
    const j = JSON.parse(film(r, ['status', '3', '--json']).stdout) as { state: string; versions: Array<{ name: string; file: string | null; state: string; what: string; videos: { main: string } }> };
    assert.equal(j.state, 'missing', 'the base is not filmed: a version never stands in for it');
    assert.deepEqual(j.versions.map((v) => `${v.name}:${v.state}:${v.file ?? '-'}`), [`ar:incomplete:${AR_FFILE}`, 'dark:missing:-']);
    assert.match(j.versions[0]?.what ?? '', /^incomplete — 1 scene left out/);
  });
});

const JFILE = '.planning/FILM-JOURNEYS.md';
const PD4 = '.planning/phases/04.1-bookings';
const FILM4 = `# Film: 4.1 Bookings

url: http://localhost:3007
seed: none the demo data ships with the app

## Main

### Scene: Take a booking
as: Mona
start: /bookings
- say: Mona takes the first booking.
- click: New booking
`;
const JOURNEYS = `# Journeys

## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic and takes the first booking.
- 3: add-the-first-room
- 4.1: take-a-booking
`;

describe('gsdt-film journey', () => {
  const RES3 = (scenes: string): string => `# Film result\n\nstatus: clean\ncode: x\nfilm: y\ntaken: 2026-12-22 10:00\n\n## Main\n${scenes}`;
  it('no file, none defined, an unknown name: exit 3 reason=no-journeys; usage 64', () => {
    const r = project('jnone', { personas: VPERSONAS, film: FILM });
    const n = film(r, ['journey']);
    assert.equal(n.status, 3, n.out);
    has('reason', n.stderr, `reason=no-journeys: no ${JFILE}`);
    write(path.join(r, JFILE), '# Journeys\n');
    const e = film(r, ['journey', '--list']);
    assert.equal(e.status, 3, e.out);
    has('none defined', e.stderr, 'reason=no-journeys');
    write(path.join(r, JFILE), JOURNEYS);
    const u = film(r, ['journey', 'Closing time']);
    assert.equal(u.status, 3, u.out);
    has('the names there are', u.stderr, 'reason=no-journeys: no journey "Closing time" in .planning/FILM-JOURNEYS.md (journeys: Opening a new clinic)');
    assert.equal(film(r, ['journey', '--version', 'fr']).status, 64, 'not a declared version');
    assert.equal(film(r, ['journey', '--json']).status, 64);
    assert.equal(film(r, ['journey', 'a', 'b']).status, 64, 'one name at most');
  });

  it('--list: each journey, its scenes and whether each is filmed; status without a phase shows the same', () => {
    const r = project('jlist', { personas: VPERSONAS, film: FILM, extra: { [`${PD4}/04.1-FILM.md`]: FILM4, [JFILE]: JOURNEYS } });
    const filmDir = path.join(HOME, existsSync(path.join(HOME, 'Movies')) ? 'Movies' : 'Videos', `${path.basename(r)}-journeys`);
    write(path.join(r, RFILE), RES3('- add-the-first-room: filmed 12\n'));
    write(path.join(filmDir, '.raw', '03', 'add-the-first-room.mp4'), 'x');
    const l = film(r, ['journey', '--list']);
    assert.equal(l.status, 0, l.out);
    has('the journey', l.stdout, 'Opening a new clinic — 2 scenes, 1 not filmed');
    has('a filmed scene', l.stdout, /^ {4}3: add-the-first-room — filmed$/m);
    has('a scene not filmed, with the command', l.stdout, /^ {4}4\.1: take-a-booking — not filmed yet \(gsdt-film run 4\.1 --scene take-a-booking\)$/m);
    has('its video', l.stdout, `video: ${path.join(filmDir, 'Opening a new clinic.mp4')} (not made yet)`);
    const s = film(r, ['status']);
    assert.equal(s.status, 0, s.out);
    has('status without a phase: the journeys', s.stdout, 'Opening a new clinic — 2 scenes, 1 not filmed');
    const ar = film(r, ['journey', '--list', '--version', 'ar']);
    has('a version: its own results', ar.stdout, /^ {4}3: add-the-first-room — not filmed yet \(gsdt-film run 3 --scene add-the-first-room --version ar\)$/m);
    has('…its own video', ar.stdout, 'Opening a new clinic (AR).mp4');
  });

  const TJ = `# Journeys

## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic.
title[ar]: افتتاح عيادة جديدة
story[ar]: منى تجهز عيادة الوادي الأخضر.
- 3: add-the-first-room

## Journey: Rooms only
- 3: add-the-first-room
`;
  it('a version: title[ar] and story[ar] make its card and its file name; --list notes a journey with none', () => {
    const r = project('jver', { personas: VPERSONAS, film: FILM, extra: { [JFILE]: TJ } });
    const filmDir = path.join(HOME, existsSync(path.join(HOME, 'Movies')) ? 'Movies' : 'Videos', `${path.basename(r)}-journeys`);
    write(path.join(r, `${PD}/03-FILM-RESULT.ar.md`), RES3('- add-the-first-room: filmed 12\n'));
    write(path.join(filmDir, '.raw', '03.ar', 'add-the-first-room.mp4'), 'x');
    const l = film(r, ['journey', '--list', '--version', 'ar']);
    assert.equal(l.status, 0, l.out);
    has('its own name', l.stdout, `video: ${path.join(filmDir, 'افتتاح عيادة جديدة (AR).mp4')} (not made yet)`);
    has('a note for the one with no title[ar]:', l.stdout, /^ {4}note: no title\[ar\]: — its card and its file use the base name and story$/m);
    hasnt('…only for that one', l.stdout.split('Rooms only')[0] ?? '', 'note:');
    const out = path.join(tmp('o'), 'jobs.jsonl');
    const x = film(r, ['journey', '--version', 'ar'], { ...withFfmpeg, GSD_FILM_RUNNER: VSTUB, STUB_OUT: out });
    assert.equal(x.status, 0, x.out);
    const jj = (jobs(out) as unknown as Array<{ journeys: Array<{ name: string; story: string; out: string; sheet: string }> }>)[0]?.journeys ?? [];
    assert.deepEqual(jj.map((j) => [j.name, j.story, path.basename(j.out), path.basename(j.sheet)]), [
      ['افتتاح عيادة جديدة', 'منى تجهز عيادة الوادي الأخضر.', 'افتتاح عيادة جديدة (AR).mp4', 'افتتاح عيادة جديدة (AR)-sheet.png'],
      ['Rooms only', '', 'Rooms only (AR).mp4', 'Rooms only (AR)-sheet.png'],
    ]);
    write(path.join(r, JFILE), TJ.replace('- 3: add-the-first-room\n\n', 'title[fr]: Ouvrir\n- 3: add-the-first-room\n\n'));
    const bad = film(r, ['journey', '--list']);
    assert.equal(bad.status, 1, bad.out);
    has('a version that is not declared', bad.out, `✖ ${JFILE}:7: title[fr]: — fr is not a version of .planning/PERSONAS.md ## Film (versions: ar, dark)`);
  });

  it('status without a phase: each journey with every version it was made in, and its length when ffprobe is there', () => {
    const r = project('jstat', { personas: VPERSONAS, film: FILM, extra: { [JFILE]: TJ } });
    const filmDir = path.join(HOME, existsSync(path.join(HOME, 'Movies')) ? 'Movies' : 'Videos', `${path.basename(r)}-journeys`);
    write(path.join(filmDir, 'Opening a new clinic.mp4'), 'x');
    write(path.join(filmDir, 'افتتاح عيادة جديدة (AR).mp4'), 'x');
    const probeBin = tmp('probe-bin');
    writeFileSync(path.join(probeBin, 'ffprobe'), '#!/bin/sh\necho 34.240000\n');
    chmodSync(path.join(probeBin, 'ffprobe'), 0o755);
    const s = film(r, ['status'], { PATH: [probeBin, path.join(PKG, 'bin'), HOST_PATH].join(path.delimiter) });
    assert.equal(s.status, 0, s.out);
    has('the film dir', s.stdout, `film dir: ${filmDir}`);
    has('the base video', s.stdout, /^ {4}made: Opening a new clinic\.mp4 \(34\.2 s\)$/m);
    has('the ar video, by its own name', s.stdout, /^ {4}made: افتتاح عيادة جديدة \(AR\)\.mp4 \(34\.2 s\)$/m);
    has('one not made', s.stdout, /Rooms only — [^\n]*\n(?: {4}3: [^\n]*\n)+ {4}not made yet$/m);
    const n = film(r, ['status'], NO_FFMPEG);
    has('no ffprobe: the name only', n.stdout, /^ {4}made: Opening a new clinic\.mp4$/m);
  });

  it('the problems of the file, each with its line', () => {
    const bad = `## Journey: Opening a new clinic\n- 3: add-the-first-room\n- 9: anything\n- 3: no-such-scene\n\n## Journey: Opening a new clinic\n- 3: add-the-first-room\n\n## Journey: Empty\n\n## Journey: A/B?\n- 3: add-the-first-room\n- not a line\n`;
    const r = project('jbad', { personas: VPERSONAS, film: FILM, extra: { [JFILE]: bad } });
    const l = film(r, ['journey', '--list']);
    assert.equal(l.status, 1, l.out);
    has('unknown phase', l.out, `✖ ${JFILE}:3: phase 9 has no folder in .planning/phases/`);
    has('unknown scene', l.out, `✖ ${JFILE}:4: phase 3's film has no scene no-such-scene (scenes: add-the-first-room, the-same-room-twice)`);
    has('a duplicate name', l.out, `✖ ${JFILE}:6: two journeys are called "Opening a new clinic" (lines 1 and 6)`);
    has('an empty journey', l.out, `✖ ${JFILE}:9: the journey "Empty" has no scene (- <phase>: <scene id>)`);
    has('a bad file name', l.out, `✖ ${JFILE}:11: "A/B?" cannot be a file name (no < > : " / \\ | ? *)`);
    has('not a line', l.out, `✖ ${JFILE}:13: not a scene line (- <phase>: <scene id>): not a line`);
  });

  it('a scene not filmed: that journey is not made (exit 1) and names the command; a filmed one is handed to the runner', () => {
    const two = `${JOURNEYS}\n## Journey: Rooms only\n- 3: add-the-first-room\n`;
    const r = project('jrun', { personas: VPERSONAS, film: FILM, extra: { [`${PD4}/04.1-FILM.md`]: FILM4, [JFILE]: two } });
    const filmDir = path.join(HOME, existsSync(path.join(HOME, 'Movies')) ? 'Movies' : 'Videos', `${path.basename(r)}-journeys`);
    write(path.join(r, RFILE), RES3('- add-the-first-room: filmed 12\n'));
    const out = path.join(tmp('o'), 'jobs.jsonl');
    const env = { ...withFfmpeg, GSD_FILM_RUNNER: VSTUB, STUB_OUT: out };
    const gone = film(r, ['journey', 'Rooms only'], env);
    assert.equal(gone.status, 1, gone.out);
    has('its take is gone', gone.stdout, '3: add-the-first-room — its take is gone (gsdt-film run 3 --scene add-the-first-room)');
    write(path.join(filmDir, '.raw', '03', 'add-the-first-room.mp4'), 'x');
    const x = film(r, ['journey'], env);
    assert.equal(x.status, 1, x.out);
    has('not made, with what is missing', x.stdout, '✖ Opening a new clinic: not made — 1 scene not filmed');
    has('the command', x.stdout, '4.1: take-a-booking — not filmed yet (gsdt-film run 4.1 --scene take-a-booking)');
    const js = jobs(out) as unknown as Array<{ journeys: Array<{ name: string; story: string; out: string; sheet: string; takes: string[] }>; filmDir: string }>;
    assert.equal(js.length, 1, 'the runner made the one that could be made');
    const jj = js[0]?.journeys ?? [];
    assert.deepEqual(jj.map((j) => j.name), ['Rooms only']);
    assert.deepEqual(jj[0]?.takes, [path.join(filmDir, '.raw', '03', 'add-the-first-room.mp4')]);
    assert.equal(jj[0]?.out, path.join(filmDir, 'Rooms only.mp4'));
    assert.equal(jj[0]?.sheet, path.join(filmDir, '.raw', 'journeys', 'Rooms only-sheet.png'));
    assert.deepEqual(git(r, 'status', '--porcelain', '--untracked-files=all').stdout.split('\n').filter((l) => l !== ''), [`?? ${RFILE}`], 'nothing written in the repo (the result file is the test\'s)');
    rmSync(out);
    const one = film(r, ['journey', 'Rooms only'], env);
    assert.equal(one.status, 0, one.out);
    assert.equal(film(r, ['journey', 'Rooms only'], { ...env, STUB_RC_JOURNEY: '3' }).status, 3, 'the runner\'s exit passes through');
    const noff = film(r, ['journey', 'Rooms only'], NO_FFMPEG);
    assert.equal(noff.status, 3, noff.out);
    has('no-ffmpeg', noff.stderr, 'reason=no-ffmpeg');
  });
});
