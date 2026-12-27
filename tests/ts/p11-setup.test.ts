// P11: gsdt-setup. The user hook (settings.json bytes + the hook output lines) is checked
// against saved goldens in tests/golden/p11-setup/ (regenerate with UPDATE_GOLDEN=1; review
// the diff); skills, the 0.10.x clean-up, the manifest and the bin dir are checked directly.
// Always a temp HOME / CLAUDE / CODEX / XDG.
// Run: node --test tests/ts/p11-setup.test.ts
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { test, golden, skipFileOnWindows } from './golden.ts';

skipFileOnWindows('POSIX installer parity (symlinked skills and settings, 0.10.x links, colon-separated PATH, exec bits); Windows is covered by tests/node/npm.test.ts and tests/os');
import assert from 'node:assert/strict';
import { fullRunCmd } from '../../src/commands/setup.ts';
import { PKG, tmp, write, subst } from './helpers.ts';

const NODE_DIR = path.dirname(process.execPath);
const BASE_PATH = `${NODE_DIR}:/usr/bin:/bin`;

type World = { root: string; home: string; bin: string; env: Record<string, string> };

/** a throwaway machine: HOME, a bin dir that holds this package's guard, and clean env */
function world(): World {
  const root = tmp();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  mkdirSync(home, { recursive: true });
  mkdirSync(bin, { recursive: true });
  const env: Record<string, string> = {
    HOME: home,
    CODEX_HOME: path.join(home, '.codex'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    GSD_NO_CORE: '1',
    GSD_NO_UPDATE_CHECK: '1',
    PATH: BASE_PATH,
  };
  return { root, home, bin, env };
}
const linkGuard = (bin: string): void => {
  for (const n of ['gsdt-worktree-guard', 'gsdt-rules']) symlinkSync(path.join(PKG, 'bin', n), path.join(bin, n));
};

function setup(w: World, args: string[] = [], extra: Record<string, string> = {}): { out: string; err: string; rc: number } {
  const r = spawnSync('node', [path.join(PKG, 'src', 'launch.mjs'), 'setup', ...args], {
    encoding: 'utf8',
    // the tests run from a checkout, but they test the npm install's behaviour
    env: { GSD_SETUP_MODE: 'npm', ...w.env, ...extra },
  });
  return { out: r.stdout ?? '', err: r.stderr ?? '', rc: r.status ?? -1 };
}
const settingsOf = (w: World): string => path.join(w.home, '.claude', 'settings.json');
const read = (p: string): string | null => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const norm = (s: string, w: World): string => subst(subst(s, w.home, '<H>'), w.bin, '<B>');
const unPrivate = (s: string): string => s.replace(/\/private(?=\/var\/)/g, '');
const hookLines = (s: string): string =>
  s
    .split('\n')
    .filter((l) => /user hook|valid JSON|unexpected shape|not a list|turned off/.test(l))
    .join('\n');

const OLD_HOOKS = JSON.stringify({
  hooks: {
    PreToolUse: [
      { matcher: 'Skill', hooks: [{ type: 'command', command: "[ ! -x '/home/x/.local/bin/gsd-worktree-guard' ] || exec '/home/x/.local/bin/gsd-worktree-guard' --global" }] },
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] },
    ],
    SessionStart: [{ hooks: [{ type: 'command', command: "'/home/x/.local/bin/gsd-rules' --hook" }, { type: 'command', command: 'echo keep' }] }],
  },
});

const CASES: Array<[string, string | null]> = [
  ['missing', null],
  ['empty', ''],
  ['blank', ' \n\t\n'],
  ['object', '{}'],
  ['other settings and hooks', '{"model": "opus", "hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "echo hi"}]}], "Stop": []}}'],
  ['old hooks in ~/.local/bin', OLD_HOOKS],
  ['disableAllHooks', '{"disableAllHooks": true, "x": 1}'],
  ['hooksConfig off', '{"hooksConfig": {"enabled": false}}'],
  ['invalid json', '{"a": '],
  ['array', '[1, 2]'],
  ['hooks null', '{"hooks": null}'],
  ['event not a list', '{"hooks": {"SessionStart": {"x": 1}}}'],
  ['numbers', '{"a": 1.0, "b": 1e5, "c": 12345678901234567890, "d": -0, "e": 0.1, "f": [1.50, 2E-3]}'],
  ['unicode', '{"name": "é ü 日本", "esc": "\\u00e9\\n", "hooks": {}}'],
  ['crlf', '{\r\n  "a": 1\r\n}\r\n'],
  ['bom', '﻿{"a": 1}'],
  ['empty hooks group', '{"hooks": {"PreToolUse": [{"hooks": []}, {"matcher": "x"}]}}'],
];

for (const modeArgs of [[], ['--no-user-hook']]) {
  for (const [name, content] of CASES) {
    test(`user hook: ${name} ${modeArgs.join(' ')}`, () => {
      const a = world();
      const b = world();
      // the same bin path on both sides: it goes into the hook command
      b.bin = a.bin;
      b.home = path.join(b.root, 'home');
      b.env = { ...b.env, HOME: b.home, CODEX_HOME: path.join(b.home, '.codex'), XDG_CONFIG_HOME: path.join(b.home, '.config') };
      for (const w of [a, b]) {
        if (content !== null) write(settingsOf(w), content);
      }
      // new side: the guard must be found in the bin dir (GSD_BIN_DIR names it)
      const r = setup(b, modeArgs, { GSD_BIN_DIR: a.bin });
      assert.equal(r.rc, 0, r.err + r.out);
      golden(unPrivate(`${read(settingsOf(b)) ?? '<missing>'}\n--\n${norm(hookLines(r.out), b)}`));
    });
  }
}

test('user hook: a symlinked settings file keeps its link and mode', () => {
  const ws = [world(), world()];
  const bins = ws[0] as World;
  const results: Array<{ link: string; dot: string | null; mode: number }> = [];
  for (const w of ws) {
    w.bin = bins.bin;
    w.home = path.join(w.root, 'home');
    w.env = { ...w.env, HOME: w.home, CODEX_HOME: path.join(w.home, '.codex'), XDG_CONFIG_HOME: path.join(w.home, '.config') };
    const dot = path.join(w.root, 'dotfiles', 's.json');
    write(dot, '{"keep": 1.0}', 0o640);
    mkdirSync(path.join(w.home, '.claude'), { recursive: true });
    symlinkSync(dot, settingsOf(w));
  }
  const r = setup(ws[1] as World, [], { GSD_BIN_DIR: bins.bin });
  assert.equal(r.rc, 0, r.err);
  for (const w of ws) {
    const dot = path.join(w.root, 'dotfiles', 's.json');
    results.push({
      link: lstatSync(settingsOf(w)).isSymbolicLink() ? 'link' : 'file',
      dot: read(dot),
      mode: statSync(dot).mode & 0o777,
    });
  }
  golden(unPrivate(JSON.stringify(results[1])));
  assert.equal(results[1]?.link, 'link');
  assert.equal(results[1]?.mode, 0o640);
  assert.match(results[1]?.dot ?? '', /"keep": 1.0/);
});

test('user hooks: only our own commands are taken out, by their exact names and forms', () => {
  const theirs = ['~/bin/gsdt-notify-slack --hook', "'/x/bin/my-gsdt-rules' --hook", 'gsdt-notify --hook | tee /tmp/log', "[ ! -x '/x/gsdt-rules-extra' ] || exec '/x/gsdt-rules-extra' --hook", 'echo gsdt-worktree-guard --global', '/x/gsdt-worktree-guard/run --global', "[ ! -x '/x/gsdt-notify' ] || exec '/x/other' --hook", 'gsdt-notify --hook --quiet', 'gsdt-rules --global'];
  const ours = ["[ ! -x '/old/gsdt-notify' ] || exec '/old/gsdt-notify' --hook", "'/old/gsd-rules' --hook", '/old/gsdt-worktree-guard --global', '"C:/old bin/gsdt-notify" --hook', fullRunCmd('/old/bin/gsdt-worktree-guard'),
    // the first form of the count's hook
    `[ ! -x '/old/gsdt-worktree-guard' ] || { p=$(cat); c=\${p#*'"tool_input"'}; c=\${c%%'"tool_response"'*}; case "\${c%%'"error":'*}" in *test*|*' sh '*) printf %s "$p" | '/old/gsdt-worktree-guard' --full-run --global ;; esac; }`];
  for (const [agent, fileOf, event] of [['claude', settingsOf, 'PostToolUse'], ['claude', settingsOf, 'Stop'], ['codex', codexHooksOf, 'Stop']] as const) {
    const w = world(), group = (c: string): object => ({ hooks: [{ type: 'command', command: c }] });
    write(fileOf(w), JSON.stringify({ hooks: { [event]: [...theirs, ...ours].map(group) } }));
    const left = (): string[] => commandsOf(JSON.parse(read(fileOf(w)) ?? '') as CodexFile, event);
    for (let i = 0; i < 2; i++) {
      assert.equal(setup(w, ['--agent', agent], { GSD_BIN_DIR: w.bin }).rc, 0);
      assert.deepEqual(left().slice(0, theirs.length), theirs, `${agent} ${event}`);
      assert.equal(left().length, theirs.length + 1, 'ours once');
    }
    assert.equal(setup(w, ['--agent', agent, '--no-user-hook'], { GSD_BIN_DIR: w.bin }).rc, 0);
    assert.deepEqual(left(), theirs, `${agent} ${event}, taken out`);
  }
});

test('user hook: the bin path with a quote is skipped', () => {
  const w = world();
  const bin = path.join(w.root, "it's");
  mkdirSync(bin);
  const r = setup(w, [], { GSD_BIN_DIR: bin });
  assert.equal(r.rc, 0);
  assert.match(r.out, /user hook skipped: the bin path holds a quote/);
  assert.equal(existsSync(settingsOf(w)), false);
});

// ── the Codex user hooks ─────────────────────────────────────────────────────

const codexHooksOf = (w: World): string => path.join(w.home, '.codex', 'hooks.json');
type CodexFile = { description?: string; hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string; timeout?: number }> }>> };
const commandsOf = (f: CodexFile, event: string): string[] => (f.hooks?.[event] ?? []).flatMap((g) => (g.hooks ?? []).map((h) => h.command ?? ''));

test('codex hooks: written in Codex\'s format, the same bytes every run, the approval line', () => {
  const w = world();
  // GSD_CODEX_HOOKS names the file (CODEX_HOME is the default's folder)
  const file = path.join(w.root, 'elsewhere', 'hooks.json');
  const r = setup(w, ['--agent', 'codex'], { GSD_BIN_DIR: w.bin, GSD_CODEX_HOOKS: file });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(existsSync(codexHooksOf(w)), false, 'GSD_CODEX_HOOKS wins over CODEX_HOME');
  const text = read(file) ?? '';
  const g = (prog: string, flag: string): string => `[ ! -x '${w.bin}/${prog}' ] || exec '${w.bin}/${prog}' ${flag}`;
  const f = JSON.parse(text) as CodexFile;
  assert.deepEqual(Object.keys(f.hooks ?? {}), ['SessionStart', 'UserPromptSubmit', 'Stop', 'PermissionRequest', 'SessionEnd']);
  assert.deepEqual(commandsOf(f, 'SessionStart'), [g('gsdt-rules', '--hook')]);
  assert.deepEqual(commandsOf(f, 'UserPromptSubmit'), [g('gsdt-worktree-guard', '--global'), g('gsdt-notify', '--hook')]);
  for (const e of ['Stop', 'PermissionRequest', 'SessionEnd']) assert.deepEqual(commandsOf(f, e), [g('gsdt-notify', '--hook')], e);
  // no matcher (every source / tool), type command, nothing that changes between releases
  for (const groups of Object.values(f.hooks ?? {})) for (const gr of groups) assert.deepEqual(Object.keys(gr), ['hooks']);
  assert.ok(!text.includes(readFileSync(path.join(PKG, 'VERSION'), 'utf8').trim()), 'no version in a command');
  assert.match(r.out, /✔ codex user hook: \$gsd-new-project only after gsdt-init/);
  assert.match(r.out, /• codex: the hooks wait for a one-time approval — open Codex and type \/hooks\n/);
  // a second run: byte-identical (Codex would ask for the approval again otherwise)
  const r2 = setup(w, [], { GSD_BIN_DIR: w.bin, GSD_CODEX_HOOKS: file });
  assert.equal(r2.rc, 0, r2.err);
  assert.equal(read(file), text);
  // claude only: no Codex file is created
  const c = world();
  assert.equal(setup(c, [], { GSD_BIN_DIR: c.bin }).rc, 0);
  assert.equal(existsSync(codexHooksOf(c)), false);
});

test('codex hooks: foreign hooks and keys kept, ours replaced in place, --no-user-hook removes ours only', () => {
  const w = world();
  const mine = { type: 'command', command: 'echo mine', timeout: 5 };
  write(
    codexHooksOf(w),
    JSON.stringify({
      description: 'my hooks',
      hooks: {
        Stop: [{ hooks: [mine] }],
        PreToolUse: [{ matcher: 'Bash', hooks: [mine] }],
        // an older copy of ours (another bin dir), sharing a group with a foreign hook
        SessionStart: [{ hooks: [{ type: 'command', command: "[ ! -x '/old/bin/gsdt-rules' ] || exec '/old/bin/gsdt-rules' --hook" }, mine] }],
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: "'/old/bin/gsdt-worktree-guard' --global" }] }],
      },
    }, null, 4) + '\n',
  );
  assert.equal(setup(w, ['--agent', 'codex'], { GSD_BIN_DIR: w.bin }).rc, 0);
  const f = JSON.parse(read(codexHooksOf(w)) ?? '') as CodexFile;
  assert.equal(f.description, 'my hooks');
  assert.deepEqual(Object.keys(f.hooks ?? {}), ['Stop', 'PreToolUse', 'SessionStart', 'UserPromptSubmit', 'PermissionRequest', 'SessionEnd']);
  assert.deepEqual((f.hooks?.Stop ?? [])[0], { hooks: [mine] });
  assert.deepEqual(f.hooks?.PreToolUse, [{ matcher: 'Bash', hooks: [mine] }]);
  assert.deepEqual((f.hooks?.SessionStart ?? [])[0], { hooks: [mine] }, 'the foreign hook keeps its group');
  assert.equal(commandsOf(f, 'SessionStart').filter((c) => c.includes('gsdt-rules')).length, 1);
  assert.ok(!(read(codexHooksOf(w)) ?? '').includes('/old/bin'));
  assert.equal(commandsOf(f, 'UserPromptSubmit').filter((c) => c.includes('gsdt-worktree-guard')).length, 1);
  // off: ours go, the user's stay (and the keys)
  const off = setup(w, ['--no-user-hook'], { GSD_BIN_DIR: w.bin });
  assert.match(off.out, /✂ codex user hook removed from /);
  const g = JSON.parse(read(codexHooksOf(w)) ?? '') as CodexFile;
  assert.deepEqual(g, { description: 'my hooks', hooks: { Stop: [{ hooks: [mine] }], PreToolUse: [{ matcher: 'Bash', hooks: [mine] }], SessionStart: [{ hooks: [mine] }] } });
});

test('codex hooks: a file it cannot read is left unchanged, with the ⚠ line', () => {
  for (const [content, want] of [
    ['{"hooks": ', /is not valid JSON; left unchanged \(no codex user hook\)/],
    ['[1]', /has an unexpected shape; left unchanged \(no codex user hook\)/],
    ['{"hooks": []}', /has an unexpected shape; left unchanged \(no codex user hook\)/],
    ['{"hooks": {"Stop": {"x": 1}}}', /hooks\.Stop is not a list; left unchanged \(no codex user hook\)/],
  ] as Array<[string, RegExp]>) {
    const w = world();
    write(codexHooksOf(w), content);
    const r = setup(w, ['--agent', 'codex'], { GSD_BIN_DIR: w.bin });
    assert.equal(r.rc, 0, r.err);
    assert.match(r.out, want, content);
    assert.equal(read(codexHooksOf(w)), content, content);
    assert.ok(!r.out.includes('/hooks\n'), 'no approval line when nothing was written');
  }
});

// ── bin dir ──────────────────────────────────────────────────────────────────

test('bin dir: the first PATH folder holding this package\'s guard', () => {
  const w = world();
  const foreign = path.join(w.root, 'foreign');
  mkdirSync(foreign);
  write(path.join(foreign, 'gsdt-worktree-guard'), '#!/bin/sh\n', 0o755); // not ours
  linkGuard(w.bin);
  const r = setup(w, [], { PATH: `${foreign}:${w.bin}:${BASE_PATH}` });
  assert.equal(r.rc, 0, r.err + r.out);
  const s = read(settingsOf(w)) ?? '';
  assert.ok(s.includes(`'${w.bin}/gsdt-worktree-guard' --global`), s);
  assert.ok(!s.includes(foreign));
  assert.doesNotMatch(r.out, /not on your PATH/);
  assert.match(read(path.join(w.home, '.config', 'gsd', 'setup-manifest')) ?? '', new RegExp(`\nbin\t${w.bin}\n`));
});

test('bin dir: refused when this package\'s guard is not on PATH', () => {
  const w = world();
  const r = setup(w);
  assert.equal(r.rc, 1);
  assert.match(r.err, /gsdt-worktree-guard from this package is not on PATH/);
  assert.equal(existsSync(path.join(w.home, '.claude')), false);
  assert.equal(existsSync(path.join(w.home, '.config')), false);
});

test('bin dir: GSD_BIN_DIR off PATH warns', () => {
  const w = world();
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, new RegExp(`⚠ ${w.bin} is not on your PATH`));
  assert.match(r.out, /Done\. Try:  gsdt-list --help/);
});

// ── arguments ────────────────────────────────────────────────────────────────

test('arguments: gemini and unknown things are refused', () => {
  const w = world();
  const g = setup(w, ['--agent', 'gemini']);
  assert.equal(g.rc, 1);
  assert.equal(g.err, 'Gemini is no longer supported (gsd-core, the new GSD, dropped it); use --agent claude or codex\n');
  assert.match(setup(w, ['--agent', 'x']).err, /^unknown provider: x$/m);
  assert.match(setup(w, ['--agent']).err, /--agent needs a provider/);
  assert.match(setup(w, ['--bogus']).err, /^unknown option: --bogus$/m);
  assert.equal(setup(w, ['--help']).rc, 0);
  assert.match(setup(w, ['-h']).out, /^gsdt-setup/);
});

// ── skills ───────────────────────────────────────────────────────────────────

const shipped = readdirSync(path.join(PKG, 'skills')).filter((n) => existsSync(path.join(PKG, 'skills', n)));
const ver = readFileSync(path.join(PKG, 'VERSION'), 'utf8').split('\n')[0];

test('skills: installed, marked, current the second time', () => {
  const w = world();
  linkGuard(w.bin);
  const r = setup(w, [], { PATH: `${w.bin}:${BASE_PATH}` });
  assert.equal(r.rc, 0, r.err);
  const dir = path.join(w.home, '.claude', 'skills');
  assert.deepEqual(readdirSync(dir).sort(), [...shipped].sort());
  for (const n of shipped) {
    const t = readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8');
    const src = readFileSync(path.join(PKG, 'skills', n, 'SKILL.md'), 'utf8');
    assert.equal(t, `${src}<!-- gsd-toolkit-skill ${ver} -->\n`);
    assert.match(r.out, new RegExp(`✔ claude skill ${n} → ${dir}/${n}`));
  }
  const again = setup(w, [], { PATH: `${w.bin}:${BASE_PATH}` });
  for (const n of shipped) assert.match(again.out, new RegExp(`• claude skill ${n} already current`));
});

test('skills: our old copy is replaced in place, a foreign one is moved to .bak, a retired one goes', () => {
  const w = world();
  const dir = path.join(w.home, '.claude', 'skills');
  const [a, b] = shipped as [string, string];
  // ours, stale
  write(path.join(dir, a, 'SKILL.md'), `old\n<!-- gsd-toolkit-skill 0.0.1 -->\n`);
  // foreign dir at a shipped name
  write(path.join(dir, b, 'SKILL.md'), 'mine\n');
  // ours but no longer shipped; a foreign one stays
  write(path.join(dir, 'gsdt-gone', 'SKILL.md'), `x\n<!-- gsd-toolkit-skill 0.0.1 -->\n`);
  write(path.join(dir, 'other-skill', 'SKILL.md'), 'not ours\n');
  // a dangling link of ours (into a release runtime) is retired too
  mkdirSync(dir, { recursive: true });
  symlinkSync('/nowhere/share/gsd-toolkit/releases/0.9.0/skills/gsdt-dead', path.join(dir, 'gsdt-dead'));
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.equal(readFileSync(path.join(dir, a, 'SKILL.md'), 'utf8').includes('old\n'), false);
  assert.match(r.out, new RegExp(`✔ claude skill ${a} →`));
  assert.equal(readFileSync(path.join(dir, `${b}.bak`, 'SKILL.md'), 'utf8'), 'mine\n');
  assert.match(r.out, new RegExp(`• existing claude skill ${b} preserved at ${dir}/${b}.bak`));
  assert.equal(existsSync(path.join(dir, 'gsdt-gone')), false);
  assert.match(r.out, /✔ claude skill gsdt-gone retired/);
  assert.equal(existsSync(path.join(dir, 'other-skill', 'SKILL.md')), true);
  assert.equal(existsSync(path.join(dir, 'gsdt-dead')) || lstatSync(path.join(dir, 'gsdt-dead'), { throwIfNoEntry: false }) !== undefined, false);
  // a second foreign copy goes to .bak.1
  rmSyncQuiet(path.join(dir, b));
  write(path.join(dir, b, 'SKILL.md'), 'mine again\n');
  setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(readFileSync(path.join(dir, `${b}.bak.1`, 'SKILL.md'), 'utf8'), 'mine again\n');
});
function rmSyncQuiet(p: string): void {
  spawnSync('rm', ['-rf', p]);
}

test('skills: a link into a release runtime is replaced in place (no .bak)', () => {
  const w = world();
  const dir = path.join(w.home, '.claude', 'skills');
  const rt = path.join(w.root, 'share', 'gsd-toolkit', 'releases', '0.10.0');
  const n = shipped[0] as string;
  write(path.join(rt, 'install.sh'), '');
  write(path.join(rt, 'lib', 'common.sh'), '');
  write(path.join(rt, 'skills', n, 'SKILL.md'), 'x\n');
  mkdirSync(dir, { recursive: true });
  symlinkSync(path.join(rt, 'skills', n), path.join(dir, n));
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.equal(lstatSync(path.join(dir, n)).isDirectory(), true);
  assert.equal(existsSync(path.join(dir, `${n}.bak`)), false);
});

test('skills: codex goes to ~/.agents/skills; ours in the old ~/.codex/skills are removed', () => {
  const w = world();
  write(path.join(w.home, '.codex', 'skills', 'gsdt-flow', 'SKILL.md'), 'x\n<!-- gsd-toolkit-skill 0.9.0 -->\n');
  write(path.join(w.home, '.codex', 'skills', 'mine', 'SKILL.md'), 'mine\n');
  const r = setup(w, ['--agent', 'codex'], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.ok(existsSync(path.join(w.home, '.agents', 'skills', 'gsdt-flow', 'SKILL.md')));
  assert.equal(existsSync(path.join(w.home, '.codex', 'skills', 'gsdt-flow')), false);
  assert.ok(existsSync(path.join(w.home, '.codex', 'skills', 'mine', 'SKILL.md')));
  // codex has no user hooks
  assert.equal(existsSync(settingsOf(w)), false);
  assert.equal(existsSync(path.join(w.home, '.claude')), false);
});

test('skills: a skill dir inside the package is refused', () => {
  const w = world();
  const r = setup(w, [], { GSD_BIN_DIR: w.bin, GSD_CLAUDE_SKILL_DIR: path.join(PKG, 'skills') });
  assert.equal(r.rc, 1);
  assert.match(r.err, /unsafe skill destination/);
});

// ── the 0.10.x clean-up ──────────────────────────────────────────────────────

test('0.10.x clean-up: only owned links, the runtime and the manifest go', () => {
  const w = world();
  const oldBin = path.join(w.home, '.local', 'bin');
  const share = path.join(w.home, '.local', 'share', 'gsd-toolkit');
  const rt = path.join(share, 'releases', '0.10.0');
  write(path.join(rt, 'install.sh'), '');
  write(path.join(rt, 'lib', 'common.sh'), '');
  write(path.join(rt, 'bin', 'gsdt-list'), '#!/bin/sh\n', 0o755);
  mkdirSync(oldBin, { recursive: true });
  symlinkSync(path.join(rt, 'bin', 'gsdt-list'), path.join(oldBin, 'gsdt-list'));
  symlinkSync(path.join(rt, 'bin', 'gsdt-list'), path.join(oldBin, 'gsd-start')); // an older name
  // foreign: a link elsewhere, a plain file, a non-toolkit name
  write(path.join(w.root, 'elsewhere', 'gsdt-other'), '#!/bin/sh\n', 0o755);
  symlinkSync(path.join(w.root, 'elsewhere', 'gsdt-other'), path.join(oldBin, 'gsdt-other'));
  write(path.join(oldBin, 'gsdt-file'), 'mine\n');
  symlinkSync(path.join(rt, 'bin', 'gsdt-list'), path.join(oldBin, 'tool')); // not gsd*-named
  write(path.join(oldBin, '.gsd-install-manifest'), 'providers\tclaude,codex\n');
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.equal(lstatSync(path.join(oldBin, 'gsdt-list'), { throwIfNoEntry: false }), undefined);
  assert.equal(lstatSync(path.join(oldBin, 'gsd-start'), { throwIfNoEntry: false }), undefined);
  assert.ok(lstatSync(path.join(oldBin, 'gsdt-other')).isSymbolicLink());
  assert.ok(existsSync(path.join(oldBin, 'gsdt-file')));
  assert.ok(lstatSync(path.join(oldBin, 'tool')).isSymbolicLink()); // still points into the runtime...
  // ...so the runtime stays while a link points into it
  assert.ok(existsSync(share));
  assert.equal(existsSync(path.join(oldBin, '.gsd-install-manifest')), false);
  assert.match(r.out, /✂ gsdt-list removed from /);
  assert.match(r.out, /✂ gsd-start removed from /);
  // the agents came from the old manifest
  assert.match(read(path.join(w.home, '.config', 'gsd', 'setup-manifest')) ?? '', /^providers\tclaude,codex\n/);
  // without the stray link the runtime goes
  rmSyncQuiet(path.join(oldBin, 'tool'));
  const r2 = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r2.rc, 0, r2.err);
  assert.equal(existsSync(share), false);
  assert.match(r2.out, /✂ old release runtime .* removed/);
  assert.ok(lstatSync(path.join(oldBin, 'gsdt-other')).isSymbolicLink());
  assert.ok(existsSync(path.join(oldBin, 'gsdt-file')));
});

test('0.10.x clean-up: a checkout run leaves the install alone and says so', () => {
  const w = world();
  const oldBin = path.join(w.home, '.local', 'bin');
  const share = path.join(w.home, '.local', 'share', 'gsd-toolkit');
  const rt = path.join(share, 'releases', '0.10.0');
  write(path.join(rt, 'install.sh'), '');
  write(path.join(rt, 'lib', 'common.sh'), '');
  write(path.join(rt, 'bin', 'gsdt-list'), '#!/bin/sh\n', 0o755);
  mkdirSync(oldBin, { recursive: true });
  symlinkSync(path.join(rt, 'bin', 'gsdt-list'), path.join(oldBin, 'gsdt-list'));
  write(path.join(oldBin, '.gsd-install-manifest'), 'providers\tclaude\n');
  const r = setup(w, [], { GSD_BIN_DIR: w.bin, GSD_SETUP_MODE: 'checkout' });
  assert.equal(r.rc, 0, r.err);
  assert.ok(lstatSync(path.join(oldBin, 'gsdt-list')).isSymbolicLink());
  assert.ok(existsSync(share));
  assert.ok(existsSync(path.join(oldBin, '.gsd-install-manifest')));
  assert.equal((r.out.match(/a 0\.10\.x install is in .*left in place because this is a checkout run/g) ?? []).length, 1);
  assert.doesNotMatch(r.out, /✂/);
  // no old install: no note
  const w2 = world();
  const r2 = setup(w2, [], { GSD_BIN_DIR: w2.bin, GSD_SETUP_MODE: 'checkout' });
  assert.equal(r2.rc, 0, r2.err);
  assert.doesNotMatch(r2.out, /0\.10\.x install/);
});

test('0.10.x clean-up: a link into this package stays', () => {
  const w = world();
  const oldBin = path.join(w.home, '.local', 'bin');
  mkdirSync(oldBin, { recursive: true });
  symlinkSync(path.join(PKG, 'bin', 'gsdt-list'), path.join(oldBin, 'gsdt-list'));
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.ok(lstatSync(path.join(oldBin, 'gsdt-list')).isSymbolicLink());
});

test('0.10.x clean-up: GSD_OLD_BIN_DIR names the old folder', () => {
  const w = world();
  const oldBin = path.join(w.root, 'oldbin');
  const rt = path.join(w.root, 'share', 'gsd-toolkit', 'releases', '0.10.0');
  write(path.join(rt, 'install.sh'), '');
  write(path.join(rt, 'lib', 'install.sh'), '');
  write(path.join(rt, 'bin', 'gsdt-list'), '', 0o755);
  mkdirSync(oldBin);
  symlinkSync(path.join(rt, 'bin', 'gsdt-list'), path.join(oldBin, 'gsdt-list'));
  const r = setup(w, [], { GSD_BIN_DIR: w.bin, GSD_OLD_BIN_DIR: oldBin });
  assert.equal(r.rc, 0, r.err);
  assert.equal(lstatSync(path.join(oldBin, 'gsdt-list'), { throwIfNoEntry: false }), undefined);
  assert.equal(existsSync(path.join(w.root, 'share', 'gsd-toolkit')), false);
});

// ── the manifest ─────────────────────────────────────────────────────────────

test('manifest: written, reused (agents kept), --no-user-hook removes the hooks and is remembered', () => {
  const w = world();
  const mf = path.join(w.home, '.config', 'gsd', 'setup-manifest');
  const env = { GSD_BIN_DIR: w.bin };
  const r1 = setup(w, ['--agent', 'codex'], env);
  assert.equal(r1.rc, 0, r1.err);
  assert.equal(
    read(mf),
    `providers\tcodex\ncodex_skills\t${path.join(w.home, '.agents', 'skills')}\ncodex_hooks\t${path.join(w.home, '.codex', 'hooks.json')}\nbin\t${w.bin}\n`,
  );
  // a second run: codex is kept; --agent claude is added (the given agents come first, as in install.sh)
  const r2 = setup(w, ['--agent', 'claude'], env);
  assert.equal(r2.rc, 0, r2.err);
  assert.equal(
    read(mf),
    `providers\tclaude,codex\nclaude_skills\t${path.join(w.home, '.claude', 'skills')}\ncodex_skills\t${path.join(w.home, '.agents', 'skills')}\ncodex_hooks\t${path.join(w.home, '.codex', 'hooks.json')}\nbin\t${w.bin}\n`,
  );
  assert.match(read(settingsOf(w)) ?? '', /gsdt-worktree-guard/);
  // third: no args keeps both; then --no-user-hook
  const r3 = setup(w, [], env);
  assert.match(r3.out, /• claude skill .* already current/);
  assert.match(r3.out, /• codex skill .* already current/);
  const r4 = setup(w, ['--no-user-hook'], env);
  assert.equal(r4.rc, 0, r4.err);
  assert.match(r4.out, /✂ claude user hook removed from /);
  assert.match(r4.out, /✂ codex user hook removed from /);
  assert.equal((read(path.join(w.home, '.codex', 'hooks.json')) ?? '').includes('gsdt-'), false);
  assert.equal((read(settingsOf(w)) ?? '').includes('gsdt-'), false);
  assert.match(read(mf) ?? '', /^providers\tclaude,codex\nuser_hook\toff\n/);
  // remembered: a plain run does not put the hooks back
  setup(w, [], env);
  assert.equal((read(settingsOf(w)) ?? '').includes('gsdt-'), false);
});

test('flow mod: added to CLAUDE_CODE_PLUGIN_DIRS, other folders kept, an old copy replaced, removed with --no-user-hook', () => {
  const w = world();
  const env = { GSD_BIN_DIR: w.bin };
  const mod = path.join(PKG, 'mods', 'gsdt-flow-fresh');
  const dirsOf = (): unknown => (JSON.parse(read(settingsOf(w)) ?? '{}') as { env?: Record<string, string> }).env?.CLAUDE_CODE_PLUGIN_DIRS;
  write(settingsOf(w), JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '/a:/old/npm/gsd-toolkit/mods/gsdt-flow-fresh:/b', KEEP: '1' } }, null, 2) + '\n');
  const r1 = setup(w, ['--agent', 'claude'], env);
  assert.equal(r1.rc, 0, r1.err);
  assert.equal(dirsOf(), `/a:/b:${mod}`);
  assert.match(read(settingsOf(w)) ?? '', /"KEEP": "1"/);
  // a second run changes nothing
  const before = read(settingsOf(w));
  setup(w, [], env);
  assert.equal(read(settingsOf(w)), before);
  // --no-user-hook takes ours out and keeps the rest
  setup(w, ['--no-user-hook'], env);
  assert.equal(dirsOf(), '/a:/b');
  // alone in the list: the variable goes
  const w2 = world();
  setup(w2, ['--agent', 'claude'], env);
  assert.equal((JSON.parse(read(settingsOf(w2)) ?? '{}') as { env?: Record<string, string> }).env?.CLAUDE_CODE_PLUGIN_DIRS, mod);
  setup(w2, ['--no-user-hook'], env);
  assert.equal((JSON.parse(read(settingsOf(w2)) ?? '{}') as { env?: unknown }).env, undefined);
});

test('manifest: a recorded skill dir is reused', () => {
  const w = world();
  const dir = path.join(w.root, 'myskills');
  const env = { GSD_BIN_DIR: w.bin };
  setup(w, [], { ...env, GSD_CLAUDE_SKILL_DIR: dir });
  assert.ok(existsSync(path.join(dir, shipped[0] as string, 'SKILL.md')));
  const r = setup(w, [], env);
  assert.match(r.out, new RegExp(`already current`));
  assert.equal(existsSync(path.join(w.home, '.claude', 'skills')), false);
});

test('manifest: a 0.10.x manifest gives the agents only, gemini dropped', () => {
  const w = world();
  const oldBin = path.join(w.home, '.local', 'bin');
  write(path.join(oldBin, '.gsd-install-manifest'), 'providers\tgemini,codex\ngemini_skills\t/x\ncodex_skills\t/y\n');
  const r = setup(w, [], { GSD_BIN_DIR: w.bin });
  assert.equal(r.rc, 0, r.err);
  assert.match(read(path.join(w.home, '.config', 'gsd', 'setup-manifest')) ?? '', /^providers\tcodex\n/);
  assert.ok(existsSync(path.join(w.home, '.agents', 'skills')));
});

// ── gsd-core ─────────────────────────────────────────────────────────────────

test('gsd-core: --no-core and GSD_NO_CORE skip it; otherwise npx is asked (stub)', () => {
  const w = world();
  const stub = path.join(w.root, 'stubs');
  write(path.join(stub, 'npx'), `#!/bin/sh\necho "npx $*" >> "${w.root}/npx.log"\nexit 1\n`, 0o755);
  const env = { GSD_BIN_DIR: w.bin, PATH: `${stub}:${BASE_PATH}` };
  const noEnv = { ...w, env: { ...w.env } };
  delete noEnv.env.GSD_NO_CORE;
  const skipped = setup(noEnv, ['--no-core'], env);
  assert.equal(skipped.rc, 0, skipped.err);
  assert.equal(existsSync(path.join(w.root, 'npx.log')), false);
  const viaEnv = setup(w, [], env);
  assert.equal(viaEnv.rc, 0);
  assert.equal(existsSync(path.join(w.root, 'npx.log')), false);
  const ran = setup(noEnv, [], env);
  assert.equal(ran.rc, 0, ran.err);
  assert.match(read(path.join(w.root, 'npx.log')) ?? '', /gsd-core --claude --global --profile=full/);
  assert.match(ran.out, /gsd-core for claude not installed/);
});

test('help text lists the options', () => {
  const w = world();
  const r = setup(w, ['--help']);
  for (const o of ['--agent', '--all-agents', '--no-user-hook', '--no-core', '--cache-timer[=<min>]', '--no-cache-timer']) assert.ok(r.out.includes(o), o);
});

// ── Node switching (nvm): the ~/.zshrc lines ─────────────────────────────────
// A toolkit installed into an nvm Node folder is gone after `nvm use <other>` or a new default
// Node. With the user's yes, setup writes ~/.config/gsd/nvm.zsh and adds a marked block to
// ~/.zshrc that sources it. GSD_SETUP_NVM=<version> stands for "the package is in nvm's folder".

const zshrc = (w: World): string => path.join(w.home, '.zshrc');
const nvmZsh = (w: World): string => path.join(w.home, '.config', 'gsd', 'nvm.zsh');
const manifest = (w: World): string => read(path.join(w.home, '.config', 'gsd', 'setup-manifest')) ?? '';
const NVM = { GSD_SETUP_NVM: 'v24.1.0' };
const blocks = (s: string): number => s.split('# >>> gsd-toolkit: Node switching >>>').length - 1;

test('Node switching: --shell adds the block once (the rest of ~/.zshrc kept) and records it', () => {
  const w = world();
  linkGuard(w.bin);
  write(zshrc(w), 'export A=1\n');
  const r = setup(w, ['--shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  assert.equal(r.rc, 0, r.err);
  const rc = read(zshrc(w)) ?? '';
  assert.ok(rc.startsWith('export A=1\n'), rc);
  assert.equal(blocks(rc), 1);
  assert.ok(rc.includes(`source "${nvmZsh(w)}"`), rc);
  assert.match(read(nvmZsh(w)) ?? '', /_gsdt_check/);
  assert.match(manifest(w), /\nshell\ton\n/);
  assert.match(r.out, /~\/\.zshrc/);
  const again = setup(w, ['--shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  assert.equal(again.rc, 0, again.err);
  assert.equal(blocks(read(zshrc(w)) ?? ''), 1);
});

test('Node switching: --no-shell takes the block and the file away, the rest kept, and records it', () => {
  const w = world();
  linkGuard(w.bin);
  write(zshrc(w), 'export A=1\n');
  setup(w, ['--shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  appendFileSync(zshrc(w), 'export B=2\n');
  const r = setup(w, ['--no-shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  assert.equal(r.rc, 0, r.err);
  assert.equal(read(zshrc(w)), 'export A=1\nexport B=2\n');
  assert.equal(existsSync(nvmZsh(w)), false);
  assert.match(manifest(w), /\nshell\toff\n/);
  // a later plain run neither asks nor says it again
  const later = setup(w, [], { GSD_BIN_DIR: w.bin, ...NVM, SHELL: '/bin/zsh' });
  assert.doesNotMatch(later.out, /--shell/);
  assert.equal(read(zshrc(w)), 'export A=1\nexport B=2\n');
});

test('Node switching: no terminal → one line naming --shell; nothing written, nothing recorded', () => {
  const w = world();
  linkGuard(w.bin);
  const r = setup(w, [], { GSD_BIN_DIR: w.bin, ...NVM, SHELL: '/bin/zsh' });
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /Node v24\.1\.0 .*nvm.*gsdt-setup --shell/);
  assert.equal(existsSync(zshrc(w)), false);
  assert.doesNotMatch(manifest(w), /\nshell\t/);
});

test('Node switching: not in nvm\'s folder, or not zsh → nothing said', () => {
  const w = world();
  linkGuard(w.bin);
  assert.doesNotMatch(setup(w, [], { GSD_BIN_DIR: w.bin, SHELL: '/bin/zsh' }).out, /--shell/);
  assert.doesNotMatch(setup(w, [], { GSD_BIN_DIR: w.bin, ...NVM, SHELL: '/bin/bash' }).out, /--shell/);
});

test('Node switching: recorded on → the file is refreshed, a block the user took out stays out', () => {
  const w = world();
  linkGuard(w.bin);
  setup(w, ['--shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  writeFileSync(zshrc(w), 'export A=1\n');
  writeFileSync(nvmZsh(w), 'old\n');
  const r = setup(w, [], { GSD_BIN_DIR: w.bin, ...NVM, SHELL: '/bin/zsh' });
  assert.equal(r.rc, 0, r.err);
  assert.match(read(nvmZsh(w)) ?? '', /_gsdt_check/);
  assert.equal(read(zshrc(w)), 'export A=1\n');
});

test('Node switching: the question (Enter = yes, n = no), recorded either way', () => {
  for (const [answer, want] of [['\n', 'on'], ['n\n', 'off']] as const) {
    const w = world();
    linkGuard(w.bin);
    const r = spawnSync('node', [path.join(PKG, 'src', 'launch.mjs'), 'setup'], {
      encoding: 'utf8',
      input: answer,
      env: { GSD_SETUP_MODE: 'npm', ...w.env, GSD_BIN_DIR: w.bin, ...NVM, SHELL: '/bin/zsh', GSD_SHELL_ASK: 'always' },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\[Y\/n\]/);
    assert.match(manifest(w), new RegExp(`\\nshell\\t${want}\\n`));
    assert.equal(blocks(read(zshrc(w)) ?? ''), want === 'on' ? 1 : 0);
  }
});

test('Node switching: the zsh lines warn about a default Node without the toolkit and run gsdt-* with the Node that has it', { skip: spawnSync('zsh', ['-c', 'true']).status !== 0 && 'no zsh' }, () => {
  const w = world();
  linkGuard(w.bin);
  setup(w, ['--shell'], { GSD_BIN_DIR: w.bin, ...NVM });
  const nvmDir = path.join(w.root, 'nvm');
  const v24 = path.join(nvmDir, 'versions', 'node', 'v24.1.0');
  mkdirSync(path.join(v24, 'lib', 'node_modules', 'gsd-toolkit', 'src'), { recursive: true });
  write(path.join(v24, 'bin', 'node'), '#!/bin/sh\necho "node $*"\n', 0o755);
  write(path.join(v24, 'bin', 'gsdt-list'), '#!/bin/sh\n', 0o755);
  mkdirSync(path.join(nvmDir, 'versions', 'node', 'v22.1.0', 'bin'), { recursive: true });
  // a stand-in nvm: the default is v22 (no toolkit), and v22 is in use
  const script = `nvm() { [[ $1 == version ]] && echo v22.1.0; return 0; }
source ${JSON.stringify(nvmZsh(w))}
gsdt-list a 'b c'`;
  const r = spawnSync('zsh', ['-f', '-c', script], { encoding: 'utf8', env: { HOME: w.home, NVM_DIR: nvmDir, PATH: `${path.join(nvmDir, 'versions', 'node', 'v22.1.0', 'bin')}:/usr/bin:/bin` } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /gsd-toolkit is not installed for Node v22\.1\.0/);
  assert.ok(r.stdout.includes(`node ${v24}/lib/node_modules/gsd-toolkit/src/launch.mjs list a b c`), r.stdout);
});

// ── the Codex prompt-cache timer (src/cache-timer.ts) ────────────────────────
// A stub `codex` (a node script) logs its argv and answers `features list`, `mcp get --json`,
// `mcp add` and `mcp remove` from state files in the throwaway dir; the real Codex is never run.

const PROVIDER_MJS = path.join(realpathSync(PKG), 'mods', 'codex-cache-timer', 'provider.mjs');
const FEATURE_ON = 'tui_extensions_statusline                stable             true\nother_feature   beta   false\n';

type Codex = { dir: string; log: string; reg: string; features: string; addFails: string };

/** a stub codex in its own PATH folder; features = the `features list` text */
function stubCodex(w: World, features = FEATURE_ON): Codex {
  const dir = path.join(w.root, 'codex-bin');
  const st = path.join(w.root, 'codex-state');
  mkdirSync(st, { recursive: true });
  const c: Codex = { dir, log: path.join(st, 'log'), reg: path.join(st, 'registered.json'), features: path.join(st, 'features'), addFails: path.join(st, 'add-fails') };
  writeFileSync(c.features, features);
  write(
    path.join(dir, 'codex'),
    `#!${process.execPath}
const fs = require('node:fs');
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(c.log)}, a.join(' ') + '\\n');
const s = a.join(' ');
if (s === 'features list') { process.stdout.write(fs.readFileSync(${JSON.stringify(c.features)}, 'utf8')); process.exit(0); }
if (s === 'features enable tui_extensions_statusline') process.exit(0);
if (s === 'mcp get gsdt-cache-timer --json') {
  if (!fs.existsSync(${JSON.stringify(c.reg)})) { console.log("Error: No MCP server named 'gsdt-cache-timer' found."); process.exit(1); }
  process.stdout.write(fs.readFileSync(${JSON.stringify(c.reg)}, 'utf8')); process.exit(0);
}
if (a[0] === 'mcp' && a[1] === 'add' && a[2] === 'gsdt-cache-timer' && a[3] === '--') {
  if (fs.existsSync(${JSON.stringify(c.addFails)})) { console.error('Error: could not write config.toml'); process.exit(1); }
  fs.writeFileSync(${JSON.stringify(c.reg)}, JSON.stringify({ name: 'gsdt-cache-timer', enabled: true, transport: { type: 'stdio', command: a[4], args: a.slice(5), env: null } }));
  console.log("Added global MCP server 'gsdt-cache-timer'."); process.exit(0);
}
if (s === 'mcp remove gsdt-cache-timer') { fs.rmSync(${JSON.stringify(c.reg)}, { force: true }); process.exit(0); }
console.error('stub codex: unexpected ' + s); process.exit(2);
`,
    0o755,
  );
  return c;
}
const codexLog = (c: Codex): string => read(c.log) ?? '';
const ctEnv = (w: World, c: Codex | null): Record<string, string> => ({ GSD_BIN_DIR: w.bin, PATH: c === null ? BASE_PATH : `${c.dir}:${BASE_PATH}` });
const ctLines = (s: string): string[] => s.split('\n').filter((l) => /cache timer|cache-timer|prompt-cache/.test(l));

test('cache timer: --cache-timer registers the package\'s provider with this node, no minutes for 30, and records it', () => {
  const w = world();
  const c = stubCodex(w);
  const r = setup(w, ['--agent', 'codex', '--cache-timer'], ctEnv(w, c));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(codexLog(c), new RegExp(`^mcp add gsdt-cache-timer -- ${process.execPath} ${PROVIDER_MJS}$`, 'm'));
  assert.deepEqual(ctLines(r.out), ['✔ codex cache timer: registered (30 min) — in Codex: /statusline → Choose a status line provider → Prompt cache timer']);
  assert.match(manifest(w), /\ncache_timer\t30\n/);
  // the footer choice is the user's: setup never writes config.toml itself
  assert.equal(existsSync(path.join(w.home, '.codex', 'config.toml')), false);
  // a plain run with the registration current: no add, no line
  writeFileSync(c.log, '');
  const again = setup(w, [], ctEnv(w, c));
  assert.equal(again.rc, 0, again.err);
  assert.doesNotMatch(codexLog(c), /mcp add/);
  assert.deepEqual(ctLines(again.out), []);
  assert.match(manifest(w), /\ncache_timer\t30\n/);
});

test('cache timer: --cache-timer=45 passes the minutes and records them; a changed path is registered again', () => {
  const w = world();
  const c = stubCodex(w);
  const r = setup(w, ['--agent', 'codex', '--cache-timer=45'], ctEnv(w, c));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(codexLog(c), new RegExp(`^mcp add gsdt-cache-timer -- ${process.execPath} ${PROVIDER_MJS} 45$`, 'm'));
  assert.match(r.out, /✔ codex cache timer: registered \(45 min\)/);
  assert.match(manifest(w), /\ncache_timer\t45\n/);
  // Codex now names another copy (an older Node under nvm): the next plain run fixes it
  writeFileSync(c.reg, JSON.stringify({ name: 'gsdt-cache-timer', transport: { type: 'stdio', command: '/old/node', args: ['/old/provider.mjs', '45'] } }));
  writeFileSync(c.log, '');
  const again = setup(w, [], ctEnv(w, c));
  assert.equal(again.rc, 0, again.err);
  assert.match(codexLog(c), new RegExp(`^mcp add gsdt-cache-timer -- ${process.execPath} ${PROVIDER_MJS} 45$`, 'm'));
  assert.match(again.out, /✔ codex cache timer: registered \(45 min\)/);
});

test('cache timer: the footer feature off is turned on; missing = too old, nothing registered, the wish kept', () => {
  const w = world();
  const c = stubCodex(w, 'tui_extensions_statusline   experimental   false\n');
  const r = setup(w, ['--agent', 'codex', '--cache-timer'], ctEnv(w, c));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(codexLog(c), /^features enable tui_extensions_statusline$/m);
  assert.match(codexLog(c), /^mcp add /m);

  const o = world();
  const old = stubCodex(o, 'other_feature   beta   true\n');
  const r2 = setup(o, ['--agent', 'codex', '--cache-timer'], ctEnv(o, old));
  assert.equal(r2.rc, 0, r2.err + r2.out);
  assert.doesNotMatch(codexLog(old), /mcp add|features enable/);
  assert.deepEqual(ctLines(r2.out), ['⚠ codex cache timer not registered: this Codex is too old for footer providers — update Codex, then run gsdt-setup --cache-timer again']);
  assert.match(manifest(o), /\ncache_timer\t30\n/);
});

test('cache timer: no codex on PATH, or `mcp add` fails → ⚠, the wish kept, exit 0', () => {
  const w = world();
  const r = setup(w, ['--agent', 'codex', '--cache-timer'], ctEnv(w, null));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(ctLines(r.out), ['⚠ codex cache timer not registered: Codex is not on PATH — run gsdt-setup --cache-timer again once it is']);
  assert.match(manifest(w), /\ncache_timer\t30\n/);

  const f = world();
  const c = stubCodex(f);
  writeFileSync(c.addFails, '');
  const r2 = setup(f, ['--agent', 'codex', '--cache-timer'], ctEnv(f, c));
  assert.equal(r2.rc, 0, r2.err + r2.out);
  assert.deepEqual(ctLines(r2.out), ['⚠ codex cache timer not registered: codex mcp add failed: Error: could not write config.toml']);
  assert.match(manifest(f), /\ncache_timer\t30\n/);
});

test('cache timer: --no-cache-timer removes ours and is remembered; later runs run no codex command for it', () => {
  const w = world();
  const c = stubCodex(w);
  assert.equal(setup(w, ['--agent', 'codex', '--cache-timer'], ctEnv(w, c)).rc, 0);
  const off = setup(w, ['--no-cache-timer'], ctEnv(w, c));
  assert.equal(off.rc, 0, off.err + off.out);
  assert.match(codexLog(c), /^mcp remove gsdt-cache-timer$/m);
  assert.deepEqual(ctLines(off.out), ['• codex cache timer removed — pick your footer again in Codex with /statusline']);
  assert.match(manifest(w), /\ncache_timer\toff\n/);
  assert.doesNotMatch(codexLog(c), /features (enable|disable)/);
  writeFileSync(c.log, '');
  const later = setup(w, [], ctEnv(w, c));
  assert.equal(later.rc, 0, later.err);
  assert.equal(codexLog(c), '');
  assert.deepEqual(ctLines(later.out), []);
  assert.match(manifest(w), /\ncache_timer\toff\n/);
});

test('cache timer: refused without Codex, and for minutes outside 1..1440', () => {
  const w = world();
  const c = stubCodex(w);
  const r = setup(w, ['--agent', 'claude', '--cache-timer'], ctEnv(w, c));
  assert.equal(r.rc, 1);
  assert.match(r.err, /the cache timer is for Codex: add --agent codex/);
  assert.equal(codexLog(c), '');
  for (const v of ['0', 'abc', '1441', '', '1.5']) {
    const b = setup(w, ['--agent', 'codex', `--cache-timer=${v}`], ctEnv(w, c));
    assert.equal(b.rc, 1, v);
    assert.match(b.err, /--cache-timer: the minutes must be a whole number from 1 to 1440/, v);
  }
  assert.equal(codexLog(c), '');
  // --no-cache-timer never fails for want of Codex
  assert.equal(setup(w, ['--agent', 'claude', '--no-cache-timer'], ctEnv(w, c)).rc, 0);
});

test('cache timer: nothing recorded → one hint line with Codex, none without; no codex command runs', () => {
  const w = world();
  const c = stubCodex(w);
  const r = setup(w, ['--agent', 'codex'], ctEnv(w, c));
  assert.equal(r.rc, 0, r.err);
  assert.deepEqual(ctLines(r.out), ['• Codex: a prompt-cache countdown in the footer — gsdt-setup --cache-timer']);
  assert.equal(codexLog(c), '');
  assert.doesNotMatch(manifest(w), /cache_timer/);
  const cl = world();
  const c2 = stubCodex(cl);
  const r2 = setup(cl, [], ctEnv(cl, c2));
  assert.equal(r2.rc, 0, r2.err);
  assert.deepEqual(ctLines(r2.out), []);
  assert.equal(codexLog(c2), '');
});
