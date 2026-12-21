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
