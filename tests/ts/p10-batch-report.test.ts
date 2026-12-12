// gsdt-batch-report (src/batch-report.ts, behind bin/gsdt-batch-report) against saved goldens in
// tests/golden/p10-batch-report/. It reads transcript folders: the generator tests/fixtures/batch-gen.py,
// plus folders made here (floats/bools in usage, timestamps in odd spellings, a non-ASCII session id,
// ties for "%.1f", /clear, next-batch and done-line endings, unlinked helpers, odd agent names).
// Golden per call: args, exit code, stdout, stderr. Normalized: the temp dir (<W>) and every date,
// time and epoch (the fixtures are made relative to now).
// Run: node --test tests/ts/p10-batch-report.test.ts
// Regenerate: UPDATE_GOLDEN=1 node --test tests/ts/p10-batch-report.test.ts; review the diff of
// tests/golden/p10-batch-report/ by hand before committing.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, golden } from './golden.ts';
import { PKG, LOCALE_ENV, subst } from './helpers.ts';

const W = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsd-p10-')));
process.on('exit', () => rmSync(W, { recursive: true, force: true }));

const BINS = { neu: path.join(PKG, 'bin', 'gsdt-batch-report') };

type R = { out: string; err: string; rc: number };
function run(bin: string, args: string[], o: { cwd?: string; env?: Record<string, string> } = {}): R {
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', HOME: path.join(W, 'home'), TZ: 'UTC', ...LOCALE_ENV, ...o.env };
  const r = spawnSync('bash', [bin, ...args], { cwd: o.cwd ?? W, encoding: 'utf8', env });
  return { out: r.stdout ?? '', err: r.stderr ?? '', rc: r.status ?? 1 };
}
// machine- and run-specific text: the temp dir, and every date/time (the fixtures are made relative to now)
const NORM = (t: string): string =>
  subst(t.split(W.replace(/[^A-Za-z0-9]/g, '-')).join('<W-MANGLED>').split(realpathSync.native(W).replace(/[^A-Za-z0-9]/g, '-')).join('<W-MANGLED>'), W, '<W>')
    .replace(/l{30,}/g, '<LONG>') // the long-name fixture: its truncation point depends on the length of W
    .replace(/\b\d{4}-\d\d-\d\d \d\d:\d\d\b/g, '<DT>')
    .replace(/→ \d\d:\d\d\b/g, '→ <TM>')
    .replace(/\b1[5-9]\d{8}(\.\d+)?\b/g, '<EPOCH>');
const text = (r: R, args: string[]): string => `### ${args.join(' ')}\nrc=${r.rc}\n--- stdout\n${r.out}\n--- stderr\n${r.err}`;
/** run the command, golden its result */
function same(args: string[], o: { cwd?: string; env?: Record<string, string> } = {}): R {
  const b = run(BINS.neu, args, o);
  golden(NORM(text(b, args)));
  return b;
}

// ── the generator (tests/fixtures/batch-gen.py) ─────────────────────────────
const P = path.join(W, 'proj');
mkdirSync(P, { recursive: true });
const pyGen = [['python3'], ['python'], ['py', '-3']]
  .map(([c, ...a]) => spawnSync(c, [...a, path.join(PKG, 'tests/fixtures/batch-gen.py'), P]))
  .find((r) => r.status === 0);
assert.ok(pyGen, 'python generator ran');

// ── folders made here ───────────────────────────────────────────────────────
const NOW = Math.floor(Date.now() / 1000);
const SECRET = 'MARKER-TEXT-31337';
const iso = (t: number, f = '.000Z'): string => new Date(t * 1000).toISOString().replace(/\.\d+Z$/, f);
type Line = Record<string, unknown>;
const usage = (fresh: unknown, cw: unknown, cr: unknown, out: unknown, extra: Line = {}): Line => ({
  input_tokens: fresh, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out, ...extra,
});
const asst = (ts: string | undefined, id: string, u: unknown, tools: Array<[string, string, Line]> = [], text?: string, model: string | undefined = 'claude-opus-5-5'): Line => {
  const c: Line[] = [];
  if (text) c.push({ type: 'text', text });
  for (const [name, tid, input] of tools) c.push({ type: 'tool_use', id: tid, name, input });
  const o: Line = { type: 'assistant', message: { id, role: 'assistant', content: c, usage: u, ...(model ? { model } : {}) } };
  if (ts !== undefined) o.timestamp = ts;
  return o;
};
const human = (ts: string, text: string): Line => ({ type: 'user', timestamp: ts, origin: { kind: 'human' }, message: { role: 'user', content: text } });
const cmd = (ts: string, name: string, args = ''): Line => ({ type: 'user', timestamp: ts, message: { role: 'user', content: `<command-name>/${name}</command-name>\n<command-args>${args}</command-args>` } });
const result = (ts: string, tid: string, agent?: string): Line => ({
  type: 'user', timestamp: ts, toolUseResult: { status: 'ok', ...(agent ? { agentId: agent } : {}) },
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid, content: 'x' }] },
});
const spawn = (tid: string, atype: unknown, desc: string): [string, string, Line] => ['Agent', tid, { subagent_type: atype, description: desc, prompt: SECRET }];
function writeSession(dir: string, id: string, lines: Array<Line | string>, helpers: Record<string, { meta?: Line | string; lines: Line[] }> = {}): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${id}.jsonl`), lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  for (const [aid, h] of Object.entries(helpers)) {
    const sd = path.join(dir, id, 'subagents');
    mkdirSync(sd, { recursive: true });
    writeFileSync(path.join(sd, `agent-${aid}.jsonl`), h.lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    if (h.meta !== undefined) writeFileSync(path.join(sd, `agent-${aid}.meta.json`), typeof h.meta === 'string' ? h.meta : JSON.stringify(h.meta));
  }
}

const ODD = path.join(W, 'odd');
{
  const t = (m: number): string => iso(NOW - 5 * 86400 + 60 * m);
  // Ties for "%.1f" (1250 → 1.2k, 1350 → 1.4k, 2500), floats and bools are counted like the old python did,
  // a done line with real/tiny, timestamps in other spellings, a helper nobody linked.
  writeSession(ODD, 'ünï-0001-session', [
    human(t(0), `earlier ${SECRET}`),
    cmd(t(1), 'gsdt-batch', SECRET),
    asst(iso(NOW - 5 * 86400 + 120, '.123456Z'), 'm1', usage(1250, 1350, 2500, 1250, { cache_creation: { ephemeral_1h_input_tokens: 100, ephemeral_5m_input_tokens: 1250 } })),
    asst(`${iso(NOW - 5 * 86400 + 180, '')}+02:00`, 'm2', usage(5.0, true, -3, null), [spawn('tu1', 'gsd-planner', 'Plan 261109-aa1: x'), spawn('tu2', 'gsd-executor', 'Exec 261109-aa1: x'), spawn('tu3', 'Explore', 'nobody')]),
    result(t(4), 'tu1', 'h1'),
    result(t(4), 'tu2', 'h2'),
    asst(iso(NOW - 5 * 86400 + 300, '.1Z'), 'm3', usage(10, 20, 30, 40), [], `gsdt-batch: done items=7 real=5 tiny=2 ${SECRET}`),
    asst(iso(NOW - 5 * 86400 + 360, ''), 'm4', usage(1, 1, 1, 1)),
  ], {
    h1: { meta: { agentType: 'gsd-planner\n', model: 'opus', toolUseId: 'tu1' }, lines: [asst(t(3), 'ma', usage(100, 200, 300, 400), [['Bash', 'b1', {}]])] },
    h2: { meta: '{broken', lines: [asst(t(3), 'mb', usage(1, 2, 3, 4), [], undefined, '<synthetic>')] },
  });
  // /clear, next batch, QUICK BATCH COMPLETE, a nested helper, an item count from quick ids, a quick-batch run inside gsdt-batch.
  writeSession(ODD, 'bbbb-2', [
    cmd(t(0), 'gsd-quick-batch'),
    asst(t(1), 'q1', usage(1, 2, 3, 4), [spawn('p1', 'gsd-planner', 'Plan 261109-zz1: a'), spawn('p2', 'gsd-planner', 'Plan 261109-zz2: b')]),
    result(t(2), 'p1', 'n1'),
    result(t(2), 'p2', 'n2'),
    cmd(t(5), 'clear'),
    asst(t(6), 'q2', usage(50, 50, 50, 50)),
    { type: 'assistant', timestamp: t(7), message: { id: 'sk', content: [{ type: 'tool_use', id: 'sk1', name: 'Skill', input: { skill: 'gsd-core:gsd-quick-batch' } }], usage: usage(1, 1, 1, 1), model: 'claude-fable-5' } },
    asst(t(8), 'q3', usage(3, 3, 3, 3), [], 'GSD ► QUICK BATCH COMPLETE'),
    cmd(t(9), 'gsdt-batch'),
    cmd(t(10), 'gsd-quick-batch'),
    asst(t(11), 'q4', usage(7, 7, 7, 7), [spawn('p9', 'gsd-executor', 'Exec 261109-yy1: a')]),
    result(t(12), 'p9', 'n9'),
    asst('not a time', 'q5', usage(1, 1, 1, 1)),
    asst(undefined, 'q6', usage(1, 1, 1, 1)),
    cmd(t(13), 'gsdt-batch'),
  ], {
    n1: { meta: { agentType: 'gsd-planner', toolUseId: 'p1' }, lines: [asst(t(3), 'nm1', usage(10, 10, 10, 10), [spawn('inner', 'general-purpose', 'inner job')], undefined, 'gpt-weird'), result(t(3), 'inner', 'n3')] },
    n3: { meta: { agentType: 'general-purpose', model: 'haiku', toolUseId: 'inner' }, lines: [asst(t(4), 'nm3', usage(1, 1, 1, 1), [], undefined, undefined)] },
    n2: { meta: { agentType: 'gsd-planner', toolUseId: 'p2' }, lines: [] },
    n9: { meta: { toolUseId: 'p9', description: 'Exec 261109-yy2: a' }, lines: [asst(t(12), 'nm9', usage(2, 2, 2, 2))] },
  });
}
const EMPTY = path.join(W, 'empty');
mkdirSync(EMPTY);
writeFileSync(path.join(EMPTY, 'x.jsonl'), '');
const TZ_NY = { TZ: 'America/New_York' };

test('--help and every usage error', () => {
  const h = same(['--help']);
  assert.match(h.out, /^\n?gsdt-batch-report — /);
  same(['-h']);
  same(['--last']);
  same(['--days']);
  same(['--items']);
  same(['--last', 'x']);
  same(['--days', '1.5']);
  same(['--items', '-1']);
  same(['--last', '']);
  same(['--last', '2', '--days', '3']);
  same(['--days', '2', '--session', 'aa']);
  same(['--session', 'aa', '--last', '2']);
  same(['--session']);
  same(['--session', 'a_b']);
  same(['--session', '']);
  same(['--baseline']);
  same(['--baseline', path.join(W, 'nope.json')]);
  same(['--repo']);
  same(['--dir']);
  same(['--provider']);
  same(['--bogus']);
  same(['stray']);
  same(['--last', '1', '--help']);
  same(['--bogus', '--help']);
});

test('providers', () => {
  same(['--provider', 'codex']);
  same(['--provider', 'custom', '--dir', P]);
  same(['--provider', 'gemini']);
  same(['--provider', 'gemini', '--dir', P]);
  same(['--provider', 'nope']);
  same(['--provider', 'claude', '--dir', P]);
  same(['--provider', 'Claude', '--dir', P]);
});

test('folders: missing, empty, no batch', () => {
  const m = same(['--dir', path.join(W, 'nowhere')]);
  assert.match(m.out, /looked in /);
  same(['--dir', EMPTY]);
  same(['--dir', EMPTY, '--json']);
  same(['--dir', EMPTY, '--items', '3']);
  const nb = path.join(W, 'nobatch');
  writeSession(nb, 'cccc', [human(iso(NOW), 'hello'), asst(iso(NOW), 'a', usage(1, 1, 1, 1))]);
  same(['--dir', nb]);
  same(['--dir', nb, '--json']);
});

test('the generated fixture: text, json, selection', () => {
  const base = ['--dir', P];
  same(base);
  same([...base, '--json']);
  for (const n of ['1', '2', '3', '9', '0']) {
    same([...base, '--last', n]);
    same([...base, '--last', n, '--json']);
  }
  for (const d of ['0', '1', '3', '30']) {
    same([...base, '--days', d]);
    same([...base, '--days', d, '--json']);
  }
  same([...base, '--session', 'aaaa']);
  same([...base, '--session', 'aaaa1111-0000-4000-8000-000000000001', '--json']);
  same([...base, '--session', 'cccc', '--json']);
  same([...base, '--session', 'bbbb']);
  same([...base, '--session', 'zzzz']);
  same([...base, '--last', '9', '--items', '4']);
  same([...base, '--last', '9', '--items', '0']);
  same([...base, '--last', '9', '--items', '0', '--json']);
  same([...base, '--last', '9', '--items', '7', '--json']);
  same([...base, '--last', '9'], { env: TZ_NY });
  same([...base, '--last', '9', '--json'], { env: TZ_NY });
  same([...base, '--last', '9'], { env: { TZ: 'Asia/Kolkata' } });
});

test('baseline: a saved report, the built-in numbers, unreadable files', () => {
  const saved = run(BINS.neu, ['--dir', P, '--last', '9', '--json']).out;
  const f = path.join(W, 'saved.json');
  writeFileSync(f, saved);
  const t = same(['--dir', P, '--last', '9', '--baseline', f]);
  assert.match(t.out, /from a saved report/);
  same(['--dir', P, '--last', '1', '--baseline', f]);
  same(['--dir', P, '--last', '9', '--baseline', f, '--items', '3']);
  same(['--dir', P, '--last', '9', '--baseline', f, '--json']);
  const put = (name: string, body: string | Buffer): string => {
    const p = path.join(W, name);
    writeFileSync(p, body);
    return p;
  };
  for (const [name, body] of Object.entries({
    'b-empty.json': '',
    'b-bad.json': '{nope',
    'b-list.json': '[]',
    'b-nocombined.json': '{}',
    'b-noroles.json': '{"combined":{"items":2,"batches":1}}',
    'b-emptyroles.json': '{"combined":{"items":2,"batches":1,"roles":[]}}',
    'b-emptystr.json': '{"combined":{"items":2,"batches":1,"roles":""}}',
    'b-emptydict.json': '{"combined":{"items":2,"batches":1,"roles":{}}}',
    'b-dictroles.json': '{"combined":{"items":2,"batches":1,"roles":{"a":1}}}',
    'b-strroles.json': '{"combined":{"items":2,"batches":1,"roles":"ab"}}',
    'b-roles.json': '{"combined":{"items":"4","batches":1.9,"roles":[{"role":"gsd-planner","input":"1_000"},{"role":"gsd-planner","input":2.9},{"role":"x y","input":5},{"role":"coordinator","input":true}]}}',
    'b-zero.json': '{"combined":{"items":0,"batches":0,"roles":[{"role":"gsd-planner","input":5}]}}',
    'b-badinput.json': '{"combined":{"items":2,"batches":1,"roles":[{"role":"gsd-planner","input":null}]}}',
    'b-norole.json': '{"combined":{"items":2,"batches":1,"roles":[{"input":3}]}}',
    'b-nonint.json': '{"combined":{"items":"x","batches":1,"roles":[]}}',
    'b-big.json': '{"combined":{"items":3,"batches":2,"roles":[{"role":"gsd-executor","input":123456789012},{"role":"general-purpose","input":1}]}}',
  })) {
    same(['--dir', P, '--last', '9', '--baseline', put(name, body)]);
  }
  same(['--dir', P, '--last', '9', '--baseline', put('b-badutf.json', Buffer.from([0x7b, 0xff, 0x7d]))]);
  same(['--dir', P, '--last', '9', '--baseline', put('b-bom.json', '﻿{"combined":{"items":1,"batches":1,"roles":[]}}')]);
  same(['--dir', P, '--baseline', W]);
  // no batch found: the baseline is never read
  same(['--dir', EMPTY, '--baseline', put('b-bad2.json', '{')]);
});

test('odd transcripts: floats and bools, odd timestamps, ties, nesting, endings', () => {
  for (const extra of [[], ['--json'], ['--last', '9'], ['--last', '9', '--json'], ['--days', '30'], ['--days', '30', '--json'], ['--last', '9', '--items', '2']]) {
    same(['--dir', ODD, ...extra]);
    same(['--dir', ODD, ...extra], { env: TZ_NY });
  }
  // (--session with a non-ASCII id is not compared: bash's [!A-Za-z0-9-] glob is locale-dependent, the TS check is ASCII-only)
  assert.equal(run(BINS.neu, ['--dir', ODD, '--session', 'ünï']).rc, 64);
  same(['--dir', ODD, '--session', 'bbbb', '--last', '1']);
  same(['--dir', ODD, '--session', 'bbbb', '--json']);
  same(['--dir', ODD, '--last', '1', '--json']);
  same(['--dir', ODD, '--last', '2', '--json']);
});

test('SETTLED end, busy helper, later-finishing helper, wide timestamps', () => {
  const D = path.join(W, 'settled');
  const t = (m: number): string => iso(NOW - 3 * 3600 + 60 * m);
  writeSession(D, 's-1', [
    cmd(t(0), 'gsd-quick-batch'),
    asst(t(1), 'a1', usage(1, 1, 1, 1), [spawn('p1', 'gsd-planner', 'Plan 261109-aa1: x'), spawn('p2', 'gsd-planner', 'Plan 261109-aa2: x')]),
    result(t(1), 'p1', 'x1'),
    result(t(1), 'p2', 'x2'),
    human(t(5), 'wait, no executor yet'),
    asst(t(6), 'a2', usage(1, 1, 1, 1), [spawn('e1', 'gsd-executor', 'Exec 261109-aa1: x'), spawn('e2', 'gsd-executor', 'Exec 261109-aa2: x')]),
    result(t(6), 'e1', 'x3'),
    result(t(6), 'e2', 'x4'),
    human(t(8), 'a helper is still working'),
    asst(t(9), 'a3', usage(2, 2, 2, 2)),
    human(t(30), 'now it is settled'),
    asst(t(31), 'a4', usage(100, 100, 100, 100)),
  ], {
    x1: { meta: { agentType: 'gsd-planner', toolUseId: 'p1' }, lines: [asst(t(2), 'h1', usage(1, 1, 1, 1))] },
    x2: { meta: { agentType: 'gsd-planner', toolUseId: 'p2' }, lines: [asst(t(2), 'h2', usage(1, 1, 1, 1))] },
    x3: { meta: { agentType: 'gsd-executor', toolUseId: 'e1' }, lines: [asst(t(7), 'h3', usage(1, 1, 1, 1))] },
    x4: { meta: { agentType: 'gsd-executor', toolUseId: 'e2' }, lines: [asst(t(15), 'h4', usage(1, 1, 1, 1))] },
  });
  for (const extra of [[], ['--json']]) same(['--dir', D, ...extra]);
});

test('a numbers table with big values (G, M, k, round-half-even)', () => {
  const D = path.join(W, 'big');
  const t = (m: number): string => iso(NOW - 3600 + 60 * m);
  const lines: Line[] = [cmd(t(0), 'gsdt-batch')];
  const vals = [999, 1000, 1049, 1050, 1150, 99949, 99950, 100500, 999999, 12345678, 123456789, 2500000000, 1250000000, 99.5];
  vals.forEach((v, i) => lines.push(asst(t(i + 1), `m${i}`, usage(v, Math.round(v / 2), v * 3, v, { cache_creation: { ephemeral_1h_input_tokens: Math.round(v / 4) } }), [['Bash', `b${i}`, {}]])));
  lines.push(asst(t(20), 'done', usage(0, 0, 0, 0), [], 'gsdt-batch: done items=0'));
  writeSession(D, 'big-1', lines);
  for (const extra of [[], ['--json'], ['--items', '3'], ['--items', '7', '--json'], ['--items', '1']]) same(['--dir', D, ...extra]);
});

test('no transcript text reaches the output', () => {
  for (const d of [P, ODD]) {
    for (const args of [[], ['--json'], ['--last', '9'], ['--last', '9', '--json']]) {
      const r = run(BINS.neu, ['--dir', d, ...args]);
      assert.ok(!r.out.includes(SECRET) && !r.err.includes(SECRET) && !r.out.includes('SECRET-TEXT-42'));
    }
  }
});

test('--repo, --dir, CLAUDE_CONFIG_DIR, the projdir rule', () => {
  const R = path.join(W, 'my repo.x');
  mkdirSync(R);
  spawnSync('git', ['init', '-q', R]);
  const H = path.join(W, 'claudehome');
  mkdirSync(path.join(H, 'projects'), { recursive: true });
  const name = (p: string): string => p.replace(/[^A-Za-z0-9]/gu, '-');
  // Windows: the product sees the long-name spelling of R (RUNNER~1 -> runneradmin) and links need `junction`
  for (const spelling of new Set([R, realpathSync.native(R)])) {
    symlinkSync(P, path.join(H, 'projects', name(spelling)), process.platform === 'win32' ? 'junction' : undefined);
  }
  const env = { CLAUDE_CONFIG_DIR: H };
  same(['--last', '9', '--json'], { cwd: R, env });
  same(['--last', '9'], { cwd: R, env });
  same(['--repo', R, '--last', '9', '--json'], { env });
  same(['--repo', R, '--last', '9'], { env, cwd: path.join(W, 'home') });
  same(['--repo', path.join(W, 'nothing')], { env });
  same(['--repo', R], { env: { CLAUDE_CONFIG_DIR: path.join(W, 'nohome') } });
  same(['--repo', R, '--dir', P, '--last', '1']); // --dir wins; --repo is not even looked at
  same(['--repo', path.join(W, 'nothing'), '--dir', P, '--last', '1']);
  same(['--repo', R + '/'], { env });
  same(['--repo', path.join(R, '..', 'my repo.x')], { env });
  // a relative --repo and an empty one
  same(['--repo', 'my repo.x', '--last', '1'], { env, cwd: W });
  same(['--repo', ''], { env, cwd: R });
  // a symlinked spelling of the same folder: Claude names the folder after the spelling it was started in
  const link = path.join(W, 'link-to-repo');
  symlinkSync(R, link);
  symlinkSync(P, path.join(H, 'projects', name(link)));
  same(['--last', '9'], { cwd: link, env: { ...env, PWD: link } });
  same(['--repo', R, '--last', '9'], { cwd: link, env: { ...env, PWD: link } });
  same(['--repo', link, '--last', '9'], { cwd: R, env: { ...env, PWD: R } });
  // HOME default (~/.claude)
  mkdirSync(path.join(W, 'home', '.claude', 'projects'), { recursive: true });
  symlinkSync(P, path.join(W, 'home', '.claude', 'projects', name(R)));
  same(['--repo', R, '--last', '9']);
  same(['--repo', R, '--last', '9'], { env: { CLAUDE_CONFIG_DIR: '' } });
  // a trailing slash in CLAUDE_CONFIG_DIR
  same(['--repo', R, '--last', '9'], { env: { CLAUDE_CONFIG_DIR: `${H}/` } });
  // a long path: the folder is found by its first 200 characters + a hash suffix
  const long = `/${'x'.repeat(230)}`;
  const lname = name(long);
  const LR = path.join(W, 'long-home');
  mkdirSync(path.join(LR, 'projects', `${lname.slice(0, 200)}-abc123`), { recursive: true });
  mkdirSync(path.join(LR, 'projects', `${lname.slice(0, 200)}-abc000`), { recursive: true });
  // the repo itself must exist: run from a folder with that long a name when the OS allows it
  const longDir = path.join(W, 'l'.repeat(200));
  mkdirSync(longDir, { recursive: true });
  const ldn = name(longDir);
  assert.ok(ldn.length > 200 || true);
  const hashed = path.join(LR, 'projects', `${ldn.slice(0, 200)}-h4sh`);
  mkdirSync(hashed, { recursive: true });
  symlinkSync(P, path.join(hashed, 'x'));
  same(['--repo', longDir], { env: { CLAUDE_CONFIG_DIR: LR } });
  same(['--repo', longDir, '--json'], { env: { CLAUDE_CONFIG_DIR: LR } });
});

test('projdir() of the engine: the long path rule, first spelling when none exists', async () => {
  const { projdir } = await import('../../src/batch-report.ts');
  const H = path.join(W, 'ph');
  const long = `/${'x'.repeat(230)}`;
  const lname = long.replace(/[^A-Za-z0-9]/gu, '-');
  mkdirSync(path.join(H, 'projects', `${lname.slice(0, 200)}-abc123`), { recursive: true });
  const slashes = (p: string): string => p.replace(/\\/g, '/'); // the product joins with `/`
  assert.equal(slashes(projdir(H, [long])), slashes(path.join(H, 'projects', `${lname.slice(0, 200)}-abc123`)));
  assert.equal(slashes(projdir(H, ['/no/such dir'])), slashes(path.join(H, 'projects', '-no-such-dir')));
});

// ── Codex: session logs built here, invented text only ─────────────────────
const CX = path.join(W, 'codexhome');
const CR = path.join(W, 'crepo');
mkdirSync(CR);
spawnSync('git', ['init', '-q', CR]);
{
  const day = path.join(CX, 'sessions', '2026', '12', '10');
  mkdirSync(day, { recursive: true });
  const t = (m: number): string => iso(NOW - 2 * 86400 + 60 * m);
  const meta = (ts: string, id: string, cwd: string, extra: Line = {}): Line => ({ timestamp: ts, type: 'session_meta', payload: { id, session_id: id, timestamp: ts, cwd, ...extra } });
  const ctx = (ts: string, model: string): Line => ({ timestamp: ts, type: 'turn_context', payload: { cwd: CR, model } });
  const typed = (ts: string, message: string): Line => ({ timestamp: ts, type: 'event_msg', payload: { type: 'user_message', message } });
  const said = (ts: string, message: string): Line => ({ timestamp: ts, type: 'event_msg', payload: { type: 'agent_message', message } });
  const tok = (ts: string, u: Line | null): Line => ({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: u === null ? null : { total_token_usage: u, last_token_usage: u } } });
  const tu = (input: number, cached: number, out: number, cw = 0): Line => ({ input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: cw, output_tokens: out, reasoning_output_tokens: Math.floor(out / 2), total_tokens: input + out });
  const exec = (ts: string): Line => ({ timestamp: ts, type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: SECRET } });
  const log = (name: string, lines: Line[]): void => writeFileSync(path.join(day, `rollout-${name}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const M = 'c0dex000-0000-4000-8000-000000000001';
  log('main', [
    meta(t(0), M, CR),
    { timestamp: t(0), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `<environment_context>${SECRET}</environment_context>` }] } },
    ctx(t(0), 'gpt-5.5'),
    typed(t(0), `earlier work ${SECRET}`),
    tok(t(1), tu(1000, 400, 100)),
    typed(t(2), `$gsdt-batch fix three small things ${SECRET}`),
    tok(t(3), null), // info null: skipped
    tok(t(3), tu(3000, 2000, 300)),
    tok(t(3), tu(3000, 2000, 300)), // the same total again: one call
    exec(t(4)),
    tok(t(5), tu(5000, 3000, 700)),
    said(t(6), `gsdt-batch: done items=2 real=2 tiny=0 ${SECRET}`),
    tok(t(7), tu(9000, 4000, 900)), // after the done line: not the batch's
  ]);
  // a helper linked by the top-level parent_thread_id
  log('h1', [meta(t(3), 'c0dex000-0000-4000-8000-0000000000h1', CR, { parent_thread_id: M }), ctx(t(3), 'gpt-5.5-mini'), exec(t(3)), exec(t(4)), tok(t(4), tu(1500, 500, 200)), tok(t(4), tu(2000, 500, 300))]);
  // a helper linked only through source.subagent.thread_spawn; info null lines; a helper of its own
  log('h2', [meta(t(3), 'c0dex000-0000-4000-8000-0000000000h2', CR, { source: { subagent: { thread_spawn: { parent_thread_id: M, depth: 1 } } } }), ctx(t(3), 'gpt-5.5-mini'), tok(t(4), null), tok(t(4), tu(1000, 0, 50, 200)), tok(t(4), null)]);
  log('h3', [meta(t(4), 'c0dex000-0000-4000-8000-0000000000h3', CR, { parent_thread_id: 'c0dex000-0000-4000-8000-0000000000h2' }), ctx(t(4), 'gpt-5.5-mini'), tok(t(4), tu(100, 0, 10))]);
  // spawned after the done line: not counted
  log('h4', [meta(t(8), 'c0dex000-0000-4000-8000-0000000000h4', CR, { parent_thread_id: M }), ctx(t(8), 'gpt-5.5-mini'), tok(t(8), tu(777777, 0, 7))]);
  // a batch in another repo, and a session in this repo that is no batch
  log('other', [meta(t(10), 'c0dex000-0000-4000-8000-0000000other', path.join(W, 'elsewhere')), ctx(t(10), 'gpt-5.5'), typed(t(10), '$gsdt-batch x'), tok(t(11), tu(55555, 0, 5))]);
  log('plain', [meta(t(12), 'c0dex000-0000-4000-8000-0000000plain', CR), ctx(t(12), 'gpt-5.5'), typed(t(12), `talk about $gsdt-batch ${SECRET}`), tok(t(13), tu(44444, 0, 4))]);
  // a batch in a worktree of the repo (the worktrees folder), the older start sentence, no done line
  const wt = path.join(W, 'crepo-worktrees', 'batch-2026-12-10-x');
  mkdirSync(wt, { recursive: true });
  log('wt', [meta(t(20), 'c0dex000-0000-4000-8000-00000000wt01', wt), ctx(t(20), 'gpt-5.5'), typed(t(20), `Use the gsdt-batch skill with: ${SECRET}`), tok(t(21), tu(600, 100, 60))]);
}
const CXENV = { CODEX_HOME: CX, CLAUDE_CONFIG_DIR: path.join(W, 'nohome') };

test('codex: a batch, its helpers by parent thread, totals from the last token_count', () => {
  const j = JSON.parse(run(BINS.neu, ['--repo', CR, '--last', '9', '--json'], { env: CXENV }).out) as { batches: Array<Record<string, unknown>>; combined: { roles: Array<Record<string, unknown>>; total: Record<string, number> } };
  assert.equal(j.batches.length, 2, 'the main batch and the worktree batch; another repo and a non-batch session are left out');
  const [b, w] = j.batches as [Record<string, unknown>, Record<string, unknown>];
  assert.equal(b.agent, 'codex');
  assert.equal(b.skill, 'gsdt-batch');
  assert.equal(b.ended_by, 'done line');
  assert.equal(b.items, 2);
  assert.equal(b.items_from, 'done line');
  const roles = Object.fromEntries((b.roles as Array<Record<string, unknown>>).map((r) => [`${r.role} · ${r.model}`, r]));
  assert.deepEqual(Object.keys(roles).sort(), ['coordinator · gpt-5.5', 'helper · gpt-5.5-mini']);
  const co = roles['coordinator · gpt-5.5'] as Record<string, number>;
  // from the total before the start (1000/400/100) to the last one in the batch (5000/3000/700)
  assert.deepEqual([co.fresh_input, co.cache_read, co.cache_write, co.output, co.turns, co.bash], [1400, 2600, 0, 600, 2, 1]);
  const he = roles['helper · gpt-5.5-mini'] as Record<string, number>;
  // h1 (1500 fresh, 500 cached, 300 out) + h2 (800 fresh, 200 cache write, 50 out) + h3 (100, 10); not h4
  assert.deepEqual([he.agents, he.fresh_input, he.cache_write, he.cache_read, he.output, he.turns, he.bash], [3, 2400, 200, 500, 360, 4, 2]);
  assert.equal(w.ended_by, 'end of session');
  assert.equal(w.items_from, 'none');
  assert.equal(j.combined.total.output, 600 + 360 + 60);
  // text: each Codex batch names its agent; golden
  const r = same(['--repo', CR, '--last', '9'], { env: CXENV });
  assert.match(r.out, /codex \$gsdt-batch/);
  same(['--repo', CR, '--provider', 'codex', '--last', '9', '--json'], { env: CXENV });
  same(['--repo', CR, '--session', 'c0dex000-0000-4000-8000-00000000wt01'], { env: CXENV });
  for (const args of [['--last', '9'], ['--last', '9', '--json']]) {
    const x = run(BINS.neu, ['--repo', CR, ...args], { env: CXENV });
    assert.ok(!x.out.includes(SECRET) && !x.err.includes(SECRET), 'no log text reaches the output');
  }
});

test('codex: a missing CODEX_HOME, --dir is Claude only, Claude output unchanged beside an empty Codex folder', () => {
  same(['--repo', CR, '--provider', 'codex'], { env: { CODEX_HOME: path.join(W, 'no-codex') } });
  same(['--repo', CR], { env: { CODEX_HOME: path.join(W, 'no-codex'), CLAUDE_CONFIG_DIR: path.join(W, 'nohome') } });
  same(['--dir', P, '--provider', 'codex']);
  // --dir: a Claude folder, Codex is not read even with batches in CODEX_HOME
  const d = run(BINS.neu, ['--dir', P, '--last', '9'], { env: { CODEX_HOME: CX } });
  assert.equal(d.out, run(BINS.neu, ['--dir', P, '--last', '9']).out);
  // a repo with Claude transcripts: an empty Codex folder changes nothing
  const R = path.join(W, 'both-repo');
  mkdirSync(R);
  spawnSync('git', ['init', '-q', R]);
  const H = path.join(W, 'both-claude');
  mkdirSync(path.join(H, 'projects'), { recursive: true });
  for (const s of new Set([R, realpathSync.native(R)])) symlinkSync(P, path.join(H, 'projects', s.replace(/[^A-Za-z0-9]/gu, '-')), process.platform === 'win32' ? 'junction' : undefined);
  const EC = path.join(W, 'empty-codex');
  mkdirSync(path.join(EC, 'sessions'), { recursive: true });
  for (const args of [['--last', '9'], ['--last', '9', '--json'], []]) {
    const claude = run(BINS.neu, ['--repo', R, '--provider', 'claude', ...args], { env: { CLAUDE_CONFIG_DIR: H, CODEX_HOME: EC } });
    const both = run(BINS.neu, ['--repo', R, ...args], { env: { CLAUDE_CONFIG_DIR: H, CODEX_HOME: EC } });
    assert.equal(both.out, claude.out, args.join(' '));
    assert.equal(both.rc, claude.rc);
  }
});

test('the launcher: no node on PATH',{ skip: process.platform === 'win32' && 'tests the bash launcher with no node on a POSIX PATH' }, () => {
  const r = spawnSync('/bin/bash', [BINS.neu, '--help'], { encoding: 'utf8', env: { PATH: '/nonexistent' } });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, 'gsdt-batch-report: needs Node.js >= 24 (node not found on PATH)\n');
});
