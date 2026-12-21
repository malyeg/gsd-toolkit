import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

const launcher = path.resolve(import.meta.dirname, '../../src/launch.mjs');
const rule = 'Always preserve the approved customer exception during imports.';

function fixture(t: TestContext) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'gsdt-compact-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  execFileSync('git', ['init', '-q'], { cwd });
  function write(name: string, text: string) {
    const file = path.join(cwd, name);
    mkdirSync(path.dirname(file), {recursive: true});
    writeFileSync(file, text);
  }
  function run(...args: string[]) {
    return spawnSync(process.execPath, [launcher, 'compact', ...args], { cwd, encoding: 'utf8' });
  }
  function scan(...args: string[]) {
    const r = run(...args, '--json');
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  return { cwd, write, run, scan };
}

test('audit ranks recurrent context, measures bytes, reports duplicate locations without persisting source prose', t => {
  const { cwd, write, scan, run } = fixture(t);
  const text = '# café\n\n' + rule + '\n\n' + rule + '\n\n[old]: x.md\n';
  write('AGENTS.md', text);
  write('.planning/ROADMAP.md', '# Roadmap');
  write('docs/more.md', rule);
  write('.gitignore', 'private.md\n');
  write('private.md', 'secret');
  write('node_modules/lib/README.md', 'library');
  const data = scan('--audit');
  assert.deepEqual(data.files.map((f: any) => f.path), ['AGENTS.md', '.planning/ROADMAP.md']);
  assert.equal(data.files[0].bytes, Buffer.byteLength(text));
  assert.equal(data.tokens, Math.ceil((Buffer.byteLength(text) + 9) / 4));
  assert.deepEqual(data.duplicates[0].locations, ['AGENTS.md:3', 'AGENTS.md:5']);
  assert.equal(data.duplicateBytes, Buffer.byteLength(rule));
  assert.deepEqual(data.unused, ['AGENTS.md:7']);
  assert.ok(!JSON.stringify(data).includes(rule));
  assert.equal(readFileSync(path.join(cwd, 'AGENTS.md'), 'utf8'), text);
  assert.equal(existsSync(path.join(cwd, '.git/gsdt-compact')), false);
  assert.match(run().stdout, /AGENTS.md:3/);
  assert.equal(scan('--all').files.length, 3);
  assert.equal(scan('--all', '--deep').duplicates[0].locations.length, 3);
  assert.deepEqual(scan('docs/').files.map((f: any) => f.path), ['docs/more.md']);
});

test('default audit groups a large inventory and suggests a verified relative link without writing', t => {
  const { cwd, write, run, scan } = fixture(t);
  write('CLAUDE.md', 'abcd');
  write('.planning/STATE.md', '[task](.planning/todos/pending/task.md)');
  write('.planning/todos/pending/task.md', 'Task');
  for (let i = 0; i < 132; i++) write('skills/' + i + '/SKILL.md', 'a');
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const report = result.stdout;
  assert.match(report, /Scope\s+Files\s+To review\s+Bytes\s+~Tokens/);
  assert.match(report, /Instructions\s+1\s+1\s+4\s+1/);
  assert.match(report, /Skills\s+132\s+132\s+132\s+33/);
  const data = scan();
  assert.match(report, new RegExp(`Total\\s+135\\s+135\\s+${data.bytes}\\s+${data.tokens}`));
  assert.match(report, /Fix 1 broken link.*\.planning\/STATE\.md:1/);
  assert.match(report, /gsdt-compact --deep/);
  assert.doesNotMatch(report, /\.planning\/\.planning\//);
  assert.match(report, /Try todos\/pending\/task\.md/);
  assert.match(report, /Codex.*\$gsdt-compact --apply/);
  assert.match(report, /Claude.*\/gsdt-compact --apply/);
  assert.match(report, /gsdt-compact --verbose/);
  assert.doesNotMatch(report, /SKILL\.md|Repeated prose|unused definition/i);
  assert.ok(report.trim().split('\n').length <= 16);
  assert.equal(existsSync(path.join(cwd, '.git/gsdt-compact-' + data.scope + '.json')), false);
  assert.equal(data.files.length, 135);
  assert.deepEqual(data.missing, [{location: '.planning/STATE.md:1', target: '.planning/.planning/todos/pending/task.md'}]);
});

test('summary bounds each kind of finding and skips guesses for missing targets', t => {
  const { write, run } = fixture(t);
  for (let i = 0; i < 40; i++) write('docs/' + i + '.md', rule + '\n\n' + rule + '\n\n[missing](lost.md)\n\n[old]: x.md');
  const report = run('--all').stdout;
  assert.match(report, /Fix 40 broken links.*docs\/0.md:5.*docs\/lost.md/);
  assert.doesNotMatch(report, /Try |docs\/39.md/);
  assert.match(report, /40 repeated passages.*~630 tokens.*docs\/0.md:1.*docs\/0.md:3/);
  assert.match(report, /40 possibly unused definitions.*docs\/0.md:7/);
  assert.match(report, /40 unlinked files.*docs\/0.md/);
  assert.match(report, /gsdt-compact --all --verbose/);
  assert.ok(report.trim().split('\n').length <= 16);
});

test('--verbose restores the detailed inventory and is discoverable in help', t => {
  const { write, run } = fixture(t);
  write('docs/39.md', rule + '\n\n' + rule + '\n\n[missing](lost.md)');
  const details = run('--all', '--verbose');
  assert.equal(details.status, 0, details.stderr);
  assert.equal(run('--verbose', '--json').status, 2);
  assert.match(details.stdout, /^\* docs\/39.md  \d+ bytes/m);
  assert.match(details.stdout, /docs\/39.md:1 = docs\/39.md:3/);
  assert.match(details.stdout, /Missing Markdown target  docs\/39.md:5/);
  assert.match(run('--help').stdout, /--verbose.*file/);
});

test('empty, clean and previously reviewed scopes get relevant next steps', t => {
  const { cwd, write, run, scan } = fixture(t);
  write('README.md', 'Hello');
  assert.match(run().stdout, /No Markdown files.*gsdt-compact --all/);
  write('AGENTS.md', 'abcd');
  write('CLAUDE.md', 'efgh');
  const clean = run().stdout;
  assert.match(clean, /No findings/);
  assert.match(clean, /gsdt-compact --deep/);
  assert.doesNotMatch(clean, /--apply/);
  assert.doesNotMatch(run('AGENTS.md').stdout, /--deep/);
  scan('--record', scan().snapshot);
  rmSync(path.join(cwd, 'CLAUDE.md'));
  const repeat = run().stdout;
  assert.match(repeat, /Total\s+1\s+0\s+4\s+1/);
  assert.match(repeat, /1 removed since last review/);
  assert.match(run('--full').stdout, /Total\s+1\s+1\s+4\s+1/);
});

test('follow-up commands keep the selected path and depth and bound long duplicate groups', t => {
  const { write, run } = fixture(t);
  write('docs here/README.md', Array(100).fill(rule).join('\n\n'));
  const report = run('--audit', 'docs here', '--deep').stdout;
  assert.match(report, /gsdt-compact 'docs here' --deep --verbose/);
  assert.match(report, /1 repeated passage .*README.md:1.*README.md:3/);
  assert.doesNotMatch(report, /README.md:199|--deep --deep/);
});

test('rejects ambiguous scope, traversal, invalid paths, write modes and symlinks', t => {
  const { cwd, run, write } = fixture(t);
  write('README.md', 'abc');
  for (const args of [['--all','README.md'], ['../'], ['not-found'], ['--auto'], ['--apply'], ['--typo']]) {
    const r = run(...args);
    assert.equal(r.status, 2, r.stderr);
  }
  if (process.platform !== 'win32') {
    symlinkSync('README.md', path.join(cwd, 'link.md'));
    assert.equal(run('link.md').status, 2);
  }
});

test('link graph resolves relative encoded paths and distinguishes unresolved links from unlinked docs', t => {
  const { scan, write } = fixture(t);
  write('README.md', '[Guide](docs/a%20b.md#here)\n\n[Missing](lost.md)\n\n[external](https://example.org)');
  write('docs/a b.md', '# Here');
  write('docs/unlinked.md', '# Orphan?');
  write('skills/gsdt-test/SKILL.md', '# Skill');
  const data = scan('--all');
  assert.deepEqual(data.files.find((f: any) => f.path === 'README.md').links, ['docs/a b.md']);
  assert.deepEqual(data.missing, [{location: 'README.md:3', target: 'lost.md'}]);
  assert.deepEqual(data.unlinked, ['docs/unlinked.md']);
});

test('only a verified snapshot can become the baseline, changes propagate through old and new links', t => {
  const { cwd, write, scan, run } = fixture(t);
  write('a.md', '[see](b.md)');
  write('b.md', '[see](c.md)');
  write('c.md', rule);
  write('other.md', 'unrelated');
  const first = scan('--all');
  assert.deepEqual(first.review, ['a.md', 'b.md', 'c.md', 'other.md']);
  write('c.md', rule + ' More details.');
  assert.equal(run('--all', '--record', first.snapshot).status, 2);
  const current = scan('--all');
  scan('--all', '--record', current.snapshot);
  assert.deepEqual(scan('--all').review, []);
  assert.equal(scan('--all', '--full').review.length, 4);
  assert.equal(scan('--all', '--deep').review.length, 4);
  assert.equal(scan('other.md').review.length, 1);
  rmSync(path.join(cwd, 'c.md'));
  assert.deepEqual(scan('--all').review, ['a.md', 'b.md']);
  assert.deepEqual(scan('--all').removed, ['c.md']);
});

test('gap and decision evidence invalidate related requirements even without a link', t => {
  const { write, scan } = fixture(t);
  write('.planning/REQUIREMENTS.md', 'PAY-01 must work');
  write('.planning/phases/01/01-VERIFICATION.md', '---\nstatus: gaps_found\n---\nPAY-01 fails');
  write('docs/history.md', 'PAY-01 was postponed');
  write('README.md', 'Other');
  const before = scan('--all');
  scan('--all', '--record', before.snapshot);
  write('.planning/phases/01/01-VERIFICATION.md', '---\nstatus: passed\n---\nPAY-01 verified');
  const after = scan('--all');
  assert.deepEqual(after.review, ['.planning/REQUIREMENTS.md', '.planning/phases/01/01-VERIFICATION.md', 'docs/history.md']);
  assert.deepEqual(after.files[1].ids, ['PAY-01']);
});

test('comparison shows savings and detects changed status, missing requirement, new broken link and removed artifact', t => {
  const { cwd, write, scan } = fixture(t);
  const plan = '.planning/phases/01/01-PLAN.md';
  const status = '.planning/phases/01/01-VERIFICATION.md';
  write(plan, rule);
  write(status, '---\nstatus: gaps_found\n---\nPAY-01 must work. [plan](01-PLAN.md)');
  const before = scan();
  write('before.json', JSON.stringify(before));
  assert.deepEqual(scan('--compare', 'before.json').comparison.issues, []);
  rmSync(path.join(cwd, plan));
  write(status, '---\nstatus: passed\n---\n[plan](01-PLAN.md)');
  const after = scan('--compare', 'before.json');
  assert.equal(after.comparison.savedBytes, before.bytes - after.bytes);
  assert.equal(after.comparison.savedTokens, before.tokens - after.tokens);
  assert.deepEqual(after.comparison.issues.sort(), [
    'Removed file ' + plan,
    'Changed protected content ' + status,
    'Removed PAY-01 from ' + status,
    'New missing link ' + status + ' → ' + plan,
  ].sort());
});

test('before milestone completion the rules require the deep audit when the hook did not run', async () => {
  const { rulesText } = await import('../../src/provider.ts');
  const rules = rulesText('off');
  assert.match(rules, /Before .*milestone[^]*gsdt-compact --audit --deep.*hook/i);
  assert.doesNotMatch(rules, /after .*milestone.*recommend .*gsdt-compact/i);
});

test('the phase handoff reports a read-only audit before offering finish in either flow mode', () => {
  const flow = readFileSync(path.resolve(import.meta.dirname, '../../skills/gsdt-flow/SKILL.md'), 'utf8');
  assert.match(flow, /both modes[^]*step=done[^]*gsdt-compact --audit[^]*finish line/i);
});

test('a missing target outside the selection reopens its referring file', t => {
  const { scan, write, cwd } = fixture(t);
  write('AGENTS.md', 'See [policy](docs/rules.md)');
  write('docs/rules.md', 'Policy');
  scan('--record', scan().snapshot);
  rmSync(path.join(cwd, 'docs/rules.md'));
  assert.deepEqual(scan().review, ['AGENTS.md']);
});

test('comparison flags removed anchors, changed managed instructions and altered code examples', t => {
  const { scan, write } = fixture(t);
  write('AGENTS.md', '<!-- gsd:start -->\nKeep me\n<!-- gsd:end -->');
  write('README.md', '# Start here\n\nBody');
  write('examples.md', '~~~sh\nexample --check\n~~~');
  write('before.json', JSON.stringify(scan('--all')));
  write('AGENTS.md', '<!-- gsd:start -->\nDifferent\n<!-- gsd:end -->');
  write('README.md', '# Read here\n\nBody');
  write('examples.md', '~~~sh\nexample --force\n~~~');
  assert.deepEqual(scan('--all', '--compare', 'before.json').comparison.issues.sort(), [
    'Changed protected content AGENTS.md',
    'Changed protected content README.md',
    'Changed protected content examples.md',
  ].sort());
});

test('audit cannot record even with a matching hash and another target cannot be used to compare', t => {
  const { run, scan, write } = fixture(t);
  write('AGENTS.md', rule);
  const first = scan();
  write('before.json', JSON.stringify(first));
  assert.equal(run('--audit', '--record', first.snapshot).status, 2);
  assert.equal(run('--all', '--compare', 'before.json').status, 2);
  assert.equal(scan().review.length, 1);
});

test('only new, byte-identical milestone copies count as archived phase evidence', t => {
  const { cwd, write, scan, run } = fixture(t);
  const phase = '.planning/phases/01-login/';
  const archive = '.planning/milestones/v1.0-phases/01-login/';
  write(phase + '01-PLAN.md', rule);
  write(phase + '01-SUMMARY.md', 'Done');
  write(phase + '01-UAT.md', 'Pass');
  write(archive + '01-UAT.md', 'Pass');
  write('before.json', JSON.stringify(scan('--all')));
  rmSync(path.join(cwd, phase), {recursive: true});
  write(archive + '01-PLAN.md', rule);
  write(archive + '01-SUMMARY.md', 'Changed');
  const args = ['--all', '--compare', 'before.json'];
  const { comparison } = scan(...args);
  assert.deepEqual(comparison.archived, [{from: phase + '01-PLAN.md', to: archive + '01-PLAN.md'}]);
  assert.deepEqual(comparison.issues.sort(), [
    'Removed file ' + phase + '01-SUMMARY.md',
    'Removed file ' + phase + '01-UAT.md',
  ]);
  assert.match(run(...args).stdout, /Archived unchanged .*01-PLAN.md/);
});

test('relative links must resolve to existing files, not directories or broken symlinks', t => {
  const { cwd, write, scan } = fixture(t);
  write('README.md', '[folder](folder.md) [broken](dangling.md)');
  mkdirSync(path.join(cwd, 'folder.md'));
  if (process.platform !== 'win32') symlinkSync('missing.md', path.join(cwd, 'dangling.md'));
  assert.deepEqual(scan('--all').missing.map((x: any) => x.target), ['folder.md', 'dangling.md']);
});

test('default excludes shipped phases and nested invocation stays inside the intended directory', t => {
  const { cwd, scan, write } = fixture(t);
  write('.planning/milestones/v1.0-phases/01/01-PLAN.md', 'Old');
  write('.planning/milestones/v2.0-phases/02/02-PLAN.md', 'More');
  write('.planning/phases/03/03-PLAN.md', 'Current');
  assert.deepEqual(scan().files.map((f: any) => f.path), ['.planning/phases/03/03-PLAN.md']);
  const r = spawnSync(process.execPath, [launcher, 'compact', '.', '--json'], {
    cwd: path.join(cwd, '.planning/milestones'), encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).files.length, 2);
});

test('only a verified, unchanged audit may return a short repeat result', t => {
  const { cwd, write, scan, run } = fixture(t);
  write('AGENTS.md', 'Preserve examples');
  for (let i = 0; i < 20; i++) write('docs/' + i + '.md', 'Policy ' + i);
  const args = ['--all', '--audit', '--changes'];
  const first = scan(...args);
  assert.equal(first.review.length, 21);
  assert.equal(scan(...args).review.length, 21, 'reading twice cannot approve an audit');
  scan('--all', '--record', first.snapshot);
  const normal = scan('--all', '--audit');
  assert.equal(normal.files.length, 21, 'default JSON remains complete');
  const short = scan(...args);
  assert.equal(short.unchanged, true);
  assert.equal(short.fileCount, 21);
  assert.deepEqual(short.review, []);
  assert.deepEqual(short.removed, []);
  assert.ok(JSON.stringify(short).length < JSON.stringify(normal).length / 5);
  assert.equal(scan(...args, '--full').review.length, 21);
  assert.equal(scan(...args, '--deep').review.length, 21);
  assert.equal(scan('--audit', '--changes', 'docs').review.length, 20);
  assert.notEqual(run('--changes', '--record', normal.snapshot).status, 0);
  assert.notEqual(run('--changes', '--audit', '--json', '--compare', 'fake').status, 0);
  write('docs/1.md', 'Revised terms');
  assert.deepEqual(scan(...args).review, ['docs/1.md']);
  rmSync(path.join(cwd, 'docs/2.md'));
  assert.deepEqual(scan(...args).removed, ['docs/2.md']);
});

test('changed rules or source, missing evidence and damaged audit records force review', t => {
  const { cwd, write, scan, run } = fixture(t);
  const git = (...args: string[]) => execFileSync('git', args, { cwd });
  write('AGENTS.md', 'Review terms');
  write('docs/a.md', 'Terms');
  write('app.ts', 'const x = 1');
  git('add', '-A');
  const repeat = () => scan('--audit', '--all', '--changes');
  const original = repeat();
  scan('--all', '--record', original.snapshot);
  assert.equal(repeat().unchanged, true);
  write('app.ts', 'const x = 2');
  assert.equal(repeat().review.length, 2, 'dirty source');
  git('add', 'app.ts');
  assert.equal(repeat().review.length, 2, 'staged source');
  assert.notEqual(run('--all', '--record', original.snapshot).status, 0);
  write('app.ts', 'const x = 1');
  git('add', 'app.ts');
  assert.equal(repeat().unchanged, true);
  write('AGENTS.md', 'New policy');
  assert.equal(repeat().review.length, 2, 'all files inherit changed instructions');
  write('AGENTS.md', 'Review terms');
  const cache = '.git/gsdt-compact-' + original.scope + '.json';
  const saved = JSON.parse(readFileSync(path.join(cwd, cache), 'utf8'));
  write(cache, JSON.stringify({...saved, snapshot: 'invalid'}));
  assert.equal(repeat().review.length, 2);
  write(cache, '{');
  assert.equal(repeat().review.length, 2);
  rmSync(path.join(cwd, cache));
  assert.equal(repeat().review.length, 2);
});

test('the compact skill skips duplicate classification only after a verified match', () => {
  const skill = readFileSync(path.resolve(import.meta.dirname, '../../skills/gsdt-compact/SKILL.md'), 'utf8');
  assert.match(skill, /gsdt-compact --audit --json --changes/);
  assert.match(skill, /unchanged[\s\S]*classification/);
});

test('ordinary compact audits and records stay scoped when unrelated code changes', t => {
  const { cwd, write, scan } = fixture(t);
  const git = (...args: string[]) => execFileSync('git', args, { cwd });
  write('docs/a.md', 'Terms');
  write('app.ts', 'before');
  git('add', '-A');
  const first = scan('docs', '--audit');
  write('app.ts', 'after');
  git('add', 'app.ts');
  assert.equal(scan('docs').snapshot, first.snapshot);
  assert.equal(scan('docs','--record',first.snapshot).snapshot, first.snapshot);
  assert.deepEqual(scan('docs').review, []);
  const full = scan('docs', '--audit', '--changes');
  assert.deepEqual(full.review, ['docs/a.md'], 'a legacy record cannot certify a source-aware review');
  assert.notEqual(full.snapshot, first.snapshot);
  scan('docs', '--record', full.snapshot);
  assert.equal(scan('docs','--audit','--changes').unchanged, true);
});

test('ordinary audit and matching record skip repository-wide source enumeration', t => {
  const {cwd, write} = fixture(t);
  write('AGENTS.md','Keep rules');
  const trace = path.join(cwd, '.git', 'audit-trace');
  const run = (...args: string[]) => spawnSync(process.execPath, [launcher, 'compact', '--json', ...args],
    {cwd, encoding: 'utf8', env: {...process.env, GIT_TRACE: trace}});
  const report = run('--audit');
  const record = run('--record', JSON.parse(report.stdout).snapshot);
  assert.equal(record.status, 0, record.stderr);
  const calls = readFileSync(trace, 'utf8');
  assert.match(calls, /ls-files/);
  assert.doesNotMatch(calls, /ls-files .*--(?:modified|stage)/);
});

test('repeated rules are found across bullets, table cells and paragraphs', t => {
  const { write, scan } = fixture(t);
  write('AGENTS.md', '- ' + rule + '\n- Other\n- ' + rule);
  write('docs/a.md', '| Rule | Why |\n|---|---|\n| ' + rule + ' | x |\n\n' + rule);
  assert.deepEqual(scan().duplicates.map((d: any) => d.locations), [['AGENTS.md:1', 'AGENTS.md:3']]);
  assert.deepEqual(scan('--all', '--deep').duplicates.map((d: any) => d.locations),
    [['AGENTS.md:1', 'AGENTS.md:3', 'docs/a.md:3', 'docs/a.md:5']]);
});

test('the default scope holds every agent instruction file and a changed one reopens all files', t => {
  const { write, scan } = fixture(t);
  const rules = ['.claude/agents/g.md', '.claude/rules/deep/r.md', 'CLAUDE.local.md', 'GEMINI.md'];
  for (const f of rules) write(f, 'Rule');
  write('docs/rules/a.md', 'Doc');
  write('skills/a/SKILL.md', 'Skill');
  assert.deepEqual(scan().files.map((f: any) => f.path).sort(), [...rules, 'skills/a/SKILL.md'].sort());
  assert.deepEqual(scan('--all').unlinked, ['docs/rules/a.md']);
  scan('--record', scan('--audit', '--changes').snapshot);
  write('.claude/rules/deep/r.md', 'New rule');
  assert.equal(scan('--audit', '--changes').review.length, 5);
});

test('--changes says why it could not give the short result', t => {
  const { cwd, write, scan } = fixture(t);
  const git = (...args: string[]) => execFileSync('git', args, { cwd });
  const repeat = (...args: string[]) => scan('--audit', '--changes', ...args);
  write('AGENTS.md', 'Rule');
  write('app.ts', 'a');
  git('add', '-A');
  assert.match(repeat().reason, /no verified record/i);
  scan('--record', repeat().snapshot);
  assert.equal(repeat().unchanged, true);
  assert.match(repeat('--full').reason, /--full/);
  write('new.ts', 'x');
  assert.match(repeat().reason, /outside the scope.*new\.ts/);
  git('add', 'new.ts');
  assert.match(repeat().reason, /since the record/);
  scan('--record', repeat().snapshot);
  write('AGENTS.md', 'Rule 2');
  assert.match(repeat().reason, /since the record/);
  assert.equal(scan('--audit').reason, undefined);
});

test('--apply and --auto in the terminal point to the agent', t => {
  const { run } = fixture(t);
  for (const flag of ['--apply', '--auto']) {
    const r = run('docs', flag);
    assert.equal(r.status, 2);
    assert.match(r.stderr, new RegExp(flag + ' works only in the agent[^]*\\$gsdt-compact[^]*/gsdt-compact'));
    assert.doesNotMatch(r.stderr, /Usage:/);
  }
});
