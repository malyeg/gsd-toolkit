// doctor.test.ts — node:test port of tests/test-doctor.sh: the gsdt-doctor checks added in 0.2.3
// (missing tools T005, stale skills T007, .gsd.conf typos and bad values T017/T018, a missing base
// branch T015, the pre-merge gate T019, duplicate phase headings T025, failed worktree installs T032,
// tracker* keys getting no line, worktree.baseRef T034, hooks that run a missing file T008, the
// reinstall command it names), and gsdt-setup keeping recorded agents (the old suite ran the 0.10.x
// copy installer here; gsdt-setup is its replacement).
// Everything runs in throwaway repos; HOME is a temp dir. Run: node --test tests/node/doctor.test.ts
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { providerEntryBlock, rulesText } from '../../src/provider.ts';
import { domainHash } from '../../src/domain.ts';
import { PKG, WIN, count, exec, farm, fwd, git, gitOk, gitTry, gsdt, hostPath, joinPath, read, slashes, stubExe, tmp, winSkip, write } from './g2-helpers.ts';
import type { Env } from './g2-helpers.ts';

const WORK = tmp('gsd-doc-');
const HOME = path.join(WORK, 'home');
mkdirSync(HOME, { recursive: true });
const SKILLS = path.join(WORK, 'skills');

// A stand-in gsd-core gsd_run so T005 only fires where a test removes it.
const STUB = path.join(WORK, 'stub');
const IDENT = '{"packageName":"@opengsd/gsd-core","version":"1.18.0"}';
stubExe(STUB, 'gsd_run', `echo '${IDENT}'`, `echo ${IDENT}`);
const BASEDIRS = [path.join(PKG, 'bin'), ...hostPath(), STUB];

// Per-run environment: a mutable layer the sections add to (GSD_CLAUDE_SETTINGS, …).
let DPATH: string | null = null; // a PATH that replaces the base one (the old DPATH)
const layer: Env = {};
const baseEnv = (): Env => ({
  HOME,
  USERPROFILE: HOME,
  XDG_CONFIG_HOME: path.join(HOME, '.config'),
  GSD_NO_CORE: '1',
  GSD_NO_UPDATE_CHECK: '1',
  GSD_CLAUDE_SKILL_DIR: SKILLS,
  PATH: DPATH ?? joinPath(BASEDIRS),
  ...layer,
});

let OUT = '';
const doc = (repoDir: string, env: Env = {}): void => {
  OUT = gsdt('doctor', ['--verbose', '--repo', repoDir], { env: { ...baseEnv(), ...env } }).out;
};
const json = (repoDir: string, env: Env = {}): void => {
  OUT = gsdt('doctor', ['--json', '--repo', repoDir], { env: { ...baseEnv(), ...env } }).out;
};
const doctorWith = (args: string[], repoDir: string, input = ''): void => {
  OUT = gsdt('doctor', [...args, '--repo', repoDir], { env: baseEnv(), input }).out;
};

const tail = (t: string, n = 8): string => t.split('\n').slice(-n).join('\n');
const has = (pat: string | RegExp, text: string = OUT): void => {
  const ok = typeof pat === 'string' ? text.includes(pat) : pat.test(text);
  assert.ok(ok, `no ${String(pat)} in:\n${tail(text)}`);
};
const hasnt = (pat: string | RegExp, text: string = OUT): void => {
  const ok = typeof pat === 'string' ? text.includes(pat) : pat.test(text);
  assert.ok(!ok, `unexpected ${String(pat)} in:\n${tail(text)}`);
};
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** has() for text holding paths: backslashes read as / on Windows. */
const hasP = (pat: string): void => has(fwd(pat), slashes(OUT));

const mkrepo = (dir: string): void => {
  gitOk(WORK, ['init', '-q', '-b', 'develop', dir]);
  write(path.join(dir, '.planning', 'ROADMAP.md'), '# Roadmap\n\n### Phase 1: One\n\n### Phase 2: Two\n');
  write(path.join(dir, '.gsd.conf'), 'base = develop\n');
  gitOk(dir, ['add', '-A']);
  gitOk(dir, ['commit', '-qm', 'init']);
  gitOk(WORK, ['init', '-q', '--bare', `${dir}.origin.git`]);
  gitOk(dir, ['remote', 'add', 'origin', `${dir}.origin.git`]);
  gitOk(dir, ['push', '-q', '-u', 'origin', 'develop']);
};
const R = path.join(WORK, 'repo');
mkrepo(R);
const conf = (r: string, text: string): void => {
  writeFileSync(path.join(r, '.gsd.conf'), text);
};
const appendTo = (f: string, t: string): void => writeFileSync(f, read(f) + t);

describe('missing tools', () => {
  const NOSDK = path.join(WORK, 'nosdk'); // extra stubs first, then the host PATH without gsd_run / gsd-sdk
  it("gsd-core's gsd_run on PATH → no T005", () => {
    json(R);
    hasnt('"T005"');
  });
  it('no T006 (doctor no longer checks perl)', () => hasnt('"T006"'));
  it('no T003 (doctor no longer checks python)', () => hasnt('"T003"'));
  it('no GSD → T005', () => {
    mkdirSync(NOSDK, { recursive: true });
    DPATH = joinPath([NOSDK, farm(BASEDIRS, ['gsd_run', 'gsd-sdk'], path.join(WORK, 'nosdk-farm'))]);
    json(R);
    has('"T005"');
  });
  it('T005 names the gsd-core install', () => has('npx @opengsd/gsd-core@latest --claude --global'));
  it('the old GSD (gsd-sdk) is no GSD → T005', () => {
    stubExe(NOSDK, 'gsd-sdk', 'echo 1.42.3', 'echo 1.42.3');
    json(R);
    has('"T005"');
  });
  it('…and is never named', () => hasnt('get-shit-done'));
  it("a gsd_run that is not gsd-core's does not count", () => {
    stubExe(NOSDK, 'gsd_run', 'echo nope', 'echo nope');
    json(R);
    has('"T005"');
  });
  it('an npx install (~/.claude/gsd-core, nothing on PATH) counts', () => {
    rmSync(path.join(NOSDK, 'gsd_run'));
    rmSync(path.join(NOSDK, 'gsd_run.cmd'), { force: true });
    const d = path.join(HOME, '.claude', 'gsd-core', 'bin');
    mkdirSync(d, { recursive: true });
    cpSync(path.join(STUB, 'gsd_run'), path.join(d, 'gsd_run'));
    if (!WIN) chmodSync(path.join(d, 'gsd_run'), 0o755);
    doc(R);
    has(new RegExp(`gsd-core .*${esc(fwd(HOME))}/.claude/gsd-core/bin/gsd_run`), slashes(OUT));
    rmSync(path.join(HOME, '.claude', 'gsd-core'), { recursive: true, force: true });
    rmSync(path.join(NOSDK, 'gsd-sdk'), { force: true });
    rmSync(path.join(NOSDK, 'gsd-sdk.cmd'), { force: true });
  });
  // T009: gsd-core's skill profile (its installer writes <agent dir>/.gsd-profile)
  it('profile core → T009', () => {
    mkdirSync(path.join(HOME, '.claude'), { recursive: true });
    mkdirSync(path.join(HOME, '.codex'), { recursive: true });
    writeFileSync(path.join(HOME, '.claude', '.gsd-profile'), 'core\n');
    json(R);
    has('"T009"');
  });
  it('…with the reinstall that sets full', () => has('npx @opengsd/gsd-core@latest --claude --global --profile=full'));
  it('…a Codex profile counts only when codex is a provider', () => {
    writeFileSync(path.join(HOME, '.codex', '.gsd-profile'), 'core,audit\n');
    json(R);
    hasnt('gsd-core for codex');
  });
  it('profile full → no T009', () => {
    writeFileSync(path.join(HOME, '.claude', '.gsd-profile'), 'full\n');
    json(R);
    hasnt('"T009"');
  });
  it('a profile that includes full → no T009', () => {
    writeFileSync(path.join(HOME, '.claude', '.gsd-profile'), 'core,full\n');
    json(R);
    hasnt('"T009"');
  });
  it('no profile file (the default is full) → no T009', () => {
    rmSync(path.join(HOME, '.claude', '.gsd-profile'), { force: true });
    rmSync(path.join(HOME, '.codex', '.gsd-profile'), { force: true });
    json(R);
    hasnt('"T009"');
  });
});

describe('T009 by skills + the context section (lib/context.sh)', () => {
  const mkskill = (name: string, desc: string): void => {
    write(path.join(SKILLS, `gsd-${name}`, 'SKILL.md'), `---\nname: gsd-${name}\ndescription: "${desc}"\n---\nbody\n`);
  };
  it('gsd-core skills found: the flow\'s skills decide, not the profile name', () => {
    mkdirSync(SKILLS, { recursive: true });
    for (const s of ['new-project', 'ingest-docs', 'discuss-phase', 'plan-phase', 'review', 'execute-phase', 'code-review', 'verify-work', 'validate-phase', 'secure-phase', 'ui-phase', 'ui-review', 'sketch']) mkskill(s, `the ${s} step`);
    mkskill('new-milestone', 'start a milestone');
    mkskill('thread', 'a thread');
    mkskill('stats', 'numbers');
    writeFileSync(path.join(HOME, '.claude', '.gsd-profile'), 'core\n');
    json(R);
    hasnt('"T009"');
  });
  it('context: the skill count (16 gsd-* skills)', () => has('"name":"claude","skills":16,'));
  it('a flow skill missing → T009 names it', () => {
    rmSync(path.join(SKILLS, 'gsd-validate-phase'), { recursive: true, force: true });
    json(R);
    has('missing skills the phase flow runs: gsd-validate-phase');
  });
  it("…fix without gsd-core's group list: the installer", () => has('profile=full'));
  it('ui_gates = off: sketch is not needed', () => {
    rmSync(path.join(SKILLS, 'gsd-sketch'), { recursive: true, force: true });
    mkskill('validate-phase', 'back');
    conf(R, 'base = develop\nui_gates = off\n');
    json(R);
    hasnt('"T009"');
  });
  it('…with the UI gates on it is', () => {
    gitOk(R, ['checkout', '-q', '--', '.gsd.conf']);
    json(R);
    has('missing skills the phase flow runs: gsd-sketch');
  });
  it('context: gsd-* agents counted, others not', () => {
    mkskill('sketch', 'sketch');
    write(path.join(HOME, '.claude', 'agents', 'gsd-planner.md'), '---\nname: gsd-planner\ndescription: plans\ntools: Read\n---\nlong body\n');
    write(path.join(HOME, '.claude', 'agents', 'other.md'), '---\nname: other\ndescription: not ours\n---\n');
    json(R);
    has('"agents":1,');
  });
  it('hideable: a group with no flow skill', () => {
    write(
      path.join(HOME, '.claude', 'gsd-core', 'bin', 'lib', 'clusters.cjs'),
      `exports.CLUSTERS = Object.freeze({
  core_loop: ['plan-phase', 'execute-phase', 'help'],
  audit_review: ['validate-phase', 'audit-uat'],
  milestone: ['new-milestone', 'health'],
  workspace_state: ['thread'],
  docs: ['ingest-docs', 'docs-update'],
  empty_one: ['not-installed'],
  stats_group: ['stats'],
});
`,
    );
    json(R);
    has('"group":"milestone","skills":1,');
  });
  it('…another one', () => has('"group":"workspace_state","skills":1,'));
  it('…never a group holding a flow skill', () => hasnt('"group":"docs"'));
  it('…never a group with nothing installed', () => hasnt('"group":"empty_one"'));
  it('…a group already disabled is left out', () => {
    writeFileSync(path.join(HOME, '.claude', '.gsd-surface.json'), '{"baseProfile":"full","disabledClusters":["stats_group","audit_review"],"explicitAdds":[],"explicitRemoves":[]}\n');
    rmSync(path.join(SKILLS, 'gsd-validate-phase'), { recursive: true, force: true });
    json(R);
    hasnt('"group":"stats_group"');
  });
  it('T009 in a disabled group → /gsd-surface enable it', () => has('/gsd-surface enable audit_review'));
  it('text: no hint to hide skill groups (JSON only)', () => {
    doc(R);
    hasnt('/gsd-surface disable');
    mkskill('validate-phase', 'back');
    rmSync(path.join(HOME, '.claude', 'gsd-core'), { recursive: true, force: true });
    rmSync(path.join(HOME, '.claude', '.gsd-surface.json'), { force: true });
  });
  it('text: the cost line', () => {
    doc(R);
    has('claude: 16 gsd-core skills + 1 agents, ~');
  });
  it("text: Claude's own checks are named", () => has('run /doctor and /skill-doctor'));
  it('big_files: ROADMAP.md over 32 KiB', () => {
    let filler = '';
    for (let i = 0; i < 900; i++) filler += `filler line ${i} that is long enough to fill the roadmap up\n`;
    appendTo(path.join(R, '.planning', 'ROADMAP.md'), filler);
    json(R);
    has('"big_files":[{"path":".planning/ROADMAP.md"');
  });
  it('…fixed by /gsd-complete-milestone', () => has('gsd-complete-milestone'));
  it('…a note, never a finding', () => hasnt(/"message":"[^"]*KiB/));
  it('over planning_max_kib: a T028 warning, not a finding', () => {
    conf(R, 'base = develop\nplanning_max_kib = 32\n');
    json(R);
    has(/"warnings":\[[^\]]*"code":"T028","message":"planning files over 32 KiB: \.planning\/ROADMAP\.md/);
    has('"big_files":[{"path":".planning/ROADMAP.md"');
  });
  it('…planning_size = strict: a T028 finding', () => {
    conf(R, 'base = develop\nplanning_max_kib = 32\nplanning_size = strict\n');
    json(R);
    has(/"code":"T028","message":"[^"]*planning_size = strict: gsdt-start refuses a new phase/);
  });
  it('…planning_size = off: no T028', () => {
    conf(R, 'base = develop\nplanning_max_kib = 32\nplanning_size = off\n');
    json(R);
    hasnt('"T028"');
  });
  it('bad planning_size / planning_max_kib → T018', () => {
    conf(R, 'base = develop\nplanning_size = loud\nplanning_max_kib = big\n');
    json(R);
    has("planning_size = 'loud' is not a value");
    has("planning_max_kib = 'big' is not a size in KiB");
    conf(R, 'base = develop\n');
  });
  it('phase_files: a list of names; a path or other marks → T018', () => {
    conf(R, 'base = develop\nphase_files = NOTES, RUNBOOK.md\n');
    json(R);
    hasnt('phase_files');
    hasnt('unknown .gsd.conf key');
    conf(R, 'base = develop\nphase_files = NOTES, docs/*\n');
    json(R);
    has("phase_files has 'docs/*', which is not a kind of file");
    conf(R, 'base = develop\n');
  });
  it('batch_finish: auto and manual are values, anything else → T018', () => {
    conf(R, 'base = develop\nbatch_finish = always\n');
    json(R);
    has("batch_finish = 'always' is not a value (use auto or manual)");
    conf(R, 'base = develop\nbatch_finish = auto\n');
    json(R);
    hasnt('batch_finish');
    conf(R, 'base = develop\n');
  });
  it('no gsd-core skills: no context entry', () => {
    gitOk(R, ['checkout', '-q', '--', '.planning/ROADMAP.md']);
    rmSync(SKILLS, { recursive: true, force: true });
    rmSync(path.join(HOME, '.claude', 'agents'), { recursive: true, force: true });
    rmSync(path.join(HOME, '.claude', '.gsd-profile'), { force: true });
    json(R);
    has('"context":{"agents":[]');
  });
  it('no perl → no T006 finding (intended change: nothing needs perl)', { skip: winSkip('hiding perl needs a PATH without it; Git for Windows ships perl in usr\\bin, next to sh') }, () => {
    DPATH = farm(BASEDIRS, ['perl'], path.join(WORK, 'noperl-farm'));
    json(R);
    hasnt('"T006"');
  });
  it('no perl → the roadmap check still runs (it is TypeScript now): its T022 finding shows', { skip: winSkip('needs the PATH without perl (see above)') }, () => {
    doc(R);
    has('Phase 1 has no checklist row');
  });
  it('…and is not skipped', { skip: winSkip('needs the PATH without perl (see above)') }, () => {
    hasnt('roadmap row check skipped');
    DPATH = null;
  });
});

describe('skills (T007)', () => {
  it('no skills → a note with the reinstall command', () => {
    DPATH = null;
    doc(R);
    has('claude skills not installed');
  });
  it('skills same as the toolkit → no T007', () => {
    cpSync(path.join(PKG, 'skills'), SKILLS, { recursive: true });
    appendTo(path.join(SKILLS, 'gsdt-flow', 'SKILL.md'), '<!-- gsd-toolkit-skill 0.0.0 -->\n');
    json(R);
    hasnt('"T007"');
  });
  it('an edited skill → T007', () => {
    appendTo(path.join(SKILLS, 'gsdt-flow', 'SKILL.md'), 'old step\n');
    json(R);
    has('"T007"');
  });
  it('T007 names the stale skill', () => has(/differ from this toolkit.*gsdt-flow/));
  it('a checkout reinstalls with its install.sh', () => has('install.sh --reuse-install-config --agent claude'));
  it('a release reinstalls with its install.sh and version', () => {
    // A release runtime has no .git: it re-runs its own install.sh for its version.
    const RT = path.join(WORK, 'runtime');
    mkdirSync(RT, { recursive: true });
    for (const n of ['bin', 'lib', 'src', 'shims', 'skills', 'install.sh', 'VERSION']) cpSync(path.join(PKG, n), path.join(RT, n), { recursive: true });
    const r = exec(process.execPath, [path.join(RT, 'src', 'launch.mjs'), 'doctor', '--json', '--repo', R], { env: { ...baseEnv(), PATH: joinPath([path.join(RT, 'bin'), ...hostPath(), STUB]) } });
    OUT = r.out;
    has(`install.sh --version ${read(path.join(PKG, 'VERSION')).trim()} --reuse-install-config`);
    rmSync(SKILLS, { recursive: true, force: true });
  });
});

describe('.gsd.conf (T017, T018)', () => {
  const bak = path.join(WORK, 'conf.bak');
  it('a clean .gsd.conf → no T017', () => {
    json(R);
    hasnt('"T017"');
  });
  it('a clean .gsd.conf → no T018', () => hasnt('"T018"'));
  it('an unknown key → T017', () => {
    writeFileSync(bak, read(path.join(R, '.gsd.conf')));
    appendTo(path.join(R, '.gsd.conf'), 'colour = red\nthis is not a setting\ntracker = none\nclaude_model = opus\nfilm = off\nfilm_dir = ~/films\n');
    json(R);
    has('unknown .gsd.conf key(s): colour');
  });
  it('a non key=value line → T017', () => has('1 line(s) that are not'));
  it('tracker, <provider>_model, film and film_dir are known keys', () => hasnt(/key\(s\):[^"]*(tracker|claude_model|film)/));
  it('bad flow, flow_since and start_mode → 3× T018', () => {
    writeFileSync(path.join(R, '.gsd.conf'), read(bak));
    appendTo(path.join(R, '.gsd.conf'), 'flow = on\nflow_since = soon\nstart_mode = go\n');
    json(R);
    assert.equal(count(OUT, '"T018"'), 3);
    writeFileSync(path.join(R, '.gsd.conf'), read(bak));
  });
});

describe('base branch and origin (T015)', () => {
  const bak = path.join(WORK, 'conf.bak');
  it('a base branch that is nowhere → T015', () => {
    conf(R, 'base = nope\n');
    json(R);
    has("base branch 'nope' does not exist");
  });
  it('a base only on origin → T015 with the track command', () => {
    gitOk(R, ['branch', '-q', 'release']);
    gitOk(R, ['push', '-q', 'origin', 'release']);
    gitOk(R, ['branch', '-q', '-D', 'release']);
    conf(R, 'base = release\n');
    json(R);
    has('git branch --track release origin/release');
  });
  it('base present → no T015', () => {
    writeFileSync(path.join(R, '.gsd.conf'), read(bak));
    json(R);
    hasnt('"T015"');
  });
  const L = path.join(WORK, 'local');
  it('no origin → a note', () => {
    mkrepo(L);
    gitOk(L, ['remote', 'remove', 'origin']);
    doc(L);
    has("no 'origin' remote");
  });
  it('no origin is not a finding', () => {
    json(L);
    hasnt('origin remote');
  });
});

describe('pre-merge gate (T019)', () => {
  const script = path.join(R, 'scripts', 'gsdt-premerge-check.sh');
  const bak = path.join(WORK, 'conf.bak');
  it('a pre-merge script that is not executable → T019', { skip: winSkip('Windows has no executable bit to read: every file counts as executable') }, () => {
    write(script, '#!/bin/sh\nexit 0\n');
    if (!WIN) chmodSync(script, 0o644);
    json(R);
    has('is not executable');
  });
  it('executable → no T019', () => {
    write(script, '#!/bin/sh\nexit 0\n');
    if (!WIN) chmodSync(script, 0o755);
    json(R);
    hasnt('"T019"');
  });
  it('a premerge path that does not exist → T019', () => {
    appendTo(path.join(R, '.gsd.conf'), 'premerge = scripts/nope.sh\n');
    json(R);
    has('premerge = scripts/nope.sh, but that file does not exist');
  });
  it('premerge = none → no T019', () => {
    conf(R, 'base = develop\npremerge = none\n');
    json(R);
    hasnt('"T019"');
  });
  it('--json stays valid JSON when a finding holds a tab', () => {
    conf(R, 'base = develop\npremerge = scripts/a\tb.sh\n');
    json(R);
    assert.doesNotThrow(() => JSON.parse(OUT), tail(OUT, 3));
    writeFileSync(path.join(R, '.gsd.conf'), read(bak));
    rmSync(path.join(R, 'scripts'), { recursive: true, force: true });
  });
});

describe('duplicate phase headings (T025)', () => {
  const rm = path.join(R, '.planning', 'ROADMAP.md');
  const bak = path.join(WORK, 'roadmap.bak');
  it('Phase 2 and Phase 02 → T025', () => {
    writeFileSync(bak, read(rm));
    appendTo(rm, '\n### Phase 02: Two again\n');
    json(R);
    has('more than one heading for phase(s): 2');
  });
  it('one heading per phase → no T025', () => {
    writeFileSync(rm, read(bak));
    json(R);
    hasnt('"T025"');
  });
});

describe('bracket phase ids (T026)', () => {
  const cfg = path.join(R, '.planning', 'config.json');
  it('phase_id_convention = bracket → T026', () => {
    writeFileSync(cfg, '{\n  "phase_id_convention": "bracket"\n}\n');
    json(R);
    has('"T026"');
  });
  it('null (numbers) → no T026', () => {
    writeFileSync(cfg, '{\n  "phase_id_convention": null\n}\n');
    json(R);
    hasnt('"T026"');
    rmSync(cfg, { force: true });
  });
});

describe('worktree installs (T032)', () => {
  const W1 = path.join(WORK, 'phase-1-one');
  it('a failed install → T032', () => {
    gitOk(R, ['worktree', 'add', '-q', '-b', 'phase-1-one', W1]);
    writeFileSync(path.join(W1, '.gsd-install.status'), 'fail\n');
    json(R);
    has('dependency install failed in phase-1-one');
  });
  it('a running install is not a finding', () => {
    writeFileSync(path.join(W1, '.gsd-install.status'), 'running\n');
    json(R);
    hasnt('"T032"');
  });
  it('a running install is a note', () => {
    doc(R);
    has('install still running in phase-1-one');
    gitOk(R, ['worktree', 'remove', '--force', W1]);
  });
});

describe('tracker* keys: gsdt-tracker reads them, doctor never runs it', () => {
  const bak = path.join(WORK, 'conf.bak');
  const findings = (): string => OUT.slice(OUT.indexOf('"findings":'), OUT.indexOf('"warnings":'));
  const warnings = (): string => OUT.slice(OUT.indexOf('"warnings":'), OUT.indexOf('"updates":'));
  it('every tracker key → no line at all: no T017, no tracker check (T070–T073 are gone)', () => {
    writeFileSync(bak, read(path.join(R, '.gsd.conf')));
    appendTo(path.join(R, '.gsd.conf'), 'tracker = clickup\ntracker_profile = acme\ntracker_command = scripts/t.sh\ntracker_status_start = Go\ntracker_status_finish = Done\ntracker_list = 901\n');
    json(R);
    assert.doesNotMatch(findings(), /T017/);
    assert.doesNotMatch(warnings(), /T017/);
    hasnt(/"T07[0-3]"/);
    hasnt(/ClickUp|gsdt-tracker|tracker_profile/);
    writeFileSync(path.join(R, '.gsd.conf'), read(bak));
  });
});

describe('T094: the set reviewer is also a builder (a warning)', () => {
  const bak = path.join(WORK, 'conf-t094.bak');
  const findings = (): string => OUT.slice(OUT.indexOf('"findings":'), OUT.indexOf('"warnings":'));
  const warnings = (): string => OUT.slice(OUT.indexOf('"warnings":'), OUT.indexOf('"updates":'));
  const withConf = (extra: string, fn: () => void): void => {
    writeFileSync(bak, read(path.join(R, '.gsd.conf')));
    try {
      appendTo(path.join(R, '.gsd.conf'), extra);
      fn();
    } finally {
      writeFileSync(path.join(R, '.gsd.conf'), read(bak));
    }
  };
  it('providers claude,codex and review_provider = codex → T094, a warning only', () => {
    withConf('providers = claude,codex\nreview_provider = codex\n', () => {
      json(R);
      has(/"warnings":\[[^\]]*"code":"T094","message":"review_provider = codex is also a builder in providers \(claude,codex\)/);
      assert.doesNotMatch(findings(), /T094/);
    });
  });
  it('codex_helper_model that is not one model id → T059, a warning only; a model id or default → none', () => {
    withConf('codex_helper_model = two words\n', () => {
      json(R);
      has(/"warnings":\[[^\]]*"code":"T059","message":"codex_helper_model in \.gsd\.conf is not one model id \(two words\)/);
      assert.doesNotMatch(findings(), /T059/);
    });
    for (const v of ['gpt-5-codex', 'default']) {
      withConf(`codex_helper_model = ${v}\n`, () => {
        json(R);
        assert.doesNotMatch(warnings(), /T059/, v);
      });
    }
  });
  it('every key in the table of docs/providers.md → no T017', () => {
    const keys = read(path.join(PKG, 'docs/providers.md')).split('\n').filter((l) => l.startsWith('| `')).flatMap((l) => [...(l.split('|')[1] ?? '').matchAll(/`([a-z_]+)`/g)].map((m) => m[1] ?? ''));
    assert.ok(keys.includes('foreman_check') && keys.includes('base'), keys.join(' '));
    const has = read(path.join(R, '.gsd.conf'));
    withConf(keys.filter((k) => !new RegExp(`^${k} *=`, 'm').test(has)).map((k) => `${k} = x\n`).join(''), () => {
      json(R);
      assert.equal(/unknown \.gsd\.conf key\(s\):[^—]*/.exec(OUT)?.[0], undefined);
    });
  });
  it('codex_exec_model that is not one model id → T059, a warning only; a model id or default → none, and no T017', () => {
    withConf('codex_exec_model = -m x\n', () => {
      json(R);
      has(/"warnings":\[[^\]]*"code":"T059","message":"codex_exec_model in \.gsd\.conf is not one model id \(-m x\)/);
      assert.doesNotMatch(findings(), /T059/);
    });
    for (const v of ['gpt-5-codex', 'default']) {
      withConf(`codex_exec_model = ${v}\ncodex_helper_model = ${v}\n`, () => {
        json(R);
        assert.doesNotMatch(warnings(), /T059/, v);
        assert.doesNotMatch(findings(), /T017/, v);
      });
    }
  });
  it('planner that is not gsd or gsdt → T099, a warning only; gsd and gsdt → none, and no T017', () => {
    withConf('planner = mine\n', () => {
      json(R);
      has(/"warnings":\[[^\]]*"code":"T099","message":"planner in \.gsd\.conf is not gsd or gsdt \(mine\)/);
      assert.doesNotMatch(findings(), /T099|T017/);
    });
    for (const v of ['gsd', 'gsdt']) {
      withConf(`planner = ${v}\n`, () => {
        json(R);
        assert.doesNotMatch(warnings(), /T099/, v);
        assert.doesNotMatch(findings(), /T017/, v);
      });
    }
  });
  it('builder that is not gsd or gsdt → T099 too; gsd and gsdt → none', () => {
    withConf('builder = mine\n', () => {
      json(R);
      has(/"code":"T099","message":"builder in \.gsd\.conf is not gsd or gsdt \(mine\)/);
    });
    for (const v of ['gsd', 'gsdt']) {
      withConf(`builder = ${v}\n`, () => {
        json(R);
        assert.doesNotMatch(warnings(), /T099/, v);
        assert.doesNotMatch(findings(), /T017/, v);
      });
    }
  });
  it('review_provider = claude with the default providers (claude) → T094', () => {
    withConf('review_provider = claude\n', () => {
      json(R);
      assert.match(warnings(), /"T094"/);
    });
  });
  it('review_provider not set, or set to an agent that does not build → no T094', () => {
    withConf('providers = claude,codex\n', () => {
      json(R);
      hasnt('T094');
    });
    withConf('providers = claude\nreview_provider = codex\n', () => {
      json(R);
      hasnt('T094');
    });
  });
});

describe('flow debt: flow_skip leaves out single phases (T040)', () => {
  const S = path.join(WORK, 'skip');
  it('no flow_skip → 3 phases in debt', () => {
    mkrepo(S);
    for (const d of ['03-a', '04-b', '04.1-c']) mkdirSync(path.join(S, '.planning', 'phases', d), { recursive: true });
    writeFileSync(path.join(S, '.planning', 'ROADMAP.md'), '# Roadmap\n\n- [x] **Phase 3: A**\n- [x] **Phase 4: B**\n- [x] **Phase 4.1: C**\n\n### Phase 3: A\n\n### Phase 4: B\n\n### Phase 4.1: C\n');
    conf(S, 'base = develop\nflow = strict\n');
    gitOk(S, ['add', '-A']);
    gitOk(S, ['commit', '-qm', 'phases']);
    json(S);
    assert.equal(count(OUT, '"T040"'), 3);
  });
  it('flow_skip = 03, 4.1 → only phase 4 left', () => {
    conf(S, 'base = develop\nflow = strict\nflow_skip = 03, 4.1   # shipped before the rules\n');
    json(S);
    assert.equal(count(OUT, '"T040"'), 1);
  });
  it('…and it is phase 4', () => has('Phase 4 merged without'));
  it('…the missing test audit is part of the debt', () => has('validate'));
  it('…not once 04-VALIDATION.md is compliant', () => {
    write(path.join(S, '.planning', 'phases', '04-b', '04-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n');
    json(S);
    hasnt(/merged without:[^"]*validate/);
    rmSync(path.join(S, '.planning', 'phases', '04-b', '04-VALIDATION.md'));
  });
  it('flow_skip is a known key', () => hasnt('"T017"'));
  it('skipped phases are listed as a note', () => {
    doc(S);
    has('not checked (flow_skip in .gsd.conf): 3 4.1');
  });
  it('a bad flow_skip entry → T018', () => {
    conf(S, 'base = develop\nflow = strict\nflow_skip = 3, four\n');
    json(S);
    has("flow_skip has 'four'");
  });
});

describe('the knowledge base (gsdt-domain): study, T091, T040, the "domain" field', () => {
  const K = path.join(WORK, 'kb');
  const dj = (): { seeded: boolean; on: boolean; disputed: string[]; unfolded: string[] } => (JSON.parse(OUT.split('\n').filter((l) => l.startsWith('{')).pop() ?? '{}') as { domain: { seeded: boolean; on: boolean; disputed: string[]; unfolded: string[] } }).domain;
  it('not seeded: "domain" says so; no T091; T092 (a warning), also without --verbose', () => {
    mkrepo(K);
    json(K);
    assert.deepEqual(dj(), { seeded: false, on: false, disputed: [], unfolded: [] });
    hasnt('"T091"');
    // the fix is a line to paste: the cd into the main checkout comes with it
    has(`"code":"T092","message":"no knowledge base: phases skip the business steps (study, draft, review, approve, keep)","fix":"cd ${K} && gsdt-domain seed  (once; or study = off in .gsd.conf to never)"`);
    hasnt(/"findings":\[[^\]]*T092/);
    // a warning: the exit status is what the findings make it, with or without T092
    const withT092 = gsdt('doctor', ['--repo', K], { env: baseEnv() });
    conf(K, 'base = develop\nstudy = off\n');
    const without = gsdt('doctor', ['--repo', K], { env: baseEnv() });
    assert.equal(withT092.status, without.status, 'T092 does not change the exit status');
    conf(K, 'base = develop\n');
    OUT = withT092.out;
    has(`→ cd ${K} && gsdt-domain seed  (once; or study = off in .gsd.conf to never) [T092]`);
    doc(K);
    has('[T092]');
    // never in --fix: not a safe fix
    doctorWith(['--fix'], K);
    hasnt(/▶ gsdt-domain seed/);
    // study = off: nothing
    conf(K, 'base = develop\nstudy = off\n');
    OUT = gsdt('doctor', ['--verbose', '--repo', K], { env: baseEnv() }).out;
    hasnt('no knowledge base');
    hasnt('T092');
    conf(K, 'base = develop\n');
  });
  it('T092 is absent with no ROADMAP.md, and a seed in flight is a note naming --resume', () => {
    const NR = path.join(WORK, 'kb-noroadmap');
    mkrepo(NR);
    rmSync(path.join(NR, '.planning', 'ROADMAP.md'));
    json(NR);
    hasnt('"T092"');
    // .planning/ not committed on the base (commit_docs = false): the seed would refuse, so it is not named
    const NC = path.join(WORK, 'kb-nocommit');
    mkrepo(NC);
    gitOk(NC, ['rm', '-r', '-q', '--cached', '.planning']);
    gitOk(NC, ['commit', '-qm', 'planning is not committed']);
    gitOk(NC, ['push', '-q', 'origin', 'develop']);
    json(NC);
    hasnt('"T092"');
    gitOk(K, ['branch', 'batch-2026-12-07-domain-seed']);
    json(K);
    hasnt('"T092"');
    doc(K);
    has('the knowledge base is being seeded (branch batch-2026-12-07-domain-seed, not landed yet) — finish it: gsdt-domain seed --resume');
    gitOk(K, ['branch', '-D', 'batch-2026-12-07-domain-seed']);
  });
  it('study = on and off are values; anything else → T018; study is a known key', () => {
    conf(K, 'base = develop\nstudy = off\n');
    json(K);
    hasnt('"T017"');
    hasnt('"T018"');
    conf(K, 'base = develop\nstudy = maybe\n');
    json(K);
    has("study = 'maybe' is not a value");
    conf(K, 'base = develop\n');
  });
  it('seeded with a disputed fact and an unfolded phase file → T091 (a warning), notes, the field', () => {
    write(path.join(K, '.planning', 'domain', 'INDEX.md'), '# Index\n\n- approval.md — approvals\n');
    write(path.join(K, '.planning', 'domain', 'approval.md'), '# approval\n\n- [rule·disputed] approval.window — 30 days (a.ts:1, 2026-12-01)\n- [rule·disputed] approval.window — 60 days (b.ts:1, 2026-12-02)\n- [rule·confirmed] approval.bad — no source\n');
    write(path.join(K, '.planning', 'phases', '02-two', '02-DOMAIN.md'), 'nothing: nothing lasting\n');
    gitOk(K, ['add', '-A']);
    gitOk(K, ['commit', '-qm', 'seed']);
    json(K);
    const d = dj();
    assert.equal(d.seeded, true);
    assert.equal(d.on, true);
    assert.deepEqual(d.disputed, ['approval.window']);
    assert.deepEqual(d.unfolded, ['.planning/phases/02-two/02-DOMAIN.md']);
    has('"code":"T091"');
    hasnt(/"findings":\[[^\]]*T091/);
    hasnt('"T092"'); // seeded: no T092
    has('gsdt-domain resolve approval.window');
    doc(K);
    has('1 phase file(s) not folded');
    has('do not parse');
  });
  it('a big INDEX.md is a note', () => {
    appendTo(path.join(K, '.planning', 'domain', 'INDEX.md'), `${'- x.md — a topic that goes on and on\n'.repeat(80)}`);
    doc(K);
    has(/INDEX\.md is [0-9]+ KiB/);
    gitOk(K, ['checkout', '--', '.planning/domain/INDEX.md']);
  });
  it('a merged phase whose draft waits: T040 under flow = strict, a note otherwise; keep open the same', () => {
    const pd = path.join(K, '.planning', 'phases', '03-three');
    write(path.join(pd, '03-BRIEFING.md'), 'level: targeted\n');
    write(path.join(pd, '03-REQS-DRAFT.md'), '# reqs\n');
    write(path.join(pd, '03-CONTEXT.md'), '# c\n');
    writeFileSync(path.join(K, '.planning', 'ROADMAP.md'), '# Roadmap\n\n- [x] **Phase 3: Three**\n\n### Phase 1: One\n\n### Phase 2: Two\n\n### Phase 3: Three\n');
    gitOk(K, ['add', '-A']);
    gitOk(K, ['commit', '-qm', 'phase 3 merged']);
    doc(K);
    has('Phase 3 merged with its requirements not approved (gap-review');
    hasnt('"T040"');
    conf(K, 'base = develop\nflow = strict\n');
    json(K);
    has(/Phase 3 merged without:[^"]*requirements\(gap-review\)/);
    // approved, no keep → keep
    write(path.join(pd, '03-SPEC.md'), '# spec\n');
    rmSync(path.join(pd, '03-REQS-DRAFT.md'));
    write(path.join(pd, '03-SPEC-APPROVAL.md'), `spec: ${domainHash('# spec\n')}\n`);
    gitOk(K, ['add', '-A']);
    gitOk(K, ['commit', '-qm', 'approved']);
    json(K);
    has(/Phase 3 merged without:[^"]* keep/);
    hasnt('requirements(');
    conf(K, 'base = develop\n');
    doc(K);
    has('Phase 3 merged without its keep step (03-DOMAIN.md)');
  });
});

describe('instructions older than the toolkit (T016)', () => {
  const I = path.join(WORK, 'instr');
  const bootstrap = (): void => {
    gsdt('bootstrap-repo', ['--agents', 'claude,codex'], { cwd: I, env: baseEnv() });
  };
  const edit = (rel: string, fn: (t: string) => string): void => {
    const f = path.join(I, rel);
    writeFileSync(f, fn(read(f)));
  };
  const perLine = (t: string, fn: (l: string) => string): string => t.split('\n').map(fn).join('\n');
  it('fresh instructions pass', () => {
    mkrepo(I);
    bootstrap();
    gitOk(I, ['add', '-A']);
    gitOk(I, ['commit', '-qm', 'bootstrap']);
    doc(I);
    has('GSD instructions match this toolkit');
  });
  it('text outside the marked blocks is ignored', () => {
    appendTo(path.join(I, 'AGENTS.md'), '\nMy own project notes.\n');
    json(I);
    hasnt('"T016"');
  });
  it('an old canonical block → T016', () => {
    edit('.gsd/INSTRUCTIONS.md', (t) => perLine(t, (l) => l.replace(/^- Run `gsdt-flow-next <N>` before every phase action/, '- Run `gsdt-flow-next <N>` before most phase actions')));
    json(I);
    has(/older than this toolkit.*INSTRUCTIONS.md/);
  });
  it('…an old provider block is named too', () => {
    edit('AGENTS.md', (t) => perLine(t, (l) => l.replace(/^Read and follow/, 'Please read and follow')));
    json(I);
    has('INSTRUCTIONS.md AGENTS.md');
  });
  it('--fix refreshes them', () => {
    doctorWith(['--fix', '--yes'], I);
    json(I);
    hasnt('"T016"');
  });
  it("…and keeps the user's own text", () => has('My own project notes.', read(path.join(I, 'AGENTS.md'))));
  // A project set up before 0.8.0 (package gsd-worktrees, skill gsdw-flow):
  // its split blocks need explicit migration before bootstrap refreshes them.
  it('pre-0.8.0 split blocks → T016 and T095', () => {
    writeFileSync(path.join(I, 'CLAUDE.md'), `${providerEntryBlock('claude')}\nMy own project notes.\n`);
    edit('AGENTS.md', () => providerEntryBlock('codex'));
    for (const f of ['.gsd/INSTRUCTIONS.md', 'CLAUDE.md', 'AGENTS.md']) edit(f, (t) => perLine(t, (l) => l.replace('<!-- gsd-toolkit:', '<!-- gsd-worktrees:').replace('gsdt-flow', 'gsdw-flow')));
    edit('CLAUDE.md', (t) => `Top note of mine.\n\n${t}`);
    json(I);
    has(/older than this toolkit[^\n]*INSTRUCTIONS.md/);
    has('"T095"');
    has(/older than this toolkit[^\n]*AGENTS.md/);
  });
  it('…the legacy split lacks Claude membership in AGENTS.md (T052)', () => has('"T052"'));
  it('…and its Claude adapter is stale (T058)', () => has('"T058"'));
  it('doctor --fix requires explicit migration and preserves instructions', () => {
    const names = ['CLAUDE.md', 'AGENTS.md', '.gsd/INSTRUCTIONS.md'];
    const before = names.map((f) => readFileSync(path.join(I, f)));
    doctorWith(['--fix', '--yes'], I);
    has('gsdt-migrate --instructions');
    assert.deepEqual(names.map((f) => readFileSync(path.join(I, f))), before);
  });
  it('explicit migration then bootstrap leaves no T095, T016, T052 or T058', () => {
    gitOk(I, ['add', '-A']);
    gitOk(I, ['commit', '-qm', 'legacy instructions']);
    const migrated = gsdt('migrate', ['--instructions', '--apply'], { cwd: I, env: baseEnv() });
    assert.equal(migrated.status, 0, migrated.out);
    bootstrap();
    json(I);
    hasnt(/"T(?:095|016|052|058)"/);
  });
  for (const f of ['.gsd/INSTRUCTIONS.md', 'AGENTS.md']) {
    it(`…no old marker left in ${f}`, () => hasnt(/gsd-worktrees:|gsdw-flow/, read(path.join(I, f))));
  }
  it('…root CLAUDE.md removed', () => assert.ok(!existsSync(path.join(I, 'CLAUDE.md'))));
  it("…user text moved to AGENTS.md", () => {
    const shared = read(path.join(I, 'AGENTS.md'));
    assert.ok(shared.includes('Top note of mine.') && shared.includes('My own project notes.'));
    assert.ok(shared.includes(providerEntryBlock('claude,codex')));
  });
  it('ui_gates changed since the last gsdt-init → no T016 (gsdt-rules reads it live)', () => {
    conf(I, 'base = develop\nproviders = claude,codex\nui_gates = off\n');
    json(I);
    hasnt('"T016"');
  });
  // A repo set up before the split: its .gsd/INSTRUCTIONS.md holds the full
  // rules. It still works (the text is complete); T016 asks for one gsdt-init.
  it('a full block from before the split → T016', () => {
    const rules = rulesText('on');
    writeFileSync(
      path.join(I, '.gsd', 'INSTRUCTIONS.md'),
      `<!-- gsd-toolkit:canonical:start -->\n${rules}${rules.endsWith('\n') ? '' : '\n'}Providers: \`claude,codex\` (default: first, \`claude\`); base \`develop\`;\nworktrees \`../instr-worktrees/\`.\n<!-- gsd-toolkit:canonical:end -->\n`,
    );
    conf(I, 'base = develop\nproviders = claude,codex\n');
    json(I);
    has(/older than this toolkit.*INSTRUCTIONS.md/);
  });
  it('…one gsdt-init converts it (no T016)', () => {
    bootstrap();
    json(I);
    hasnt('"T016"');
  });
  it('…to the small block that points at gsdt-rules', () => has('run `gsdt-rules` and follow its output', read(path.join(I, '.gsd', 'INSTRUCTIONS.md'))));
  it('…without the full rules', () => hasnt('The shell commands are the source of truth', read(path.join(I, '.gsd', 'INSTRUCTIONS.md'))));
  it('flow changed since the last gsdt-init → no T016 (gsdt-rules reads it live)', () => {
    conf(I, 'base = develop\nproviders = claude,codex\nflow = strict\n');
    json(I);
    hasnt('"T016"');
  });
});

describe('Claude sessions load the rules (T062)', () => {
  const I = path.join(WORK, 'instr');
  const HS = path.join(WORK, 'rules-hook.json');
  const NOHOOK = path.join(WORK, 'nohook.json');
  const rulesBin = fwd(path.join(PKG, 'bin', 'gsdt-rules'));
  it('the hook is registered → pass', () => {
    writeFileSync(HS, `${JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: `[ ! -x ${rulesBin} ] || exec ${rulesBin} --hook` }] }] } })}\n`);
    doc(I, { GSD_CLAUDE_SETTINGS: HS });
    has('Claude sessions load the toolkit rules');
  });
  it('…no T062', () => {
    json(I, { GSD_CLAUDE_SETTINGS: HS });
    hasnt('"T062"');
  });
  it('no SessionStart hook runs gsdt-rules → T062', () => {
    writeFileSync(NOHOOK, '{"hooks":{}}\n');
    json(I, { GSD_CLAUDE_SETTINGS: NOHOOK });
    has('"code":"T062","message":"no Claude SessionStart hook');
  });
  it('…a missing settings file too', () => {
    json(I, { GSD_CLAUDE_SETTINGS: path.join(WORK, 'nosuch.json') });
    has('"T062"');
  });
  it('…T062 adds no safe action', () => hasnt(/"safe":\[[^\]]*reinstall/));
  it('gsdt-rules not on PATH → T062', () => {
    const p = farm(BASEDIRS, ['gsdt-rules'], path.join(WORK, 'norules-farm'));
    json(I, { GSD_CLAUDE_SETTINGS: HS, PATH: p });
    has('"code":"T062","message":"gsdt-rules is not on PATH');
  });
  it('installed with --no-user-hook → no T062', () => {
    const od = path.join(WORK, 'optout');
    // a bin dir with gsdt-rules and the install manifest that says the user hook is off
    stubExe(od, 'gsdt-rules', `exec '${fwd(process.execPath)}' '${fwd(path.join(PKG, 'src', 'launch.mjs'))}' rules "$@"`, `"${process.execPath}" "${path.join(PKG, 'src', 'launch.mjs')}" rules %*`);
    writeFileSync(path.join(od, '.gsd-install-manifest'), 'providers\tclaude\nuser_hook\toff\n');
    json(I, { GSD_CLAUDE_SETTINGS: NOHOOK, PATH: joinPath([od, ...BASEDIRS]) });
    hasnt('"T062"');
  });
  it('…a note instead', () => has('installed with --no-user-hook'));
  it('Claude not configured → no T062', () => {
    conf(I, 'base = develop\nproviders = codex\n');
    json(I, { GSD_CLAUDE_SETTINGS: NOHOOK });
    hasnt('"T062"');
    conf(I, 'base = develop\nproviders = claude,codex\n');
  });
});

describe('Codex sessions load the toolkit hooks (a note, no code)', () => {
  const I = path.join(WORK, 'instr');
  const CH = path.join(WORK, 'codex-hooks.json');
  const bin = fwd(path.join(PKG, 'bin'));
  const cmd = (prog: string, flag: string): string => `[ ! -x '${bin}/${prog}' ] || exec '${bin}/${prog}' ${flag}`;
  it('no hooks.json → a note naming the fix and /hooks', () => {
    doc(I, { GSD_CODEX_HOOKS: path.join(WORK, 'no-codex-hooks.json') });
    has(/no toolkit hooks in .*no-codex-hooks\.json \(SessionStart, UserPromptSubmit\) — Codex sessions do not load gsdt-rules, and a typed \$gsd-new-project is not refused; fix: .* --agent codex, then type \/hooks in Codex to approve them/);
  });
  it('…not a finding or a warning', () => {
    json(I, { GSD_CODEX_HOOKS: path.join(WORK, 'no-codex-hooks.json') });
    const j = JSON.parse(OUT) as { findings: unknown[]; warnings: unknown[]; notes: unknown[] };
    assert.ok(!JSON.stringify([j.findings, j.warnings]).includes('no toolkit hooks in'), OUT);
    assert.ok(JSON.stringify(j.notes).includes('no toolkit hooks in'), 'a --json note');
  });
  it('the hooks are there → pass, naming /hooks', () => {
    writeFileSync(CH, `${JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: cmd('gsdt-rules', '--hook') }] }], UserPromptSubmit: [{ hooks: [{ type: 'command', command: cmd('gsdt-worktree-guard', '--global') }] }] } })}\n`);
    doc(I, { GSD_CODEX_HOOKS: CH });
    has('Codex sessions load the toolkit hooks');
    hasnt('no toolkit hooks in');
  });
  it('installed with --no-user-hook → that note instead', () => {
    write(path.join(HOME, '.config', 'gsd', 'setup-manifest'), 'providers\tclaude,codex\nuser_hook\toff\n');
    doc(I, { GSD_CODEX_HOOKS: path.join(WORK, 'no-codex-hooks.json') });
    has('Codex sessions get no toolkit hooks (installed with --no-user-hook)');
    rmSync(path.join(HOME, '.config', 'gsd', 'setup-manifest'));
  });
  it('Codex not configured → nothing about its hooks', () => {
    conf(I, 'base = develop\nproviders = claude\n');
    doc(I, { GSD_CODEX_HOOKS: path.join(WORK, 'no-codex-hooks.json') });
    hasnt(/Codex sessions|no toolkit hooks in/);
    conf(I, 'base = develop\nproviders = claude,codex\n');
  });
});

describe('doctor only reads', () => {
  it('the repo is unchanged', () => {
    const snap = (): string => `${git(R, ['status', '--porcelain']).stdout}${git(R, ['config', '--local', '--list']).stdout.split('\n').sort().join('\n')}`;
    const before = snap();
    DPATH = joinPath([path.join(WORK, 'nosdk'), farm(BASEDIRS, ['gsd_run', 'gsd-sdk'], path.join(WORK, 'nosdk-farm2'))]);
    doc(R);
    DPATH = null;
    assert.equal(snap(), before);
  });
});

describe('--fix runs only the safe fixes, after asking', () => {
  const F = path.join(WORK, 'fixme');
  const lock = path.join(F, '.git', 'gsd-cmd.lock');
  let headBefore = '';
  let originBefore = '';
  it('without --fix it points at --fix', () => {
    mkrepo(F);
    gitOk(F, ['branch', '-q', 'release']);
    gitOk(F, ['push', '-q', 'origin', 'release']);
    gitOk(F, ['branch', '-q', '-D', 'release']);
    conf(F, 'base = release\n');
    write(path.join(F, 'scripts', 'gsdt-premerge-check.sh'), '#!/bin/sh\nexit 0\n');
    if (!WIN) chmodSync(path.join(F, 'scripts', 'gsdt-premerge-check.sh'), 0o644);
    mkdirSync(lock, { recursive: true });
    writeFileSync(path.join(lock, 'pid'), '999999\n');
    gitOk(F, ['add', '-A']);
    gitOk(F, ['commit', '-qm', 'fixture']);
    headBefore = gitOk(F, ['rev-parse', 'HEAD']).trim();
    originBefore = gitOk(`${F}.origin.git`, ['rev-parse', 'develop']).trim();
    doc(F);
    has('gsdt-doctor --fix');
  });
  it('--fix lists what it would run', () => {
    doctorWith(['--fix'], F);
    has('--fix will run');
  });
  it('…no terminal: asks for --yes', () => has('add --yes'));
  it('…and changed nothing', () => assert.ok(existsSync(lock)));
  it('--yes: dead lock removed (T030)', () => {
    doctorWith(['--fix', '--yes'], F);
    assert.ok(!existsSync(lock), tail(OUT, 5));
  });
  it('--yes: base tracked from origin (T015)', () => assert.ok(gitTry(F, ['show-ref', '--verify', '--quiet', 'refs/heads/release'])));
  it('--yes: pre-merge script made executable (T019)', { skip: winSkip('Windows has no executable bit') }, () => {
    assert.ok((statSync(path.join(F, 'scripts', 'gsdt-premerge-check.sh')).mode & 0o111) !== 0);
  });
  it('--yes: gsdt-init ran (shims, T010)', () => assert.ok(existsSync(path.join(F, 'scripts', 'hooks', 'gsdt-worktree-guard.sh'))));
  it('--yes: nothing committed', () => assert.equal(gitOk(F, ['rev-parse', 'HEAD']).trim(), headBefore));
  it('--yes: nothing pushed', () => assert.equal(gitOk(`${F}.origin.git`, ['rev-parse', 'develop']).trim(), originBefore));
  it('…checks again after fixing', () => has('Checking again'));
  it('…and lists the changed files to review', () => has('not committed'));
  it('the safe findings are gone', () => {
    json(F);
    hasnt(/"T0(10|11|12|13|14|15|19|30)"/);
  });
  it('a lock with no pid yet is its own finding (T033)', () => {
    mkdirSync(lock, { recursive: true });
    writeFileSync(path.join(lock, 'pid'), '');
    json(F);
    has('"T033"');
  });
  it('…which --fix never removes (it may be a command starting)', () => {
    doctorWith(['--fix', '--yes'], F);
    assert.ok(existsSync(lock));
    rmSync(lock, { recursive: true, force: true });
  });
});

describe('--fix is offered only when a fix would change something', () => {
  const F = path.join(WORK, 'fixme');
  const state = path.join(F, '.planning', 'STATE.md');
  it("GSD's own STATE.md form → no --fix offer", () => {
    // F's findings left here have no safe fix, so the offer comes from STATE.md alone
    writeFileSync(state, '# Project State\n\n## Current Position\n\nPhase: 1 of 2\nProgress: [░░░░░░░░░░] 0%\n');
    doc(F);
    hasnt('safe to run for you');
  });
  it('…and no note about it', () => hasnt('progress bar recomputed'));
  it('a stale counter → a finding (T029), what it would change listed under it', () => {
    writeFileSync(state, '# Project State\n\n## Current Position\n\nPhase: 1 of 2\nProgress: [█████░░░░░] 50%\n');
    doc(F);
    has(/\.planning counters are out of date .*→ gsdt-planning-repair \[T029\]/);
    has('· STATE.md: progress bar recomputed to 0%');
    hasnt('• STATE.md: progress bar recomputed');
  });
  it('…and the --fix offer', () => has('safe to run for you'));
  it('a judgment finding (T025) is not auto-fixed', () => {
    rmSync(state);
    appendTo(path.join(F, '.planning', 'ROADMAP.md'), '\n### Phase 02: dup\n');
    doctorWith(['--fix', '--yes'], F);
    has('none of these findings has a safe automatic fix');
  });
  it("--fix and --json don't mix", () => {
    doctorWith(['--fix', '--json'], F);
    has("don't mix");
  });
  it('--yes alone is refused', () => {
    doctorWith(['--yes'], F);
    has('only goes with --fix');
  });
});

describe('worktree.baseRef (T034)', () => {
  const B = path.join(WORK, 'baseref');
  const BW = path.join(WORK, 'baseref-worktrees', 'phase-1-one');
  const local = (r: string): string => path.join(r, '.claude', 'settings.local.json');
  const baseref = (r: string): unknown => {
    try {
      return (JSON.parse(readFileSync(local(r), 'utf8')) as { worktree?: { baseRef?: unknown } }).worktree?.baseRef;
    } catch {
      return undefined;
    }
  };
  it('not set in the main checkout or a worktree → T034', () => {
    mkrepo(B);
    writeFileSync(path.join(B, '.gitignore'), '.claude/settings.local.json\n');
    gitOk(B, ['add', '-A']);
    gitOk(B, ['commit', '-qm', 'ignore']);
    gitOk(B, ['worktree', 'add', '-q', BW, '-b', 'phase-1-one']);
    write(local(B), '{"permissions":{"allow":["Bash(ls)"]}}\n');
    gitOk(B, ['worktree', 'add', '-q', path.join(B, '.claude', 'worktrees', 'agent-a1'), '-b', 'worktree-agent-a1']); // Claude's per-plan copy
    json(B);
    has('"T034"');
  });
  it('…naming both', () => {
    doc(B);
    has('not set (in: main checkout phase-1-one)');
  });
  it('…and the safe fix', () => has('gsdt-doctor --fix'));
  it("…not Claude's agent-* copies", () => hasnt('agent-a1'));
  it('--fix sets it in the main checkout', () => {
    doctorWith(['--fix', '--yes'], B);
    assert.equal(baseref(B), 'head');
  });
  it('…keeping the other keys', () => assert.equal((JSON.parse(readFileSync(local(B), 'utf8')) as { permissions: { allow: string[] } }).permissions.allow[0], 'Bash(ls)'));
  it('…and in the phase worktree', () => assert.equal(baseref(BW), 'head'));
  it('…which stays clean', () => assert.equal(git(BW, ['status', '--porcelain']).stdout.trim(), ''));
  it('…and an agent-* copy is left alone', () => assert.ok(!existsSync(local(path.join(B, '.claude', 'worktrees', 'agent-a1')))));
  it('…and T034 is gone', () => {
    json(B);
    hasnt('"T034"');
  });
  it("another value is the user's choice: no finding", () => {
    writeFileSync(local(BW), '{"worktree":{"baseRef":"origin"}}\n');
    json(B);
    hasnt('"T034"');
  });
  it('…only a note', () => has('baseRef = \\"origin\\" in phase-1-one'));
  it('a file that is not JSON → T034', () => {
    writeFileSync(local(BW), '{ "worktree": ');
    json(B);
    has('"T034"');
  });
  it('set in ~/.claude/settings.json → no finding (gsd-core reads it too)', () => {
    rmSync(local(BW));
    write(path.join(HOME, '.claude', 'settings.json'), '{"worktree":{"baseRef":"head"}}\n');
    json(B);
    hasnt('"T034"');
    rmSync(path.join(HOME, '.claude', 'settings.json'));
  });
});

describe('GSD hooks that run a missing file (T008)', () => {
  const HK = path.join(WORK, 'hk');
  const CLAUDE_SETTINGS = path.join(HK, 'claude.json');
  const CODEX_HOOKS = path.join(HK, 'codex.json');
  const hk = fwd(HK);
  /** one settings object holding a hook for `event` that runs `command` */
  const hook = (event: string, command: string): string => `${JSON.stringify({ hooks: { [event]: [{ matcher: 'Bash', hooks: [{ type: 'command', command }] }] } })}\n`;
  const setClaude = (text: string): void => writeFileSync(CLAUDE_SETTINGS, text);
  it('a GSD hook whose files exist → no T008', () => {
    mkdirSync(path.join(HK, 'bin'), { recursive: true });
    mkdirSync(path.join(R, '.claude'), { recursive: true });
    layer.GSD_CLAUDE_SETTINGS = CLAUDE_SETTINGS;
    layer.GSD_CODEX_HOOKS = CODEX_HOOKS;
    writeFileSync(path.join(HK, 'bin', 'node'), '');
    writeFileSync(path.join(HK, 'gsd-context-monitor.js'), '');
    setClaude(hook('PostToolUse', `"${hk}/bin/node" "${hk}/gsd-context-monitor.js"`));
    json(R);
    hasnt('"T008"');
  });
  it('a GSD hook on a node that is gone → T008', () => {
    setClaude(hook('PostToolUse', `"${hk}/old/node" "${hk}/gsd-context-monitor.js"`));
    json(R);
    has('"T008"');
  });
  it('T008 names the file and the missing path', () => hasP(`1 GSD hook(s) in ${CLAUDE_SETTINGS} run a missing file: ${HK}/old/node`));
  it('a missing node → says why', () => has('a Node upgrade moved it'));
  it("a gone node → gsd-core's installer (it rewrites its hooks)", () => has('npx @opengsd/gsd-core@latest --claude --global'));
  it('a hook that is not GSD\'s is left alone', () => {
    setClaude(hook('PostToolUse', '/Applications/Gone.app/cc-status'));
    json(R);
    hasnt('"T008"');
  });
  it('a path inside another $VARIABLE is not guessed at', () => {
    setClaude(hook('PostToolUse', `"$NODE_HOME/node" "${hk}/gsd-context-monitor.js"`));
    json(R);
    hasnt('"T008"');
  });
  // gsd-core finds node at run time: a stale saved path there is not broken.
  it('a node picked at run time (gsd-core) → no T008', () => {
    setClaude(hook('PostToolUse', `"$(for n in "${hk}/old/node" "$(command -v node)" ${hk}/no/node; do [ -x "$n" ] && printf '%s' "$n" && break; done)" "${hk}/gsd-context-monitor.js"`));
    json(R);
    hasnt('"T008"');
  });
  it('…but its gsd-* script gone → T008', () => {
    setClaude(hook('PostToolUse', `"$(for n in "${hk}/bin/node"; do printf '%s' "$n"; done)" "${hk}/gone/gsd-context-monitor.js"`));
    json(R);
    hasP(`run a missing file: ${HK}/gone/gsd-context-monitor.js`);
  });
  it('our --global guard gone → T008', () => {
    setClaude(hook('PreToolUse', `[ ! -x '${hk}/gone/gsdt-worktree-guard' ] || exec '${hk}/gone/gsdt-worktree-guard' --global`));
    json(R);
    has('"T008"');
  });
  it('…counted once, though named twice', () => has('1 GSD hook(s)'));
  it('…fixed by reinstalling the toolkit, not GSD', () => hasnt('gsd-core@latest --claude'));
  it('…with the reinstall command', () => has('install.sh --reuse-install-config'));
  it('a status line on missing files → T008, --force-statusline (the installer keeps one otherwise)', () => {
    rmSync(CLAUDE_SETTINGS);
    setClaude(`${JSON.stringify({ statusLine: { type: 'command', command: `"${hk}/old/node" "${hk}/gsd-statusline.js"` } })}\n`);
    json(R);
    has('npx @opengsd/gsd-core@latest --claude --global --force-statusline');
  });
  it('…both missing files listed', () => hasP(`${HK}/old/node, ${HK}/gsd-statusline.js`));
  it('a Codex hooks.json → T008 for codex', () => {
    rmSync(CLAUDE_SETTINGS);
    writeFileSync(CODEX_HOOKS, hook('SessionStart', `"${hk}/bin/node" "${hk}/gsd-check-update.js"`));
    json(R);
    has('npx @opengsd/gsd-core@latest --codex --global');
  });
  it('a repo-level GSD hook on a missing file → T008, local fix', () => {
    rmSync(CODEX_HOOKS);
    writeFileSync(path.join(R, '.claude', 'settings.json'), hook('PreToolUse', 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/gsd-read-guard.js"'));
    json(R);
    has('npx @opengsd/gsd-core@latest --claude --local');
  });
  it('…$CLAUDE_PROJECT_DIR read as the repo', () => hasP(`${WIN ? realpathSync.native(R) : R}/.claude/hooks/gsd-read-guard.js`)); // doctor's repo is git's spelling: long names on Windows
  it('settings that are not JSON → skipped, no crash', () => {
    writeFileSync(path.join(R, '.claude', 'settings.json'), 'not json');
    json(R);
    hasnt('"T008"');
    rmSync(path.join(R, '.claude'), { recursive: true, force: true });
  });
  it('gsdt-list warns at a terminal', () => {
    setClaude(hook('PostToolUse', `"${hk}/old/node" "${hk}/gsd-context-monitor.js"`));
    OUT = gsdt('list', ['--repo', R], { env: { ...baseEnv(), GSD_UPDATE_NOTICE: 'always' } }).out;
    hasP(`⚠ 1 GSD hook(s) in ${CLAUDE_SETTINGS} run a file that is gone`);
  });
  it('…and stays quiet when piped', () => {
    OUT = gsdt('list', ['--repo', R], { env: baseEnv() }).out;
    hasnt('⚠');
    rmSync(CLAUDE_SETTINGS, { force: true });
    delete layer.GSD_CLAUDE_SETTINGS;
    delete layer.GSD_CODEX_HOOKS;
  });
});

describe('gsdt-setup keeps recorded agents', () => {
  const IB = path.join(WORK, 'ibin');
  const CODEX_SK = path.join(WORK, 'codex-skills');
  const CLAUDE_SK = path.join(WORK, 'claude-skills');
  const XDG = path.join(WORK, 'xdg-setup');
  let prov = '';
  const setup = (args: string[]): string => {
    const env: Env = { ...baseEnv(), XDG_CONFIG_HOME: XDG, GSD_BIN_DIR: IB, GSD_CODEX_SKILL_DIR: CODEX_SK, GSD_CLAUDE_SKILL_DIR: CLAUDE_SK, GSD_SETUP_MODE: 'npm' };
    const r = gsdt('setup', args, { env });
    return r.out;
  };
  it('claude is kept', () => {
    // the hooks run the commands from the bin dir, so it holds this package's guard
    mkdirSync(IB, { recursive: true });
    for (const n of ['gsdt-worktree-guard', 'gsdt-rules']) {
      const cmd = n === 'gsdt-rules' ? 'rules' : 'worktree-guard';
      stubExe(IB, n, `exec '${fwd(process.execPath)}' '${fwd(path.join(PKG, 'src', 'launch.mjs'))}' ${cmd} "$@"`, `"${process.execPath}" "${path.join(PKG, 'src', 'launch.mjs')}" ${cmd} %*`);
    }
    const first = setup(['--agent', 'claude']);
    const second = setup(['--agent', 'codex']);
    const m = read(path.join(XDG, 'gsd', 'setup-manifest')).split('\n').find((l) => l.startsWith('providers\t')) ?? '';
    prov = m.split('\t')[1] ?? '';
    assert.ok(`,${prov},`.includes(',claude,'), `providers: ${prov}\n${first}\n${second}`);
  });
  it('codex is added', () => assert.ok(`,${prov},`.includes(',codex,'), `providers: ${prov}`));
  it('codex skills installed', () => assert.ok(existsSync(path.join(CODEX_SK, 'gsdt-flow', 'SKILL.md'))));
});

describe('the tech stack, the owner\'s choice (T093, a warning)', () => {
  const S = path.join(WORK, 'stackrepo');
  const FILE = path.join(S, '.planning', 'STACK-CHOICE.md');
  const roadmap = (titles: string[], ticked = false): void => {
    write(path.join(S, '.planning', 'ROADMAP.md'), `# Roadmap\n\n${titles.map((t, i) => `- [${ticked && i === 0 ? 'x' : ' '}] **Phase ${i + 1}: ${t}**`).join('\n')}\n\n${titles.map((t, i) => `### Phase ${i + 1}: ${t}\n`).join('\n')}`);
  };
  const warnings = (): { code: string; message: string; fix: string }[] =>
    (JSON.parse(OUT.split('\n').filter((l) => l.startsWith('{')).pop() ?? '{}') as { warnings: { code: string; message: string; fix: string }[] }).warnings.filter((w) => w.code === 'T093');
  it('a new project with no approved stack: the Foundation phase is the fix; exit status unchanged; never in --fix', () => {
    mkrepo(S);
    conf(S, 'base = develop\nstudy = off\n');
    roadmap(['Foundation', 'Catalog']);
    json(S);
    assert.deepEqual(warnings(), [{ code: 'T093', message: "the tech stack is not the owner's choice yet: .planning/STACK-CHOICE.md is missing", fix: 'gsdt-start -p 1 (the roadmap\'s "Foundation" phase: its stack step asks you first)' }]);
    hasnt(/"findings":\[[^\]]*T093/);
    const withIt = gsdt('doctor', ['--repo', S], { env: baseEnv() });
    has(/⚠.*the tech stack is not the owner's choice yet.*\[T093\]/, withIt.out);
    write(FILE, '# Tech stack\n\n<!-- gsd:stack-stub -->\n\n## Parts\n');
    json(S);
    assert.match(warnings()[0]?.message ?? '', /is not filled yet/);
    doctorWith(['--fix'], S);
    hasnt(/▶ gsdt-stack/);
    // the exit status is what the findings make it
    write(path.join(S, 'app.py'), 'print(1)\n');
    const withoutIt = gsdt('doctor', ['--repo', S], { env: baseEnv() });
    hasnt('T093', withoutIt.out);
    assert.equal(withIt.status, withoutIt.status, 'T093 does not change the exit status');
    rmSync(path.join(S, 'app.py'));
  });
  it('no Foundation phase, or it is ticked: gsdt-stack init … approve', () => {
    roadmap(['Catalog']);
    json(S);
    assert.equal(warnings()[0]?.fix, "gsdt-stack init, fill it with the owner (the gsdt-stack skill), then gsdt-stack approve after the owner's yes");
    roadmap(['Foundation', 'Catalog'], true);
    json(S);
    assert.match(warnings()[0]?.fix ?? '', /^gsdt-stack init/);
  });
  it('in the Foundation phase\'s worktree: gsdt-flow-next, and its own file counts', () => {
    roadmap(['Foundation', 'Catalog']);
    rmSync(FILE, { force: true });
    gitOk(S, ['add', '-A']);
    gitOk(S, ['commit', '-qm', 'roadmap']);
    const wt = path.join(WORK, 'stackrepo-phase-1');
    gitOk(S, ['worktree', 'add', '-q', '-b', 'phase-1-foundation', wt]);
    json(wt);
    assert.equal(warnings()[0]?.fix, 'gsdt-flow-next 1 (its stack step asks you first)');
    const parts = '## Parts\n- database: Postgres — SQL\n';
    const h = gsdt('stack', ['status', '--json', '--repo', wt], { env: baseEnv() });
    assert.equal(h.status, 0);
    write(path.join(wt, '.planning', 'STACK-CHOICE.md'), `# Tech stack\n\napproved:\nhash:\n\n${parts}`);
    assert.equal(gsdt('stack', ['approve', '--repo', wt], { env: baseEnv() }).status, 0);
    json(wt);
    assert.deepEqual(warnings(), [], 'approved in the worktree');
    json(S);
    assert.equal(warnings().length, 1, 'the main checkout has no file yet');
    gitOk(S, ['worktree', 'remove', '--force', wt]);
    gitOk(S, ['branch', '-D', 'phase-1-foundation']);
  });
  it('approved: a pass line with --verbose; changed after the yes: T093 in any repo, also with code', () => {
    write(FILE, '# Tech stack\n\napproved:\nhash:\n\n## Parts\n- database: Postgres — SQL\n');
    assert.equal(gsdt('stack', ['approve', '--repo', S], { env: baseEnv() }).status, 0);
    json(S);
    assert.deepEqual(warnings(), []);
    doc(S);
    has('tech stack: .planning/STACK-CHOICE.md approved by the owner');
    write(path.join(S, 'app.py'), 'print(1)\n');
    write(FILE, readFileSync(FILE, 'utf8').replace('Postgres', 'MySQL'));
    json(S);
    assert.deepEqual(warnings(), [{ code: 'T093', message: 'the stack changed after the owner approved it (.planning/STACK-CHOICE.md: the parts no longer match hash:)', fix: "gsdt-stack status, then gsdt-stack approve after the owner's yes" }]);
    rmSync(FILE);
    json(S);
    assert.deepEqual(warnings(), [], 'a repo with code and no file: nothing');
  });
});

describe('Node switching: the nvm note names gsdt-setup --shell, until the ~/.zshrc block is there', () => {
  it('no block: a note with the fix', () => {
    OUT = gsdt('doctor', ['--repo', R], { env: { ...baseEnv(), GSD_SETUP_NVM: 'v24.1.0' } }).out;
    has('installed for Node v24.1.0 only');
    has('gsdt-setup --shell');
  });
  it('the block there: only with --verbose, and no fix to name', () => {
    writeFileSync(path.join(HOME, '.zshrc'), '# >>> gsd-toolkit: Node switching >>>\n# <<< gsd-toolkit: Node switching <<<\n');
    try {
      OUT = gsdt('doctor', ['--repo', R], { env: { ...baseEnv(), GSD_SETUP_NVM: 'v24.1.0' } }).out;
      hasnt('installed for Node v24.1.0');
      OUT = gsdt('doctor', ['--verbose', '--repo', R], { env: { ...baseEnv(), GSD_SETUP_NVM: 'v24.1.0' } }).out;
      has(/installed for Node v24\.1\.0 only.*~\/\.zshrc keeps gsdt-\* working/);
      hasnt('gsdt-setup --shell');
    } finally {
      rmSync(path.join(HOME, '.zshrc'), { force: true });
    }
  });
});

describe("Claude's memory index: over 8 KiB, a note (Claude loads it at every session start)", () => {
  const memDir = (): string => path.join(HOME, '.claude/projects', realpathSync(R).replace(/[^a-zA-Z0-9]/g, '-'), 'memory');
  it('a big MEMORY.md: a note with the fix; a short one: nothing', () => {
    mkdirSync(memDir(), { recursive: true });
    try {
      writeFileSync(path.join(memDir(), 'MEMORY.md'), '- [A memory](a.md) — a line that holds far too much detail for an index\n'.repeat(160));
      doc(R);
      has(/Claude's memory index for this repo \(MEMORY\.md; \/memory in a Claude session opens it\) is 11 KiB \(~2\.9k tokens\) — .*one short line per memory/);
      writeFileSync(path.join(memDir(), 'MEMORY.md'), '- [A memory](a.md) — short\n');
      doc(R);
      hasnt("Claude's memory index");
    } finally {
      rmSync(path.join(HOME, '.claude/projects'), { recursive: true, force: true });
    }
  });
});

describe('sizes, the compact point and the builders\' model (docs/plan-big-phases.md)', () => {
  const S = path.join(WORK, 'sizes');
  const SW = path.join(WORK, 'sizes-worktrees', 'phase-1-one');
  const local = path.join(SW, '.claude', 'settings.local.json');
  it('all is well: no word about it', () => {
    mkrepo(S);
    writeFileSync(path.join(S, '.gitignore'), '.claude/settings.local.json\n');
    gitOk(S, ['add', '-A']);
    gitOk(S, ['commit', '-qm', 'ignore']);
    gitOk(S, ['worktree', 'add', '-q', SW, '-b', 'phase-1-one']);
    write(local, '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"300000"}}\n');
    json(S);
    hasnt('"T037"');
    hasnt('"T063"');
    hasnt('RESEARCH');
  });
  it('a big file of an open phase is named, as a note', () => {
    write(path.join(SW, '.planning', 'phases', '01-one', '01-RESEARCH.md'), 'x'.repeat(70 * 1024));
    doc(S);
    has('phase-1-one: 01-RESEARCH.md is 70 KiB (limit 64)');
    json(S);
    has('"path":"phase-1-one/.planning/phases/01-one/01-RESEARCH.md","kib":70');
    hasnt(/"message":"[^"]*RESEARCH/);
  });
  it('a DESIGN.md that only the worktree has is named too', () => {
    write(path.join(SW, '.planning', 'design', 'DESIGN.md'), 'x'.repeat(90 * 1024));
    doc(S);
    has('phase-1-one: DESIGN.md is 90 KiB (limit 64)');
  });
  it('…the same one in both is named once, also under a low planning_max_kib', () => {
    for (const r of [S, SW]) {
      conf(r, 'base = develop\nplanning_max_kib = 16\n');
      write(path.join(r, '.planning', 'design', 'DESIGN.md'), 'x'.repeat(20 * 1024));
    }
    json(S);
    assert.equal(OUT.split('design/DESIGN.md","kib":20').length - 1, 1, 'once');
    for (const r of [S, SW]) conf(r, 'base = develop\n');
  });
  it('a file of an open phase that is not on the list is named, as a note, and stays', () => {
    const extra = path.join(SW, '.planning', 'phases', '01-one', '01-LAYOUT-DARK.md');
    write(extra, 'x');
    doc(S);
    has('phase-1-one: 01-LAYOUT-DARK.md is not a file the flow reads; its content belongs in 01-LAYOUT.md');
    doc(S);
    has('01-LAYOUT-DARK.md is not a file'); // doctor names it each time and uses up nothing
    assert.ok(existsSync(extra));
    write(path.join(SW, '.gsd.conf'), 'base = develop\nphase_files = LAYOUT-DARK\n');
    doc(S);
    hasnt('LAYOUT-DARK');
    conf(SW, 'base = develop\n');
  });
  it("a worktree's compact point under the project's → T037, with the command", () => {
    write(local, '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"200000"}}\n');
    json(S);
    has(/"warnings":\[[^\]]*"code":"T037","message":"phase-1-one compacts at 200,000 tokens, the project at 300,000/);
    has('gsdt-start -p 1 --no-launch');
  });
  it('…--fix leaves it alone', () => {
    doctorWith(['--fix', '--yes'], S);
    assert.match(readFileSync(local, 'utf8'), /200000/);
  });
  it('a higher one is fine', () => {
    write(local, '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"400000"}}\n');
    json(S);
    hasnt('"T037"');
  });
  it('every builder on Fable → T063; on Opus only a note, that a cheaper builder is not proven; gsd-core is asked, not guessed', () => {
    const X = path.join(WORK, 'costly');
    for (const [model, says] of [['opus', 'note'], ['claude-fable-5-2', 'warns'], ['fable', 'warns'], ['sonnet', ''], ['opusplan', ''], ['claude-opus-5-6[1m]', 'note'], ['inherit', ''], ['', '']] as const) {
      stubExe(X, 'gsd_run', `case "$*" in *resolve-model*gsd-executor*) echo '${model}' ;; *) echo '${IDENT}' ;; esac`, `echo %* | findstr resolve-model >nul && (echo ${model}) || echo ${IDENT}`);
      DPATH = joinPath([X, ...BASEDIRS]);
      json(S);
      if (says === 'warns') has(/"warnings":\[[^\]]*"code":"T063","message":"every builder runs on (claude-)?fable/);
      else hasnt('"T063"');
      if (says === 'note') has(/every builder runs on (claude-)?opus[^"]*not proven/);
      else hasnt('not proven');
      hasnt('Sonnet builds, Opus reviews');
    }
    DPATH = null;
  });
});
