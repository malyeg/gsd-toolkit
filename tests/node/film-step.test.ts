// The flow's `film` step (docs/plan-film.md §4), black box: gsdt-flow-next names `film` last, after
// every other step (ui-approve, a clean code review, validate, secure) and just before done, only
// while the step is missing; a film that ran with scenes left out, could not run, or went stale does not reopen it.
// None with film = off, no screens, ui_gates = off. The guard has no film rule; the finish only
// warns (with and without flow = strict); doctor T040 lists the film of a merged phase as debt only
// in a project that films (a filled personas file), T097 says once when the personas are missing,
// T098 when ffmpeg is not on PATH. Throwaway repos with a throwaway HOME; no browser.
// Run: node --test tests/node/film-step.test.ts
import assert from 'node:assert/strict';
import { chmodSync, existsSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { flowFinishGate } from '../../src/common.ts';
import { FILM_RESULT_SUFFIX, FILM_SEED_DEFAULT, filmCodeState, filmHash, filmResultText, filmStep } from '../../src/film.ts';
import type { FilmResult } from '../../src/film.ts';
import { uiCodeState } from '../../src/ui.ts';
import { env, git, gsdt, tmp, touch, vals, write } from './g1-helpers.ts';
import type { Run } from './g1-helpers.ts';
import { ACCEPT_LINES, uiFixAccept, uiFixApproval, uiFixCheck, uiFixLook } from './ui-fixture.ts';

const has = (what: string, text: string, pat: string | RegExp): void => assert.ok(typeof pat === 'string' ? text.includes(pat) : pat.test(text), `${what}: no ${String(pat)} in:\n${text}`);
const hasnt = (what: string, text: string, pat: string | RegExp): void => assert.ok(!(typeof pat === 'string' ? text.includes(pat) : pat.test(text)), `${what}: unexpected ${String(pat)} in:\n${text}`);

const PERSONAS = `# Personas

## People
- Mona: front-desk lead at Green Valley Clinic — jobs: books visits; device: office computer; language: en

## World
- clinic: Green Valley Clinic, 14 Garden Road

## Rules
- Captions use names only.
`;

const FILM = `# Film: 5 Shop

url: http://localhost:3005
seed: none the demo data ships with the app

## Main

### Scene: Buy a thing
as: Mona
start: /
- click: Buy
- see: Bought
- say: Mona buys the thing.
`;

/**
 * A repo with phase 5 (screens) built, reviewed, verified, its pages checked, looked at, owner
 * tested, UI-reviewed and approved, code review clean, validated and secured: before this step the
 * next was `done`.
 */
function phase(name: string, conf = 'base = develop\ninstall = none\n', personas = true): { main: string; wt: string; pd: string } {
  const main = tmp(name);
  git(main, 'init', '-q', '-b', 'develop');
  write(path.join(main, '.gsd.conf'), conf);
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 5: Shop\n\n**Goal**: buy things\n');
  write(path.join(main, '.planning/phases/05-shop/.keep'), '');
  if (personas) write(path.join(main, '.planning/PERSONAS.md'), PERSONAS);
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'plan');
  const wt = `${main}-phase-5`;
  git(main, 'worktree', 'add', '-q', '-b', 'phase-5-shop', wt);
  const pd = path.join(wt, '.planning/phases/05-shop');
  for (const f of ['05-CONTEXT.md', '05-UI-SPEC.md', '05-01-PLAN.md', '05-01-SUMMARY.md', '05-REVIEWS.md', '05-VERIFICATION.md']) touch(path.join(pd, f));
  write(path.join(pd, '05-SPEC.md'), '# Requirements\n\n1. A thing can be bought.\n');
  write(path.join(pd, '05-UAT.md'), '---\nstatus: complete\n---\n');
  write(path.join(pd, '05-REVIEW.md'), '---\nstatus: clean\n---\n');
  write(path.join(pd, '05-UI-REVIEW.md'), '---\ncapture: cap1\n---\n');
  write(path.join(pd, '05-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n');
  write(path.join(pd, '05-SECURITY.md'), '---\nthreats_open: 0\n---\n');
  git(wt, 'add', '-A');
  git(wt, 'commit', '-qm', 'built');
  uiFixCheck(pd, '05', 'passed', 'cap1', uiCodeState(wt, env()));
  uiFixLook(pd, '05', 'cap1');
  uiFixAccept(wt, pd, '05', { results: [ACCEPT_LINES[0] as never] });
  uiFixApproval(pd, '05', 'cap1');
  return { main, wt, pd };
}
const next = (wt: string, ...args: string[]): Run => gsdt('flow-next', ['5', '--repo', wt, ...args], { env: { GSD_TRACKER: undefined } });
const step = (wt: string): string => vals(next(wt).stdout, 'step')[0] ?? '';
const all = (wt: string): string[] => vals(next(wt, '--all').stdout, 'step');

/** a PATH with git and nothing else (no ffmpeg anywhere), and one with a fake ffmpeg and ffprobe first */
const NO_FFMPEG = ((): Record<string, string> => {
  const d = tmp('git-only');
  const g = (process.env.PATH ?? '').split(path.delimiter).map((x) => path.join(x, 'git')).find((x) => existsSync(x));
  assert.ok(g, 'git on PATH');
  symlinkSync(g, path.join(d, 'git'));
  return { PATH: d };
})();
const WITH_FFMPEG = ((): Record<string, string> => {
  const d = tmp('fake-bin');
  for (const n of ['ffmpeg', 'ffprobe']) {
    writeFileSync(path.join(d, n), '#!/bin/sh\nexit 0\n');
    chmodSync(path.join(d, n), 0o755);
  }
  return { PATH: [d, process.env.PATH ?? ''].join(path.delimiter) };
})();
const FFILE = (pd: string): string => path.join(pd, '05-FILM.md');
const RFILE = (pd: string): string => path.join(pd, `05${FILM_RESULT_SUFFIX}`);
const SCENE = { id: 'buy-a-thing', part: 'main' as const, filmed: true, seconds: 9, code: '', why: '' };
/** the result as gsdt-film run writes it, for the film and personas as they are and the code now (`code` overrides) */
function result(wt: string, pd: string, o: Partial<FilmResult> = {}, film = FILM): void {
  const r: FilmResult = { status: 'clean', code: filmCodeState(wt, pd, '05', film, env()), film: filmHash(film, PERSONAS), taken: '2026-12-21 10:00', reason: '', scenes: [SCENE], videos: [{ part: 'main', path: '05 Shop.mp4', seconds: 12 }], ...o };
  write(RFILE(pd), filmResultText(r, []));
}

describe('gsdt-flow-next — the film step', () => {
  it('missing: named last, after validate and secure, just before done; the text', () => {
    const { wt, pd } = phase('missing');
    let o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['film'], o);
    assert.deepEqual(vals(o, 'run'), ['gsdt-film run 5']);
    assert.deepEqual(vals(o, 'then'), ['commit .planning/phases/05-shop/05-FILM.md and .planning/phases/05-shop/05-FILM-RESULT.md (and .planning/PERSONAS.md and the seed script when they are new) — never a video']);
    has('why', o, /^note=the phase has no video yet \(no 05-FILM\.md\): /m);
    has('load the gsdt-film skill', o, 'check gsdt-rules skill gsdt-film --version.');
    has('the order of the commands', o, 'gsdt-film init 5, write the scenes in 05-FILM.md, gsdt-film check 5, then gsdt-film run 5');
    hasnt('the personas are filled: not named', o, 'gsdt-personas init');
    has('left-out scenes do not hold the phase', o, 'do not hold the phase: tell the user which and go on');
    has('nobody approves it', o, 'Nobody approves the video');
    assert.equal(vals(o, 'stop').length, 0, 'no stop: the owner approves nothing here');
    // the film file is there, no result yet: still open
    write(FFILE(pd), FILM);
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['film']);
    has('why: never ran', o, /^note=the film never ran \(no 05-FILM-RESULT\.md\): /m);
    // --json
    assert.equal((JSON.parse(next(wt, '--json').stdout.trim()) as { step: string }).step, 'film');
  });

  it('the personas first when the file is missing or a stub', () => {
    const { wt } = phase('nopersonas', undefined, false);
    const o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['film'], o);
    has('the people first', o, 'first the people: gsdt-personas init, then fill .planning/PERSONAS.md from the knowledge base and the requirements (nobody approves it); then');
  });

  it('its place: the last step, after validate and secure, then done (--all); not while an earlier step is open', () => {
    const { wt, pd } = phase('place');
    assert.deepEqual(all(wt), ['film', 'done']);
    // validate and secure are open: both come first, the film after them, then done
    rmSync(path.join(pd, '05-VALIDATION.md'));
    rmSync(path.join(pd, '05-SECURITY.md'));
    assert.equal(step(wt), 'validate');
    assert.deepEqual(all(wt), ['validate', 'secure', 'film', 'done']);
    write(path.join(pd, '05-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n');
    assert.equal(step(wt), 'secure');
    write(path.join(pd, '05-SECURITY.md'), '---\nthreats_open: 0\n---\n');
    // the approval is open: ui-approve first, the film still last
    rmSync(path.join(pd, '05-UI-APPROVAL.md'));
    assert.equal(step(wt), 'ui-approve');
    const b = all(wt);
    assert.deepEqual(b.slice(-2), ['film', 'done'], b.join(' '));
    uiFixApproval(pd, '05', 'cap1');
    // the code review is not clean: the review first
    write(path.join(pd, '05-REVIEW.md'), '---\nstatus: issues_found\n---\n');
    assert.equal(step(wt), 'code-review');
    write(path.join(pd, '05-REVIEW.md'), '---\nstatus: clean\n---\n');
    assert.equal(step(wt), 'film');
  });

  it('incomplete, could not run, stale: closed (debt, never a loop); ok: closed', () => {
    const { wt, pd } = phase('states');
    write(FFILE(pd), FILM);
    result(wt, pd, { status: 'incomplete', scenes: [{ ...SCENE, filmed: false, seconds: 0, code: 'F2', why: 'visible text looks like test data: "foo"' }] });
    assert.equal(step(wt), 'done', 'a scene left out: the flow goes on');
    result(wt, pd, { status: 'error', reason: 'no-ffmpeg: ffmpeg is not on PATH', scenes: [], videos: [] });
    assert.equal(step(wt), 'done', 'the run could not film: the flow goes on');
    result(wt, pd, { film: 'old' });
    assert.equal(step(wt), 'done', 'stale (the film changed): the flow goes on');
    result(wt, pd, { code: 'older-code' });
    assert.equal(step(wt), 'done', 'stale (the code changed): the flow goes on');
    result(wt, pd);
    assert.ok(!all(wt).includes('film'), 'ok');
  });

  it("the film's own files do not make it stale: committed, or the seed script edited; the app's code does", () => {
    for (const seed of ['', 'seed: scripts/demo-seed.sh --reset\n']) {
      const { wt, pd } = phase(seed === '' ? 'own-default' : 'own-named');
      const script = seed === '' ? FILM_SEED_DEFAULT : 'scripts/demo-seed.sh';
      const film = FILM.replace('seed: none the demo data ships with the app\n', seed);
      write(path.join(wt, script), '#!/bin/sh\necho seeded\n');
      write(FFILE(pd), film);
      result(wt, pd, {}, film);
      const state = (): string => filmStep(wt, pd, '05', { env: env() }).state;
      assert.equal(state(), 'ok', `${script}: just filmed`);
      git(wt, 'add', '-A');
      git(wt, 'commit', '-qm', 'the film');
      assert.equal(state(), 'ok', `${script}: the film file, the result, the personas and the seed script committed`);
      write(path.join(wt, script), '#!/bin/sh\necho seeded again\n');
      git(wt, 'commit', '-qam', 'seed fixed');
      assert.equal(state(), 'ok', `${script}: the seed script edited after the film`);
      assert.ok(!all(wt).includes('film'), 'the flow does not name it again');
      write(path.join(wt, 'app.js'), 'changed();\n');
      assert.equal(state(), 'stale', `${script}: the app's code changed`);
    }
  });

  it('none: film = off, no screens, ui_gates = off', () => {
    const { main, wt, pd } = phase('none');
    assert.equal(step(wt), 'film');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nfilm = off\n');
    assert.equal(step(wt), 'done', 'film = off');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nui_gates = off\n');
    assert.ok(!all(wt).includes('film'), 'ui_gates = off');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\n');
    for (const f of ['05-UI-SPEC.md', '05-UI-CHECK.md', '05-UI-LOOK.md', '05-UI-APPROVAL.md', '05-UI-REVIEW.md']) rmSync(path.join(pd, f));
    const plain = next(wt, '--all').stdout;
    hasnt('no screens', plain, 'film');
  });
});

describe('the guard and the finish', () => {
  const guard = (wt: string, cmd: string, args: string): Run => gsdt('worktree-guard', ['--command', cmd, '--args', args, '--repo', wt]);
  it('the guard has no film rule: under flow = strict the next steps and edits go through while the step is open', () => {
    const { wt } = phase('guard', 'base = develop\ninstall = none\nflow = strict\n');
    assert.equal(step(wt), 'film');
    for (const c of ['gsd-validate-phase', 'gsd-code-review', 'gsd-verify-work']) {
      const g = guard(wt, c, '5');
      assert.equal(g.status, 0, `${c}: ${g.out}`);
      hasnt(c, g.out, 'film');
    }
    const e = gsdt('worktree-guard', ['--global'], { cwd: wt, input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: path.join(wt, 'app.js') } }) });
    assert.equal(e.status, 0, e.out);
  });

  it('the finish only warns: one line, with and without flow = strict; nothing when filmed', () => {
    for (const conf of ['base = develop\ninstall = none\n', 'base = develop\ninstall = none\nflow = strict\n']) {
      const strict = conf.includes('strict');
      const { main, wt, pd } = phase(strict ? 'finish-strict' : 'finish', conf);
      let g = flowFinishGate(main, 'phase-5-shop', wt);
      assert.equal(g.ok, true, `${conf}: ${g.stderr}`);
      const lines = g.stderr.split('\n').filter((l) => /video/.test(l));
      assert.deepEqual(lines, ['⚠ no video of phase 5 yet (gsdt-film run 5) — it does not hold the phase'], g.stderr);
      write(FFILE(pd), FILM);
      result(wt, pd, { status: 'incomplete', scenes: [{ ...SCENE, filmed: false, seconds: 0, code: 'F2', why: 'x' }] });
      g = flowFinishGate(main, 'phase-5-shop', wt);
      assert.equal(g.ok, true);
      has('incomplete', g.stderr, "⚠ phase 5's video: incomplete — 1 scene left out (buy-a-thing) (gsdt-film status 5) — it does not hold the phase");
      result(wt, pd, { film: 'old' });
      g = flowFinishGate(main, 'phase-5-shop', wt);
      assert.equal(g.ok, true);
      has('stale', g.stderr, "⚠ phase 5's video: out of date (the film file, the personas or the code changed since it was filmed) (gsdt-film status 5) — it does not hold the phase");
      result(wt, pd);
      g = flowFinishGate(main, 'phase-5-shop', wt);
      assert.equal(g.ok, true);
      hasnt('ok: no line', g.stderr, 'video');
    }
  });
});

describe('doctor: the film of a merged phase (T040), the personas (T097), ffmpeg (T098)', () => {
  type F = { code: string; message: string; fix: string };
  const doctor = (main: string, extra: Record<string, string | undefined> = {}): { findings: F[]; warnings: F[] } => {
    const r = gsdt('doctor', ['--json', '--repo', main], { env: { GSD_TRACKER: undefined, ...extra } });
    return JSON.parse(r.stdout) as { findings: F[]; warnings: F[] };
  };
  const landed = (name: string, personas: boolean): { main: string; wt: string; pd: string; land: () => void } => {
    const x = phase(name, 'base = develop\ninstall = none\nflow = strict\n', personas);
    write(path.join(x.wt, '.planning/ROADMAP.md'), '# Roadmap\n\n- [x] **Phase 5: Shop**\n\n### Phase 5: Shop\n\n**Goal**: buy things\n');
    const land = (): void => {
      git(x.wt, 'add', '-A');
      git(x.wt, 'commit', '-qm', 'landed', '--allow-empty');
      git(x.main, 'merge', '-q', '--ff-only', 'phase-5-shop');
    };
    land();
    return { ...x, land };
  };
  const t040 = (d: { findings: F[] }): F | undefined => d.findings.find((f) => f.code === 'T040' && f.message.startsWith('Phase 5 '));

  it('a project that films (personas filled): missing and incomplete are debt; stale and ok are not', () => {
    const { main, wt, pd, land } = landed('doc-films', true);
    let d = doctor(main);
    has('missing: listed', t040(d)?.message ?? '', / film\b/);
    has('…the fix, in a batch worktree', t040(d)?.fix ?? '', 'the video: in a batch worktree (gsdt-batch), gsdt-film run 5, then commit 05-FILM.md and 05-FILM-RESULT.md');
    assert.equal(d.warnings.some((w) => w.code === 'T097'), false, 'the personas are filled: no T097');
    write(FFILE(pd), FILM);
    result(wt, pd, { status: 'incomplete', scenes: [{ ...SCENE, filmed: false, seconds: 0, code: 'F2', why: 'x' }] });
    land();
    has('incomplete: listed', t040(doctor(main))?.message ?? '', / film\b/);
    result(wt, pd, { film: 'old' });
    land();
    hasnt('stale on the base: not listed (later phases change the code)', t040(doctor(main))?.message ?? '', / film\b/);
    result(wt, pd);
    land();
    d = doctor(main);
    hasnt('ok: not listed', t040(d)?.message ?? '', / film\b/);
    // ffmpeg is not on PATH: one warning; on PATH: none
    const t098 = (extra: Record<string, string>): F[] => doctor(main, extra).warnings.filter((x) => x.code === 'T098');
    const w = t098(NO_FFMPEG);
    assert.equal(w.length, 1, 'no ffmpeg: T098');
    assert.equal(w[0]?.message, "ffmpeg is not on PATH (ffmpeg and ffprobe not found): gsdt-film run cannot put the phases' videos together");
    assert.equal(w[0]?.fix, 'install ffmpeg (it brings ffprobe)');
    assert.deepEqual(t098(WITH_FFMPEG), [], 'ffmpeg on PATH: nothing');
  });

  it('versions never count: a version not filmed or left incomplete opens no step, adds no finish line, is no doctor debt', () => {
    const VP = `${PERSONAS}\n## Film\nversions: ar\n- ar: locale=ar-EG\n`;
    const setUp = (x: { wt: string; pd: string }): FilmResult => {
      write(path.join(x.wt, '.planning/PERSONAS.md'), VP);
      write(FFILE(x.pd), FILM);
      const base: FilmResult = { status: 'clean', code: filmCodeState(x.wt, x.pd, '05', FILM, env()), film: filmHash(FILM, VP), taken: '2026-12-22 10:00', reason: '', scenes: [SCENE], videos: [{ part: 'main', path: '05 Shop.mp4', seconds: 12 }] };
      write(RFILE(x.pd), filmResultText(base, []));
      return base;
    };
    const arLeft = (pd: string, base: FilmResult): void => write(path.join(pd, '05-FILM-RESULT.ar.md'), filmResultText({ ...base, status: 'incomplete', scenes: [{ ...SCENE, filmed: false, seconds: 0, code: 'F1', why: 'x' }] }, []));
    // the flow and the finish, in the phase's worktree
    const p = phase('versions');
    const base = setUp(p);
    assert.equal(filmStep(p.wt, p.pd, '05', { env: env() }).state, 'ok', 'the base is filmed');
    const flowAndFinish = (what: string): void => {
      assert.ok(!all(p.wt).includes('film'), `${what}: no film step`);
      const g = flowFinishGate(p.main, 'phase-5-shop', p.wt);
      assert.equal(g.ok, true);
      hasnt(`${what}: no finish line`, g.stderr, 'video');
    };
    flowAndFinish('the ar version never filmed');
    arLeft(p.pd, base);
    flowAndFinish('the ar version incomplete');
    has('gsdt-film status shows it', gsdt('film', ['status', '5', '--repo', p.wt]).stdout, /ar \(from 05-FILM\.md\): incomplete — 1 scene left out \(buy-a-thing\)/);
    // doctor, for the landed phase
    const L = landed('doc-versions', true);
    const lb = setUp(L);
    L.land();
    hasnt('the ar version never filmed: no doctor debt', t040(doctor(L.main))?.message ?? '', / film\b/);
    arLeft(L.pd, lb);
    L.land();
    hasnt('the ar version incomplete: no doctor debt', t040(doctor(L.main))?.message ?? '', / film\b/);
  });

  it('a project with no filled personas: no film debt per phase, one T097 warning for the repo', () => {
    const { main } = landed('doc-nofilms', false);
    let d = doctor(main);
    hasnt('no per-phase film debt', t040(d)?.message ?? '', / film\b/);
    let w = d.warnings.filter((x) => x.code === 'T097');
    assert.equal(w.length, 1, JSON.stringify(d.warnings));
    assert.equal(w[0]?.message, 'no personas file: the phases\' videos are not set up (.planning/PERSONAS.md is missing)');
    assert.equal(w[0]?.fix, 'gsdt-personas init, then fill it (film = off in .gsd.conf turns videos off)');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nflow = strict\nfilm = off\n');
    d = doctor(main);
    assert.equal(d.warnings.some((x) => x.code === 'T097'), false, 'film = off: nothing');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nflow = strict\n');
    // a stub personas file: the same warning, in its words
    assert.equal(gsdt('personas', ['init'], { cwd: main }).status, 0);
    w = doctor(main).warnings.filter((x) => x.code === 'T097');
    assert.equal(w.length, 1);
    has('a stub', w[0]?.message ?? '', '.planning/PERSONAS.md is not filled yet');
  });

  it('no phase with screens: no T097', () => {
    const { main, wt, pd, land } = landed('doc-noscreens', false);
    for (const f of ['05-UI-SPEC.md', '05-UI-CHECK.md', '05-UI-LOOK.md', '05-UI-APPROVAL.md', '05-UI-REVIEW.md', '05-ACCEPTANCE.md']) rmSync(path.join(pd, f), { force: true });
    git(wt, 'add', '-A');
    land();
    assert.equal(doctor(main).warnings.some((x) => x.code === 'T097'), false);
  });
});
