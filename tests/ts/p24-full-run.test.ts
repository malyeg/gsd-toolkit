// Full test runs are counted: src/full-run.ts behind `gsdt-worktree-guard --global --full-run`
// (docs/plan-full-runs.md). Made-up session records and throwaway repos; the real ~/.claude is never read.
// Run: node --test tests/ts/p24-full-run.test.ts
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { fullRunCmd } from '../../src/commands/setup.ts';
import { fullRun, fullRunNames, pieces } from '../../src/full-cmd.ts';
import { fullRunHook, ownerYes } from '../../src/full-run.ts';
import type { HookAnswer } from '../../src/full-run.ts';
import { tmp, write } from './helpers.ts';

// ── the owner's yes, told by its source ─────────────────────────────────────

const T0 = Date.parse('2026-01-05T10:00:00.000Z');
const at = (min: number): string => new Date(T0 + min * 60000).toISOString();
type Line = Record<string, unknown>;
const said = (min: number, text: unknown, more: Line): Line => ({ type: 'user', isSidechain: false, uuid: `u${min}`, timestamp: at(min), message: { role: 'user', content: text }, ...more });
const queued = (min: number, prompt: unknown, origin: string, more: Line = {}): Line => ({
  type: 'attachment', isSidechain: false, uuid: `q${min}`, timestamp: at(min),
  attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: origin }, timestamp: at(min), ...more },
});
const record = (...lines: (Line | string)[]): string => {
  const f = path.join(tmp(), 'session.jsonl');
  writeFileSync(f, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  return f;
};
const human = { kind: 'human' };
const yes = (...lines: (Line | string)[]): boolean => ownerYes(record(...lines), T0).length > 0;

test('a yes: typed, queued, or typed while the agent worked', () => {
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'typed' })));
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'queued' })));
  assert.ok(yes(said(1, [{ type: 'text', text: 'full run ok' }], { origin: human, promptSource: 'typed' })));
  assert.ok(yes(queued(1, 'full run ok', 'human')));
  assert.ok(yes('not json, full run ok', said(1, ' full run ok\n', { origin: human, promptSource: 'typed' })), 'a broken line is passed over');
});

test('no yes: the same words from anybody else', () => {
  const w = 'full run ok';
  for (const [why, line] of [
    ['another session', said(1, w, { origin: { kind: 'peer' }, promptSource: 'system', isMeta: true })],
    ['another session, with a false promptSource', said(1, w, { origin: { kind: 'peer' }, promptSource: 'typed' })],
    ['the news of a task', said(1, w, { origin: { kind: 'task-notification' }, promptSource: 'system' })],
    ['a program', said(1, w, { promptSource: 'sdk' })],
    ['a program that says human', said(1, w, { origin: human, promptSource: 'sdk' })],
    ['human without a promptSource: a first prompt given by a program', said(1, w, { origin: human })],
    ['an accepted suggestion', said(1, w, { origin: human, promptSource: 'suggestion_accepted' })],
    ['no source at all', said(1, w, {})],
    ['the coordinator of a helper', said(1, w, { origin: { kind: 'coordinator' }, isSidechain: true, isMeta: true })],
    ['a helper\'s own record', said(1, w, { origin: human, promptSource: 'typed', isSidechain: true })],
    ['queued by another session', queued(1, w, 'peer', { isMeta: true })],
    ['queued news of a task', queued(1, w, 'task-notification', { commandMode: 'task-notification' })],
    ['queued, source not known', queued(1, w, 'unclassified')],
    ['the agent itself', { type: 'assistant', timestamp: at(1), uuid: 'a', origin: human, promptSource: 'typed', message: { role: 'assistant', content: [{ type: 'text', text: w }] } }],
    ['the output of a command', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], {})],
    ['the output of a command, marked as a person\'s', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], { origin: human, promptSource: 'typed' })],
  ] as [string, Line][]) assert.ok(!yes(line), why);
});

test('no yes: other words, or too early; a record that cannot be read is told', () => {
  const typed = { origin: human, promptSource: 'typed' };
  for (const t of ['full run ok?', 'is a full run ok', 'full run ok but later', 'no full run ok', 'ok', '"full run ok"']) assert.ok(!yes(said(1, t, typed)), t);
  assert.ok(!yes(said(1, [{ type: 'text', text: 'full run ok' }, { type: 'text', text: 'not yet' }], typed)));
  assert.ok(!yes(said(-1, 'full run ok', typed)), 'before the refusal');
  assert.ok(!yes(said(0, 'full run ok', typed)), 'not later than the refusal');
  assert.ok(!yes({ ...said(1, 'full run ok', typed), timestamp: undefined }), 'no time');
  for (const f of [path.join(tmp(), 'none.jsonl'), tmp(), '']) assert.throws(() => ownerYes(f, T0), /record cannot be read/, f);
});

test('of a very long record only the end is read, from a whole line on', () => {
  const typed = { origin: human, promptSource: 'typed' }, f = record(said(1, 'full run ok', typed), said(2, `é${'x'.repeat(3000)}`, typed), said(3, 'full run ok', typed));
  assert.equal(ownerYes(f, T0).length, 2);
  for (const max of [3000, 1000]) assert.deepEqual(ownerYes(f, T0, max), [at(3)], String(max));
  assert.deepEqual(ownerYes(f, T0, 50), [], 'only half a line');
});

// ── is a command a full run? ─────────────────────────────────────────────────

const RULES = { fullRun: '', test: 'npm test' };
/** a small workspace: the root and three packages */
const work = (): string => {
  const d = tmp();
  write(path.join(d, 'package.json'), JSON.stringify({ name: 'shop', scripts: { test: 'vitest run', 'test:e2e': 'playwright test', 'test:smoke': 'playwright test smoke', lint: 'eslint .' } }));
  write(path.join(d, 'apps/portal/package.json'), JSON.stringify({ name: '@shop/portal', scripts: { 'test:e2e': 'playwright test' } }));
  write(path.join(d, 'apps/api/package.json'), JSON.stringify({ name: '@shop/api', scripts: { test: 'pnpm run build && vitest run' } }));
  write(path.join(d, 'apps/two/package.json'), JSON.stringify({ name: '@shop/two', scripts: { test: 'vitest run && jest' } }));
  return d;
};
/** the full runs a command starts, the script it calls looked into */
const fulls = (command: string, dir: string, rules = RULES): string[] => pieces(command, dir).map((p) => fullRun(p, dir, rules)).filter((n) => n !== '');

test('full: the test and e2e scripts and the finish\'s test command, in plain words', () => {
  const d = work();
  for (const [cmd, name] of [
    ['npm test', 'test (shop)'],
    ['npm run test', 'test (shop)'],
    ['CI=1 pnpm test 2>&1 | tail -40', 'test (shop)'],
    ['pnpm test:e2e --reporter=line --workers 4 > /tmp/out.log 2>&1; echo "rc=$?"', 'test:e2e (shop)'],
    ['pnpm test:e2e >"$TMPDIR/out.log" 2>&1', 'test:e2e (shop)'],
    ['npx playwright test --reporter=list', 'test:e2e (shop)'],
    ['pnpm exec playwright test', 'test:e2e (shop)'],
    ['npx vitest run', 'test (shop)'],
    ['pnpm --filter portal run test:e2e', 'test:e2e (@shop/portal)'],
    ['pnpm --filter=@shop/portal test:e2e', 'test:e2e (@shop/portal)'],
    ['cd apps/portal && pnpm test:e2e', 'test:e2e (@shop/portal)'],
    ['npm -w @shop/portal run test:e2e', 'test:e2e (@shop/portal)'],
    ['pnpm --filter @shop/portal exec playwright test 2>&1 | tail -5', 'test:e2e (@shop/portal)'],
    ['pnpm -F portal exec playwright test --reporter=line', 'test:e2e (@shop/portal)'],
    ['cd apps/api && npx vitest run', 'test (@shop/api)'],
    ['cd apps/portal && ../../node_modules/.bin/playwright test', 'test:e2e (@shop/portal)'],
    ['cd apps/api && npx vitest run --passWithNoTests', 'test (@shop/api)'],
    ['pnpm -s test:e2e', 'test:e2e (shop)'],
    ['npm run --silent test 2>&1 | tail', 'test (shop)'],
    ['cd apps/two && npm test', 'test (@shop/two)'],
    ['time nice -n 10 timeout 900 pnpm test', 'test (shop)'],
  ] as [string, string][]) assert.deepEqual(fulls(cmd, d), [name], cmd);
  assert.deepEqual(fulls('cargo test', d, { fullRun: '', test: 'cargo test' }), ['cargo test']);
  assert.deepEqual(fulls('python -m pytest -q', d, { fullRun: '', test: 'python -m pytest' }), ['python -m pytest']);
});

test('not full: a file, a filter, a shard, a group, or any doubt', () => {
  const d = work();
  for (const cmd of [
    'pnpm test src/a.test.ts', 'npm test -- src/a.test.ts', 'pnpm test -t "adds two"', 'pnpm test --testNamePattern=adds', 'npx vitest run src/a.test.ts',
    'pnpm test:e2e -g login', 'pnpm test:e2e --grep login', 'pnpm test:e2e --shard=1/4', 'pnpm test:e2e --project=chromium', 'pnpm test:e2e --last-failed',
    'pnpm --filter portal run test:e2e tests/login.spec.ts', 'pnpm --filter portal exec playwright test tests/login.spec.ts:12', 'npx playwright test --config other.config.ts',
    'pnpm test $FILES', 'pnpm test "$@"', 'pnpm test $(git diff --name-only)', 'pnpm test `cat list`', 'cd "$DIR" && pnpm test', 'GREP=login pnpm test:e2e', 'export E2E_SPEC=a.ts; pnpm test:e2e',
    'pnpm --filter nobody exec playwright test', 'pnpm --filter portal exec vitest run',
    'cd apps/two && npx vitest run',
    'pnpm test:smoke', 'pnpm test:watch', 'pytest', 'pnpm test "open quote',
  ]) assert.deepEqual(fulls(cmd, d), [], cmd);
  assert.deepEqual(fulls('cargo test parser', d, { fullRun: '', test: 'cargo test' }), []);
  assert.deepEqual(fulls('cargo build', d, { fullRun: '', test: 'cargo test' }), []);
});

test('full: what stands elsewhere in the line changes nothing', () => {
  const d = work(), one = ['test (shop)'], e2e = ['test:e2e (shop)'];
  for (const [cmd, names] of [
    [`cd ${d} && pnpm test 2>&1 | tail -50`, one],
    ['FOO=1 npm test > log.txt', one],
    ['timeout 1800 pnpm test:e2e &> /tmp/e2e.log', e2e],
    ['timeout -k 10 30m pnpm test:e2e >> /tmp/e2e.log 2>&1 &', e2e],
    ['nohup pnpm test:e2e < /dev/null > /tmp/e2e.log 2>&1 & echo "pid $!"', e2e],
    ['npm test 2>&- | tail -5', one],
    ['D="$(date +%s)"; npm test 2>&1 | tee "/tmp/$D.log" | grep -E "fail|pass"', one],
    ['git commit -qm "the test\nis red" && npm test', one],
    ["# it's the whole suite now\nnpm test # don't stop\npnpm test:e2e", [...one, ...e2e]],
    ["cat > /tmp/a.txt <<'EOF'\nit's a \"note\nnpm run build\nEOF\nnpm test | tail -3", one],
    ["python3 - <<'E'\nprint(\"it's\")\nE\npnpm lint | tail -2; npm test 2>&1 | grep -E \"Tests|FAIL\"", one],
    ['python3 - <<EOF && npm test\nprint(1)\nEOF\npnpm test:e2e', [...one, ...e2e]],
    ['FILES="a b"; echo $FILES; npm test', one],
    ['pnpm lint && pnpm test:e2e tests/a.spec.ts; npm test; for i in 1 2; do echo $i; done', one],
    ['(npm run typecheck && npm test) 2>&1 | tail -20', one],
    ['(npm test > /tmp/t.txt 2>&1; echo "unit $?") & (npm run build; echo $?) & wait', one],
    ['(cd apps/portal && timeout 280 pnpm test:e2e 2>&1 | tail -5); npm test', ['test:e2e (@shop/portal)', ...one]],
    ['(cd apps/portal && echo $(date) && pnpm test:e2e)', ['test:e2e (@shop/portal)']],
    ['{ time npm test > /tmp/t.txt 2>&1; echo "unit $?"; } 2>&1', one],
    ['time (npm test > /tmp/t.txt 2>&1; echo "test $?")', one],
    ['for i in 1 2 3; do npm test; done; if ! pnpm test:e2e; then echo red; fi', [...one, ...e2e]],
    ['/usr/bin/time -p npm test > $T/t.txt 2>&1; echo $?', one],
  ] as [string, string[]][]) assert.deepEqual(fulls(cmd, d), names, cmd);
  const sh = `cd ${d}\nnpx playwright test "$@"\n`;
  assert.deepEqual(fulls(`S=/tmp/none; cat > $S/x.sh <<'E'\n${sh}E\nbash $S/x.sh > $S/x.log`, d), e2e);
  assert.deepEqual(fulls(`S=/tmp/none; cat > $S/x.sh <<'E'\n${sh}E\nbash $S/x.sh login`, d), []);
  assert.deepEqual(fulls(`A=${d}; B=$A/apps; cd $B/portal && pnpm test:e2e; A=$(mktemp -d); cd $A && npm test`, d), ['test:e2e (@shop/portal)']);
  assert.deepEqual(pieces(`A=${d}; B=$A/apps; cd \${B}/portal && pnpm test:e2e`, '/').find((p) => p.words[1] === 'test:e2e')?.dir, path.join(d, 'apps/portal'));
  for (const cmd of ['cat <<A <<B\nx\nA\nnpm test\nB', 'cat <<EOF\nnpm test\n', 'npm test <<EOF\nx\nEOF']) assert.deepEqual(fulls(cmd, d), [], cmd);
  assert.equal(pieces('cd ~/shop && pnpm test', d)[0]?.dir, path.join(homedir(), 'shop'));
  assert.deepEqual(fulls('pnpm test:e2e; echo $?', d, { fullRun: 'pnpm build && pnpm test:e2e', test: '' }), e2e);
  const rules = { fullRun: 'make check; bash scripts/all.sh --slow', test: '' };
  assert.deepEqual(fulls(`cd ${d} && CI=1 timeout 1800 make check > /tmp/x.log 2>&1; echo "rc=$?"`, d, rules), ['make check']);
  assert.deepEqual(fulls("cat > n.txt <<'EOF'\nit's\nEOF\nnohup bash scripts/all.sh --slow &> all.log &", d, rules), ['bash scripts/all.sh --slow']);
});

test('an argument is harmless by its place only', () => {
  const d = work(), cargo = { fullRun: 'cargo test', test: '' };
  for (const cmd of ['cargo test 123', 'cargo test test', 'cargo test cargo', 'cargo test -- 4', 'cargo test --workers test']) assert.deepEqual(fulls(cmd, d, cargo), [], cmd);
  for (const cmd of ['npm test 2', 'npm test -- test', 'pnpm test:e2e --reporter=line 3', 'npx playwright test test', 'pnpm test:e2e --workers=4 4', 'pnpm test:e2e --trace login']) assert.deepEqual(fulls(cmd, d), [], cmd);
  for (const cmd of ['pnpm test:e2e --workers 4 --reporter line --retries=2', 'pnpm test:e2e --trace on --timeout 5000', 'npx playwright test --reporter list']) assert.deepEqual(fulls(cmd, d), ['test:e2e (shop)'], cmd);
  const dir = { fullRun: 'vitest run --dir tests', test: '' };
  assert.deepEqual(fulls('npx vitest run --dir tests --silent', d, dir), ['vitest run --dir tests']);
  for (const cmd of ['npx vitest run', 'npx vitest run --dir', 'npx vitest run tests --dir', 'npx vitest run --dir tests tests']) assert.deepEqual(fulls(cmd, d, dir), [], cmd);
});

test('a function that is only written down, and a branch that may not be taken, are no run', () => {
  const d = work(), s = tmp();
  const helpers = 'run_all() {\n  npm test\n}\nfunction browser {\n  if [ -n "$X" ]; then echo "}"; fi\n  pnpm test:e2e "${A:-}"\n}\none() ( npm test )\n';
  write(path.join(s, 'helpers.sh'), helpers);
  for (const c of [`source ${s}/helpers.sh`, `. ${s}/helpers.sh && ls`, helpers, 'f() { npm test; }; ls', 'f() { npm test']) assert.deepEqual(fulls(c, d), [], c);
  assert.deepEqual(fulls(`source ${s}/helpers.sh\npnpm test:e2e`, d), ['test:e2e (shop)']);
  write(path.join(s, 'pick.sh'), `cd ${d}\ncase "$1" in\n  all)\n    npm test\n    ;;\n  *) npm run build ;;\nesac\nif [ "$1" = all ]; then\n  npm test\nelse\n  pnpm test:e2e\nfi\n`);
  assert.deepEqual(fulls(`bash ${s}/pick.sh build`, d), []);
  assert.deepEqual(fulls('if npm test; then echo ok; fi; if [ -f x ]; then echo y; fi; pnpm test:e2e', d), ['test (shop)', 'test:e2e (shop)']);
});

test('what stands behind a condition or an `||` may not be taken', () => {
  const d = work(), one = ['test (shop)'];
  for (const c of [
    '[ -f x ] && npm test', '[[ -n "$A" && -f x ]] && npm test', 'test -f x && npm test', 'if [ -f x ] && npm test; then echo y; fi', '! [ -f x ] && npm run build && npm test',
    'npm run build || npm test', 'npm run build ||\n  npm test', '[ -f x ] || { npm run build; npm test; }', '[ -f x ] && (npm run build; npm test) 2>&1 | tail', '[ -f x ] && A=1 || npm test',
  ]) {
    assert.deepEqual(fulls(c, d), [], c);
    write(path.join(d, 'cond.sh'), `${c}\n`);
    assert.deepEqual(fulls('bash cond.sh', d), [], `in a script: ${c}`);
  }
  for (const c of [
    'cd . && npm test', 'npm run build && npm test', 'npm test || echo red', 'cd . || exit 1\nnpm test', '[ -f x ] || exit 1; npm test', '[ -f x ] || { echo no; exit 1; }\nnpm test',
    '([ -f x ] && echo y); npm test', '[ -f x ] && npm run build & npm test', 'npm run build &&\n  npm test',
  ]) assert.deepEqual(fulls(c, d), one, c);
});

test('what is other work in a command, and what is not', () => {
  const d = work(), other = (c: string): boolean => pieces(c, d).some((p) => p.other && fullRun(p, d, RULES) === '');
  write(path.join(d, 'env.sh'), '# settings\nexport PORT=4100\nexport URL="http://localhost"\n');
  write(path.join(d, 'plain.sh'), `#!/bin/bash\nset -euo pipefail\ncd ${d}\n. ./env.sh\nnpm test "$@"\n`);
  for (const c of [
    'npm test', 'cd . && CI=1 npm test 2>&1 | tee "$T/a.log" | grep -vE "a|b" | head -5; echo "rc=$?"', 'export A=1 B="x y"; D="$(cd "$(dirname "$0")" && pwd)"; N=$((1 + 2)); echo "$((3 + 4))"; A=$(date +%s); T="$(mktemp -d)"; npm test; sleep 5; tail -3 "$T/x"',
    '(npm test > /tmp/x 2>&1; echo $?) & wait', 'set -o pipefail; time npm test | cat', 'if npm test; then echo ok; else exit 1; fi', 'for i in 1 2; do npm test; done', '[ -f x ] || exit 1; npm test # ./upload.sh',
    'bash plain.sh', 'N=$(grep -c x "$T/a" | wc -l); npm test; echo "head $(cat $T/head)"', 'cat > a.txt <<E\n./upload.sh\nE\nnpm test', 'printf %s "it is; ./upload.sh"; npm test', 'npm test; git status --short; git diff --stat | head',
  ]) assert.ok(!other(c), c);
  for (const c of [
    'npm ci && npm test', 'npm test && ./upload.sh staging', 'npm run lint; npm test', 'psql -c "select 1"; npm test', '"$D/deploy.sh"; npm test', '$DEPLOY; npm test', 'npm test; [ -f x ] && ./upload.sh',
    'npm test; if [ -f x ]; then ./upload.sh; fi', 'npm test; A=$(./upload.sh)', 'npm test; echo "$(./upload.sh)"', 'npm test; echo "$(date; ./upload.sh)"', 'npm test; echo `./upload.sh`', 'A=1 ./upload.sh; npm test',
    'python3 - <<E\nprint(1)\nE\nnpm test', 'npm test; f() ( ./upload.sh ); f', 'npm test | ./upload.sh', 'npm test tests/a.test.ts; npm test', 'npm test; bash none.sh', 'npm test; . ./none.sh', 'npm test; sleep 600',
    'npm test; A="$("$D/x")"', 'npm test; A=$("$D/x")', 'npm test; echo "$( (./x) )"', 'npm test; git push', 'npm test; git push --cd x', `npm test; ./upload.sh ${'x '.repeat(1500)}`, 'npm test; cat <<A <<B\nx\nA\nB\n./upload.sh', 'elif=1; if true; then npm test; elif ./upload.sh; then echo; fi',
  ]) assert.ok(other(c), c);
});

test('a rare shape is in doubt, so it is no full run', () => {
  const d = work();
  write(path.join(d, 'round.sh'), 'run_all() (\n  case "$1" in\n    all)\n      npm test\n      ;;\n  esac\n)\n');
  assert.deepEqual(fulls('source round.sh', d), [], 'a function in round brackets with a case in it');
  assert.deepEqual(fulls('pytest --trace on-login.py', d, { fullRun: 'pytest', test: '' }), [], 'a file that looks like a value of --trace');
  assert.deepEqual(fulls('pytest --trace on-first-retry', d, { fullRun: 'pytest', test: '' }), ['pytest'], 'a real value of it');
  assert.deepEqual(fulls(`export TEST_FILES=${'a/b.test.ts,'.repeat(300)}; npm test`, d), [], 'a very long choice of files');
  const open = (c: string): boolean[] => pieces(c, d).filter((x) => fullRun(x, d, RULES) !== '').map((x) => x.bg);
  assert.deepEqual(open('npm test > run.log 2>&1 & sleep 1 & wait $!'), [true], 'it waits for another program');
  assert.deepEqual(open('npm test > run.log 2>&1 & sleep 1 & wait 2>/dev/null; echo ok'), [false], 'it waits for all');
  const t = performance.now();
  pieces(`echo function test${' '.repeat(150000)}x`, d);
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
});

test('two packages with one short name are two packages', () => {
  const d = work();
  for (const n of ['web', 'mobile']) write(path.join(d, `${n}/api/package.json`), JSON.stringify({ name: `@${n}/api`, scripts: { test: 'vitest run' } }));
  const rules = { fullRun: 'pnpm --filter @web/api test', test: '' };
  assert.deepEqual(fulls('pnpm --filter @web/api test', d, rules), ['test (@web/api)']);
  assert.deepEqual(fulls('cd web/api && pnpm test', d, rules), ['test (@web/api)']);
  for (const c of ['pnpm --filter @mobile/api test', 'pnpm --filter @shop/api test', 'pnpm --filter api test', 'cd mobile/api && pnpm test', 'pnpm --filter @mobile/api exec vitest run']) assert.deepEqual(fulls(c, d, rules), [], c);
  assert.deepEqual(fulls('pnpm --filter api test; pnpm --filter api exec vitest run', d), [], 'three have this short name: nobody knows which');
  assert.deepEqual(fulls('pnpm --filter @mobile/api exec vitest run', d), ['test (@mobile/api)']);
});

const GROUPS = { fullRun: 'node scripts/check-groups.mjs', test: '' };
test('a setting in front of the command: its value may hold a quote, a `$( … )` or backticks', () => {
  const d = work(), one = ['node scripts/check-groups.mjs'], run = 'node scripts/check-groups.mjs';
  for (const c of [
    `PW="$(npm root -g)/playwright" ${run}`, `PW=$(npm root -g)/playwright ${run}`, `PW="\`npm root -g\`/playwright" ${run}`, `PW=\`npm root -g\` ${run}`,
    `PW="$(npm root -g)" PORT="$(node pick-port.mjs)" ${run}`, `PW=/x PORT=$(node pick-port.mjs | tail -1) CI=1 ${run} 2>&1 | tail -5`,
    `env PW="$(npm root -g)" ${run}`, `env PW=$(npm root -g) timeout 900 ${run}`, `cd . && PW="$(npm root -g)" ${run} &`,
    `export PW="$(npm root -g)"; ${run}`, `export PW="$(npm root -g)" && ${run}`, `export PW=$(npm root -g || echo /x) && ${run}`, `PW="$(npm root -g)"; ${run}`,
    `PW="$(cd "$(dirname "$0")/.." && npm root)/playwright" ${run}`, `PW="$(echo ")" '(')" ${run}`, `PW="$(ls # it's )\n)" ${run}`, `N="$((1 + 2))" PW="$(cat <<'E'\nx)\nE\n)" ${run}`,
    `URL="postgres://localhost/a b" ${run}`, `URL='a b' ${run}`, `URL=$BASE/x ${run}`, `PATH="$PWD/bin:$PATH" ${run}`, `URL="\${BASE:-a b}" ${run}`, `${run} > "$(mktemp)"`, `${run} > run-$(date +%s).log`,
  ]) assert.deepEqual(fulls(c, d, GROUPS), one, c);
  for (const c of [
    `PW="$(npm root -g)" ${run} --only 4`, `PW=$(npm root -g) ${run} $(cat groups)`, `PW="$(npm root -g)" ${run} "$G"`, `${run} "$(cat groups)"`, `GROUP="$(cat g)" ${run}`, `PW="$(npm root -g)" E2E_SPEC="a b" ${run}`,
    `export TEST_FILES="$(git diff --name-only)"; ${run}`, `NODE_OPTIONS="--test-name-pattern=login page" ${run}`, `RUN_ARGS="$(cat args)" ${run}`, `EXTRA="--grep login" ${run}`, `EXTRA='-v -g login' ${run}`, `cd "$(git rev-parse --show-toplevel)/x" && ${run}`,
    `PW="$(npm root -g) ${run}`, `PW=$(npm root -g ${run}`, `PW=\`npm root -g ${run}`, `PW=$(case $X in a) ${run};; esac)`, `A=(x ${run})`, `A=\${X:-a ${run}}`, `[ -f x ] && PW="$(npm root -g)" ${run}`, `if [ -f x ]; then PW="$(npm root -g)" ${run}; fi`,
    `echo PW="$(npm root -g)" ${run}`, `git commit -m "PW=\\$(npm root -g) ${run}"`,
  ]) assert.deepEqual(fulls(c, d, GROUPS), [], c);
});

test('a full run inside a `$( … )` or backticks is one', () => {
  const d = work(), one = ['test (shop)'], s = tmp();
  write(path.join(s, 'all.sh'), `cd ${d}\nnpm test\n`);
  for (const c of [
    'OUT=$(npm test)', 'OUT="$(npm test 2>&1 | tail -5)"; echo "$OUT"', 'OUT=`npm test`', 'echo "`npm test`"', 'export OUT="$(npm test)"', 'TESTS="$(npm test)"', 'echo "$(echo "$(npm test)")"', 'if [ "$(npm test | tail -1)" = ok ]; then echo; fi',
    `OUT="$(cd ${d} && npm test)"`, 'OUT=$(CI="$(date)" npm test) ls', `S=${s}; OUT=$(bash $S/all.sh)`, `cat > /none/x.sh <<'E'\nnpm test\nE\nOUT="$(bash /none/x.sh)"`, 'for l in $(npm test); do echo $l; done', 'OUT=$(npm test) || echo red',
    'OUT=$(if true; then echo; fi; time npm test)', 'OUT=`(npm test)`', 'A="${B:-x}" OUT=$(npm test) ls',
  ]) assert.deepEqual(fulls(c, d), one, c);
  assert.deepEqual(fulls('OUT="$(npm test)" pnpm test:e2e', d), [...one, 'test:e2e (shop)']);
  assert.deepEqual(fulls('cd apps/portal && OUT=$(pnpm test:e2e)', d), ['test:e2e (@shop/portal)']);
  for (const c of [
    "echo '$(npm test)'", 'echo "\\$(npm test)"', 'git commit -m "\\`npm test\\` is red"', 'ls # $(npm test)', 'OUT=$(npm test tests/a.test.ts)', 'OUT=$(npm test -- --listTests)', '[ -f x ] && OUT=$(npm test)', 'npm run build || OUT="$(npm test)"',
    'if [ -f x ]; then OUT=$(npm test); fi', 'f() { OUT=$(npm test); }', 'cd "$X"; OUT=$(npm test)', 'export E2E_SPEC=a; OUT=$(npm test)', 'OUT=$([ -f x ] && npm test)', 'OUT="${OUT:-$(npm test)}"', 'OUT=${OUT:-$(npm test)}', 'echo $((3 + 4)) "$(echo npm test)"',
    'git commit -qm "$(cat <<\'EOF\'\nnpm test\n`npm test`\nEOF\n)"', 'OUT="$(npm test',
  ]) assert.deepEqual(fulls(c, d), [], c);
  const seen = (c: string) => pieces(c, d).filter((p) => fullRun(p, d, RULES) !== '').map((p) => [p.times, p.bg]);
  assert.deepEqual(seen('for i in 1 2 3; do OUT=$(npm test); done'), [[3, false]]);
  assert.deepEqual(seen('OUT=$(for i in 1 2; do npm test; done)'), [[2, false]]);
  assert.deepEqual(seen('OUT=$(npm test) &'), [[1, true]]);
  const other = (c: string): boolean => pieces(c, d).some((p) => p.other && fullRun(p, d, RULES) === '');
  for (const c of ['OUT="$(npm test 2>&1 | tail -5)"', 'PW="$(npm root -g)/playwright" npm test', 'PW=$(which playwright) npm test']) assert.ok(!other(c), c);
  for (const c of ['A="$(./upload.sh)" npm test', 'A=$(./upload.sh) npm test', 'A=`./upload.sh` npm test', '[ -f x ] && A=$(./upload.sh); npm test', `${'A=$(./x); '.repeat(40)}npm test; echo $(./upload.sh)`]) assert.ok(other(c), c);
});

test('ordinary commands, by the shapes of saved sessions: none is a full run', () => {
  const d = work();
  for (const cmd of [
    'node --test tests/groups/changes.test.ts',
    "node --test --test-name-pattern='two people' tests/groups/bill.test.ts 2>&1 | tail -30",
    'npx tsc --noEmit && node --test tests/a.test.ts tests/b.test.ts; echo "exit $?"',
    'npm run typecheck 2>&1 | tail -5; echo "tc=$?"',
    'npm run build > /tmp/b.log 2>&1 && npm run build:groups >> /tmp/b.log 2>&1; echo build $?',
    'for i in 1 2 3; do node --test tests/a.test.ts | grep -c "^not ok"; done',
    'PLAYWRIGHT_MODULE="$(npm root -g)/playwright" node scripts/check-groups.mjs --only 4 2>&1 | tail -40',
    'git add tests && git commit -q -m "test(09): npm test\nnpm test\n is red first"',
    "cat > /tmp/run.sh <<'EOF'\nnpm test\nEOF",
    "python3 - <<'EOF'\nimport os\nnpm test\nEOF\ngit status --short",
    'grep -rn "npm test" package.json docs | head; sed -n 1,40p tests/a.test.ts',
    'grep -n \'"test"\\|"test:e2e"\' package.json',
    'cat package.json | grep test',
    'git log --oneline --grep test | head -14; git diff --stat -- tests',
    'ls tests/ e2e/ 2>/dev/null; wc -l tests/*.ts',
    'pkill -f "playwright test"; sleep 1; lsof -nP -iTCP:3101 -sTCP:LISTEN || echo free',
    'npm run preview > /tmp/prev.log 2>&1 & echo $! > /tmp/prev.pid; sleep 5; tail -8 /tmp/prev.log',
    'curl -s http://localhost:3101/test | head -c 300',
    'mv tests/a.test.ts /tmp/ && git checkout -q HEAD~1 -- src && node --test tests/b.test.ts',
    'node -e "console.log(require(\'./package.json\').scripts.test)"',
    'which playwright; npx playwright --version; npx playwright install chromium',
    'gsdt-rules skill gsdt-quality --part build | head -80; gsdt-finish 3',
    'npm install --save-dev vitest && npm ls vitest',
    'cp tests/a.test.ts tests/b.test.ts; diff tests/a.test.ts tests/b.test.ts # npm test',
    'bash -n scripts/test-all.sh; chmod +x scripts/test-all.sh',
  ]) assert.deepEqual(fulls(cmd, d), [], cmd);
});

test('a very long command is read quickly', () => {
  const d = work();
  for (const [part, end, front] of [
    ['x', ''], ['1', ''], [')', 'x'], ['(', ''], ['"', ''], ['"\\', ''], ["'a", ''], ['$', ''], ['$A', '', 'A=/some/long/word/of/this/command; '], ['A=b ', '"'], ['A=', ''], ['A=$A$A;', '$A', 'A=ab;'],
    ['> ', ''], ['<', ''], ['<<', ''], ['<<A ', ''], ['<<A\n', ''], ['<<A\nA\n', ''], ["<<'a", ''], ['A', '"', 'printf %s "test <<'], [' ', 'x'], ['\n', ''], ['time -p 1 ', '!'], ['npm test;', ''],
    ['f() {', ''], ['f() { a; }\n', ''], ['a ', '('], ['case ', ''], ['for a in b;', ''], ['node_modules/', ''], ['sh a.sh;', ''], ['wait;', ''], ['done;', ''], ['fi;', ''], ['# ', ''], ['-', ''], ['pnpm --filter ', ''], ['$(', ''], ['$(date) ', 'A'], ['$(', '"', '"'], ['[ a ] && ', ''], ['a || {', ''], ['export ', ''], ['`', ''],
    ['$(x)', ''], ['$(x) ', 'A'], ['`x`;', ''], ['$(a "', ''], ["$(a '", ''], ['"$(', ''], ['A="$(x)" ', 'npm test'], ['A=$(./x);', ''], ['A="b" ', '('], ['$((', ''], ['$(# ', ''], ['\\', '`'], ['$(', ')'.repeat(50000)],
  ] as [string, string, string?][]) {
    write(path.join(d, 'a.sh'), 'npm run build\n'.repeat(5000));
    const command = (front ?? '') + part.repeat(100000 / part.length) + end, t = performance.now();
    for (const p of pieces(command, d).slice(0, 50)) fullRun(p, d, RULES);
    assert.ok(performance.now() - t < 2000, `${JSON.stringify(part)}: ${Math.round(performance.now() - t)} ms`);
  }
});

test('one script that is called plainly is looked into, not deeper', () => {
  const d = work(), s = tmp();
  write(path.join(s, 'one.sh'), `#!/usr/bin/env bash\nset -euo pipefail\ncd ${d}\nLOG=/tmp/x.log\n# again\npnpm --filter portal run test:e2e \\\n  --reporter=line > "$LOG" 2>&1\n`);
  write(path.join(s, 'two.sh'), `bash ${s}/one.sh\n`);
  write(path.join(s, 'args.sh'), `cd ${d}\npnpm test "$@"\n`);
  for (const c of [`bash ${s}/one.sh`, `${s}/one.sh`, `nohup sh ${s}/one.sh &`]) assert.deepEqual(fulls(c, d), ['test:e2e (@shop/portal)'], c);
  for (const c of [`bash ${s}/two.sh`, `bash ${s}/args.sh tests/a.spec.ts`, `bash ${s}/none.sh`, `cat ${s}/one.sh`]) assert.deepEqual(fulls(c, d), [], c);
});

test('all scripts of one command are read up to one limit together, each once', () => {
  const d = work(), long = 'npm run build\n'.repeat(6000); // 84,000 characters
  for (const n of ['a', 'b', 'c']) write(path.join(d, `${n}.sh`), `npm test\n${long}`);
  write(path.join(d, 'huge.sh'), `npm test\n${long.repeat(3)}`);
  assert.deepEqual(fulls('bash huge.sh; npm test', d), ['test (shop)'], 'too long: not looked into');
  assert.deepEqual(fulls('bash a.sh; bash b.sh; bash c.sh', d).length, 2, 'the third is past the limit');
  assert.deepEqual(fulls('bash a.sh; bash a.sh; bash b.sh; bash a.sh', d).length, 4, 'the same one is read once');
  assert.ok(pieces('bash c.sh; bash huge.sh', d).some((p) => p.words[1] === 'huge.sh' && p.other), 'then it is other work');
});

test('full_run names the commands itself; a background start is seen', () => {
  const d = work();
  const rules = { fullRun: 'make check; pnpm --filter portal run test:e2e; bash scripts/all.sh', test: 'npm test' };
  assert.deepEqual(fulls('make check', d, rules), ['make check']);
  assert.deepEqual(fulls('cd apps/portal && npm run test:e2e', d, rules), ['test:e2e (@shop/portal)']);
  assert.deepEqual(fulls('bash scripts/all.sh', d, rules), ['bash scripts/all.sh']);
  assert.deepEqual(fulls('npm test', d, rules), [], 'only what full_run names');
  assert.deepEqual(fulls('make check-one', d, rules), []);
  assert.deepEqual(['pnpm test > x 2>&1 &', 'pnpm test 2>&1', 'pnpm dev & pnpm test'].map((c) => pieces(c, d).find((r) => r.words[1] === 'test')?.bg), [true, false, false]);
  assert.deepEqual(fullRunNames(d, RULES), ['test (shop)', 'test:e2e (shop)']);
  assert.deepEqual(fullRunNames(d, rules), ['make check', 'test:e2e (@shop/portal)', 'bash scripts/all.sh']);
});

// ── the count, through the hook ──────────────────────────────────────────────

const E2E = 'pnpm --filter portal run test:e2e';
/** a set-up repo with the workspace in it, and one session */
function session(conf = 'base = main\n') {
  const dir = work();
  write(path.join(dir, '.gsd.conf'), conf);
  write(path.join(dir, 'src/page.ts'), 'export const a = 1;\n');
  const git = (...a: string[]): string => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main'), git('add', '-A'), git('commit', '-qm', 'one');
  const rec = path.join(tmp(), 's.jsonl');
  writeFileSync(rec, '');
  let n = 0;
  const call = (event: string, id: string, command: string, more: Line = {}): HookAnswer =>
    fullRunHook(JSON.stringify({ session_id: 's', transcript_path: rec, cwd: dir, hook_event_name: event, tool_name: 'Bash', tool_use_id: id, ...more, tool_input: { command, ...(more.tool_input as Line) } }));
  /** starts a command; when it goes on, it takes `min` minutes */
  const run = (command: string, min: number, more: { cwd?: string; out?: string; error?: string } = {}): HookAnswer => {
    const id = `t${n++}`, cwd = more.cwd ?? dir;
    const r = call('PreToolUse', id, command, { cwd });
    if (r.rc !== 0) return r;
    const end = more.error === undefined ? { tool_response: { stdout: more.out ?? '', stderr: '' } } : { error: more.error };
    assert.deepEqual(call(more.error === undefined ? 'PostToolUse' : 'PostToolUseFailure', id, command, { cwd, duration_ms: min * 60000, ...end }), { rc: 0, stdout: '', stderr: '' });
    return r;
  };
  const tell = (line: Line): void => appendFileSync(rec, `${JSON.stringify(line)}\n`);
  const later = (min: number): string => new Date(Date.now() + min * 60000).toISOString();
  const type = (text = 'full run ok', more: Line = { origin: human, promptSource: 'typed' }): void => tell({ ...said(0, text, more), timestamp: later(0.01) });
  return { dir, git, rec, call, run, tell, type, later, edit: (t: string) => writeFileSync(path.join(dir, 'src/page.ts'), t) };
}
const goes = (r: HookAnswer, why = ''): void => assert.deepEqual(r, { rc: 0, stdout: '', stderr: '' }, why);
const held = (r: HookAnswer, re: RegExp): void => (assert.equal(r.rc, 2, 'refused'), assert.match(r.stderr, re));

test('first: as today. second: a reason. third: the owner\'s typed yes, good for one run', () => {
  const s = session();
  goes(s.run(E2E, 19, { error: 'Exit code 1\n  3 failed\n  120 passed (19.0m)' }));
  held(s.run(E2E, 19), /already ran on the same code \(tracked and new files\): 19 min, 3 failed, 120 passed\.[^]*Test only what failed first[^]*FULL_RUN_WHY=/);
  held(s.run(`FULL_RUN_WHY="" ${E2E}`, 19), /FULL_RUN_WHY=/);
  goes(s.run(`FULL_RUN_WHY="the port was taken by a crashed server" ${E2E}`, 21));
  const third = s.run(`FULL_RUN_WHY="to see it again" ${E2E}`, 20);
  held(third, /ran 2 times on the same code \(tracked and new files\)\. Only the owner/);
  assert.match(third.stderr, /The full test run test:e2e \(@shop\/portal\) ran twice on the same code \(19 min, 3 failed, 120 passed; 21 min\)\. I want to start it once more, because: to see it again\. The narrow way .* type: full run ok\n.*in the terminal/);
  s.type('full run ok', { origin: { kind: 'peer' }, promptSource: 'system' });
  held(s.run(E2E, 20), /Only the owner/);
  s.type();
  goes(s.run(E2E, 20), 'the yes');
  held(s.run(E2E, 20), /ran 3 times/);
  assert.match(readFileSync(path.join(s.dir, '.git/gsdt-full-runs.jsonl'), 'utf8'), /"why":"the port was taken by a crashed server"/);
});

test('one yes is good for one run, also with two suites waiting; a run cut short gives it back; other code in another worktree has its own count', () => {
  const s = session();
  const thrice = (command: string, cwd = s.dir): HookAnswer => (goes(s.run(command, 9, { cwd })), goes(s.run(`FULL_RUN_WHY=crash ${command}`, 9, { cwd })), s.run(command, 9, { cwd }));
  held(thrice(E2E), /Only the owner/);
  held(thrice('npm test'), /Only the owner/);
  s.type();
  goes(s.run(E2E, 1), 'cut short after a minute');
  goes(s.run(E2E, 9), 'the same yes');
  held(s.run('npm test', 9), /Only the owner/);
  const wt = path.join(tmp(), 'wt');
  s.git('worktree', 'add', '-q', wt);
  write(path.join(wt, 'src/page.ts'), 'export const b = 1;\n');
  goes(s.run(E2E, 9, { cwd: wt }), 'other code');
  // two worktrees wait for the same yes: it opens one
  held(thrice('pnpm test:e2e', wt), /Only the owner/);
  s.type();
  goes(s.run('pnpm test:e2e', 9, { cwd: wt }));
  held(s.run('npm test', 9), /Only the owner/);
});

test('one count for all worktrees: a builder in its own, the main one after it, and it stays when the worktree is gone', () => {
  const s = session(), a = path.join(tmp(), 'a'), b = path.join(tmp(), 'b');
  s.git('worktree', 'add', '-q', '--detach', a), s.git('worktree', 'add', '-q', '--detach', b);
  // two helpers of one session: each says its own agent and the record of the session (seen live, 2026-12-30)
  goes(s.call('PreToolUse', 'h1', E2E, { cwd: a, agent_id: 'one' }));
  goes(s.call('PostToolUse', 'h1', E2E, { cwd: a, agent_id: 'one', duration_ms: 9 * 60000, tool_response: { stdout: '12 passed' } }));
  s.git('worktree', 'remove', '--force', a);
  held(s.run(E2E, 9), /already ran on the same code \(tracked and new files\) in the worktree a: 9 min, 12 passed/);
  goes(s.run(`FULL_RUN_WHY=crash ${E2E}`, 9));
  held(s.run(E2E, 9, { cwd: b }), /ran 2 times[^]*Only the owner/);
});

test('the run of another session in another worktree asks for a reason at most, and never holds as still running', () => {
  const s = session(), a = path.join(tmp(), 'a'), other = { cwd: a, transcript_path: path.join(tmp(), 'other.jsonl'), session_id: 'other' };
  s.git('worktree', 'add', '-q', '--detach', a);
  for (const id of ['o1', 'o2']) {
    goes(s.call('PreToolUse', id, id === 'o1' ? E2E : `FULL_RUN_WHY=crash ${E2E}`, other));
    goes(s.call('PostToolUse', id, E2E, { ...other, duration_ms: 9 * 60000, tool_response: {} }));
  }
  held(s.run(E2E, 9), /already ran[^]*FULL_RUN_WHY=/);
  goes(s.run(`FULL_RUN_WHY="mine has another database" ${E2E}`, 9));
  goes(s.run(`FULL_RUN_WHY="and once more" ${E2E}`, 9), 'its own second one: the two of the other session do not count for the owner');
  held(s.run(`FULL_RUN_WHY="and again" ${E2E}`, 9), /ran 2 times[^]*Only the owner/);
  const t = session(), c = path.join(tmp(), 'c'), far = { cwd: c, transcript_path: path.join(tmp(), 'far.jsonl'), session_id: 'far' };
  t.git('worktree', 'add', '-q', '--detach', c);
  goes(t.call('PreToolUse', 'bg', E2E, far)), goes(t.call('PostToolUse', 'bg', E2E, { ...far, duration_ms: 1000, tool_response: { backgroundTaskId: 'b1' } }));
  const r = t.run(E2E, 9);
  held(r, /already ran/);
  assert.doesNotMatch(r.stderr, /still running/);
});

test('a new worktree with the name of a removed one does not take over its runs; the last run is the last by time', () => {
  const s = session(), a = path.join(tmp(), 'a'), as = (name: string): Line => ({ cwd: a, transcript_path: path.join(tmp(), `${name}.jsonl`), session_id: name });
  const ran = (id: string, min: number, more: Line, command = E2E): void => {
    goes(s.call('PreToolUse', id, command, more));
    goes(s.call('PostToolUse', id, E2E, { ...more, duration_ms: min * 60000, tool_response: {} }));
  };
  const add = (): string => s.git('worktree', 'add', '-q', '--detach', a);
  add();
  const old = as('old'), young = as('young');
  ran('o1', 9, old), ran('o2', 9, old, `FULL_RUN_WHY=crash ${E2E}`);
  s.git('worktree', 'remove', '--force', a), add();
  ran('n1', 9, young, `FULL_RUN_WHY="another folder" ${E2E}`);
  ran('n2', 9, young, `FULL_RUN_WHY=crash ${E2E}`);
  // an old log beside the new one: its lines are read after those of the shared one, and are older
  const log = path.join(s.dir, '.git/gsdt-full-runs.jsonl'), t = session(), [one, two] = [1, 2].map((n) => ({ id: `x${n}`, suites: {} as Line, state: '', at: Date.now() - n * 60000, bg: false, record: t.rec, ms: (9 + n) * 60000, found: '' }));
  const like = JSON.parse(readFileSync(log, 'utf8').split('\n')[0] as string) as { suites: Line; state: string };
  t.git('worktree', 'add', '-q', '--detach', path.join(tmp(), 'b'));
  goes(t.call('PreToolUse', 'probe', E2E));
  const state = (JSON.parse(readFileSync(path.join(t.dir, '.git/gsdt-full-runs.jsonl'), 'utf8').split('\n')[0] as string) as { state: string }).state;
  const lineOf = (x: object | undefined): string => `${JSON.stringify({ ...x, suites: like.suites, state })}\n`;
  writeFileSync(path.join(t.dir, '.git/gsdt-full-runs.jsonl'), lineOf({ ...one, wt: '.' })), writeFileSync(path.join(t.dir, '.git/worktrees/b/gsdt-full-runs.jsonl'), lineOf(two));
  held(t.run(E2E, 9), /ran twice on the same code \(11 min; 10 min\)/);
});

test('the logs of before, one in each worktree, are still read; what is older than 14 days is not', () => {
  const s = session(), a = path.join(tmp(), 'a');
  s.git('worktree', 'add', '-q', '--detach', a);
  goes(s.run(E2E, 9));
  const log = path.join(s.dir, '.git/gsdt-full-runs.jsonl'), old = path.join(s.dir, '.git/worktrees/a/gsdt-full-runs.jsonl');
  const lines = readFileSync(log, 'utf8').replace(/,"wt":"[^"]*"/g, '');
  rmSync(log), writeFileSync(old, lines);
  held(s.run(E2E, 9), /already ran on the same code \(tracked and new files\) in the worktree a: 9 min/);
  writeFileSync(old, lines.replace(/"at":(\d+)/g, (_x, t: string) => `"at":${Number(t) - 15 * 24 * 3600_000}`));
  goes(s.run(E2E, 9));
});

test('a change of code starts the count again; a commit, a plan or a document does not', () => {
  const s = session();
  goes(s.run(E2E, 9));
  write(path.join(s.dir, '.planning/STATE.md'), 'x'), write(path.join(s.dir, 'docs/a.txt'), 'x'), write(path.join(s.dir, 'README.md'), 'x');
  held(s.run(E2E, 9), /already ran/);
  s.edit('export const a = 2;\n');
  goes(s.run(E2E, 9), 'new code');
  s.git('add', '-A'), s.git('commit', '-qm', 'two');
  held(s.run(E2E, 9), /already ran/);
  write(path.join(s.dir, 'src/new.ts'), '1');
  goes(s.run(E2E, 9), 'a new file');
  rmSync(path.join(s.dir, 'src/new.ts'));
  held(s.run(E2E, 9), /already ran/);
  rmSync(path.join(s.dir, 'src/page.ts'));
  goes(s.run(E2E, 9), 'a file gone');
});

test('under 3 minutes never counts; each suite has its own count; a focused run is never held', () => {
  const s = session();
  for (let i = 0; i < 4; i++) goes(s.run(E2E, 2.9));
  goes(s.run(E2E, 9)), goes(s.run('pnpm test', 9)), goes(s.run('pnpm test:e2e', 9), 'the root\'s own');
  for (let i = 0; i < 4; i++) goes(s.run(`${E2E} tests/login.spec.ts`, 9));
  held(s.run('cd apps/portal && npx playwright test --reporter=line', 9), /already ran/);
});

test('the numbers of node --test are read too', () => {
  const s = session(), out = (pass: number, fail: number, mark = 'ℹ'): string => `✔ a sum (1ms)\n${mark} tests 13\n${mark} pass ${pass}\n${mark} fail ${fail}\n${mark} skipped 0\n`;
  goes(s.run('npm test', 5, { error: `Exit code 1\n${out(12, 1)}` }));
  held(s.run('npm test', 5), /5 min, 1 failed, 12 passed\./);
  s.edit('export const a = 2;\n');
  goes(s.run('npm test', 5, { out: out(13, 0, '#') }));
  held(s.run('npm test', 5), /5 min, 13 passed\./);
  const q = session();
  goes(q.run('npm test', 0.3, { out: out(13, 0) }));
  goes(q.run('npm ci && npm test', 5));
  goes(q.run('npm test', 0.3), 'known to be quick: the time was that of npm ci');
});

test('a quick suite is not held for the time of another check in the same command, once it is known to be quick', () => {
  const s = session();
  goes(s.run('npm test 2>&1 | tail -8; node scripts/check-pages.mjs --all', 12));
  held(s.run('npm test', 1), /already ran/); // nobody knows yet whose time it was
  goes(s.run('FULL_RUN_WHY="it takes seconds" npm test', 0.2, { out: '12 passed (3s)' }));
  for (const other of ['node scripts/check-pages.mjs --all', 'X="$(npm root -g)" node scripts/check-pages.mjs', 'pnpm test:e2e tests/login.spec.ts']) {
    goes(s.run(`npm test 2>&1 | tail -8; ${other}; git log --grep test | head`, 12));
  }
  goes(s.run('npm test', 12), 'alone, and long: it counts');
  held(s.run('npm test; node scripts/check-pages.mjs', 12), /already ran/);
  s.edit('export const a = 2;\n');
  goes(s.run('cd . && npm test 2>&1 | tail -5; echo "test $?"; cat /tmp/e2e.log', 12), 'no other work in it');
  held(s.run('npm test', 9), /already ran/);
});

test('the time of other work never leads to the owner: a reason at most, until the suite alone is known to be as long', () => {
  const s = session();
  goes(s.run('npm ci && npm test', 260 / 60, { out: '12 passed' }));
  held(s.run('npm test', 1), /already ran on the same code \(tracked and new files\): 4 min for the tests together with other work, 12 passed\.[^]*FULL_RUN_WHY=/);
  const u = session();
  goes(u.run('npm test && ./upload.sh staging', 5));
  for (const to of ['prod', 'staging', 'prod', 'eu']) {
    held(u.run(`npm test && ./upload.sh ${to}`, 5), /already ran[^]*together with other work[^]*FULL_RUN_WHY=/);
    goes(u.run(`FULL_RUN_WHY="another place" npm test && ./upload.sh ${to}`, 5), 'never the owner');
  }
  // one run of the suite alone, as long, on any code: from now on each start on the same code counts
  u.edit('export const a = 2;\n');
  goes(u.run('npm test 2>&1 | tail -3', 4));
  goes(u.run('FULL_RUN_WHY=crash npm test && ./upload.sh prod', 5));
  held(u.run('FULL_RUN_WHY=crash npm test && ./upload.sh eu', 5), /Only the owner[^]*ran twice on the same code \(4 min; 5 min for the tests together with other work\)/);
  // a run alone whose time nobody knows is no proof
  const v = session();
  goes(v.run('npm test > /tmp/x.log &', 0));
  for (let i = 0; i < 3; i++) goes(v.run('FULL_RUN_WHY="gone" npm ci && npm test', 5));
});

test('a script that full_run names is one suite, whatever it does inside', () => {
  const s = session('base = main\nfull_run = bash scripts/all.sh\n');
  write(path.join(s.dir, 'scripts/all.sh'), 'npm ci\nnpm run lint\nnpm test\nnode "x.js" --check\n');
  goes(s.run('bash scripts/all.sh | tail -3', 9)), goes(s.run('FULL_RUN_WHY=crash bash scripts/all.sh', 9));
  held(s.run('FULL_RUN_WHY=crash bash scripts/all.sh', 9), /Only the owner[^]*\(9 min; 9 min\)/);
});

test('a start that never ran does not count, and is not still running', () => {
  const s = session();
  for (const c of [E2E, `${E2E} > /tmp/x.log 2>&1 &`]) {
    for (let i = 0; i < 3; i++) goes(s.call('PreToolUse', `n${i}${c.length}`, c, { tool_input: { run_in_background: true } }), 'refused at the prompt: no word after it');
  }
  goes(s.run(`${E2E} > /tmp/x.log 2>&1 &`, 0));
  held(s.run(E2E, 9), /still running/);
});

test('a record that cannot be read when the yes is asked for: the run goes, and one line says so', () => {
  const s = session();
  goes(s.run(E2E, 9)), goes(s.run(`FULL_RUN_WHY=crash ${E2E}`, 9)), held(s.run(E2E, 9), /Only the owner/);
  rmSync(s.rec);
  const r = s.call('PreToolUse', 'z', E2E);
  assert.equal(r.rc, 0);
  assert.match(r.stdout, /not counted for this command \(the session's record cannot be read.*\); it runs/);
});

test('a background run: counts as long, unless the record shows an early end; a run with no known end is not started twice', () => {
  const s = session();
  const start = (id: string, command = E2E): HookAnswer => {
    const r = s.call('PreToolUse', id, command, { tool_input: { run_in_background: true } });
    if (r.rc === 0) goes(s.call('PostToolUse', id, command, { duration_ms: 20, tool_input: { run_in_background: true }, tool_response: { stdout: '', backgroundTaskId: `b${id}` } }));
    return r;
  };
  const news = (id: string, min: number, status: string): void => s.tell({ type: 'queue-operation', operation: 'enqueue', timestamp: s.later(min), content: `<task-notification>\n<task-id>b${id}</task-id>\n<status>${status}</status>\n<summary>"x" failed with exit code 1</summary>` });
  goes(start('1')), news('1', 1, 'killed');
  goes(start('2')), s.tell({ type: 'user', timestamp: s.later(2), message: { content: [{ type: 'tool_result', content: '{"message":"Successfully stopped task: b2 (x)"}' }] } });
  goes(start('3'), 'the first two were stopped early'), news('3', 14, 'failed');
  held(start('4'), /already ran on the same code \(tracked and new files\): 14 min, exit code 1\./);
  goes(start('5', `FULL_RUN_WHY=crash ${E2E}`));
  news('5', 12, 'completed'), held(start('6'), /ran 2 times/);
  // no end in the record: still running, or gone; for two hours, and a reason always opens it
  goes(start('7', 'pnpm test:e2e'));
  held(start('8', 'pnpm test:e2e'), /is still running, or its end is not known: wait for it.*FULL_RUN_WHY=/);
  goes(start('9', 'FULL_RUN_WHY="the machine crashed" pnpm test:e2e'));
  goes(s.run('pnpm test > /dev/null 2>&1 &', 0), '`&` in the shell');
  held(s.run('pnpm test', 9), /still running, or its end is not known/);
  const log = path.join(s.dir, '.git/gsdt-full-runs.jsonl');
  writeFileSync(log, readFileSync(log, 'utf8').replace(/"at":\d+/g, `"at":${Date.now() - 121 * 60000}`));
  held(s.run('pnpm test', 9), /already ran on the same code \(tracked and new files\): time not known/);
});

test('the sh in front of it: Node starts for whatever may be a full run, not for the rest', () => {
  const guard = write(path.join(tmp(), 'guard'), '#!/bin/sh\ncat >/dev/null; echo "$@"\n');
  chmodSync(guard, 0o755);
  const asks = (command: string, more: Line = {}): boolean => {
    const input = JSON.stringify({ tool_name: 'Bash', cwd: '/x/tests', hook_event_name: 'PreToolUse', tool_input: { command, description: 'x' }, ...more });
    return execFileSync('sh', ['-c', fullRunCmd(guard)], { input, encoding: 'utf8' }).trim() === '--full-run --global';
  };
  for (const c of ['cd x && pnpm test 2>&1 | tail -50', 'yarn e2e', 'npx jest', 'npx playwright test', 'make', './gradlew check', 'mvn verify', 'bash run', '$D/full.sh', 'tox', 'cargo test', 'sh all']) assert.ok(asks(c), c);
  for (const c of ['git status --short', 'ls -la src', 'sed -n 1,40p src/a.ts', 'node -e "1"']) assert.ok(!asks(c), c);
  assert.ok(!asks('git status', { tool_response: { stdout: 'npm test' } }), 'the output is not looked at');
  assert.ok(!asks('git status', { error: 'npm test' }), 'nor the error');
  // a big command: quick, and no Node for an ordinary one
  const big = 'echo é word "q" '.repeat(13000), quick = (c: string, more?: Line): boolean => {
    const t = performance.now(), r = asks(c, more), ms = performance.now() - t;
    assert.ok(ms < 1500, `${Math.round(ms)} ms`);
    return r;
  };
  assert.ok(!quick(big)), assert.ok(!quick(big, { tool_response: { stdout: big } })), assert.ok(!quick('git status', { error: big }));
  assert.ok(quick(`${big}; npm test`)), assert.ok(quick(`${big}; npm test`, { tool_response: { stdout: big } }));
});

test('the whole way, as Claude calls it: the `sh`, the guard, the count, for a setting with a `$( … )` in front', () => {
  const s = session('base = main\nfull_run = node scripts/check-groups.mjs\n'), sh = fullRunCmd(path.resolve('bin/gsdt-worktree-guard')), run = 'node scripts/check-groups.mjs';
  let n = 0;
  const hook = (event: string, id: string, command: string, more: Line = {}) =>
    spawnSync('sh', ['-c', sh], { encoding: 'utf8', input: JSON.stringify({ transcript_path: s.rec, cwd: s.dir, hook_event_name: event, tool_name: 'Bash', tool_use_id: id, tool_input: { command }, ...more }) });
  const start = (command: string): string => {
    const id = `h${n++}`, r = hook('PreToolUse', id, command);
    if (r.status === 0) hook('PostToolUse', id, command, { duration_ms: 9 * 60000, tool_response: { stdout: '' } });
    return `${r.status} ${r.stdout}${r.stderr}`;
  };
  assert.equal(start(`PW="$(npm root -g)/playwright" ${run}`), '0 ');
  for (const c of [`PW=$(npm root -g) ${run}`, `PW="\`npm root -g\`" ${run}`, `env PW="$(npm root -g)" ${run}`, `OUT="$(${run} 2>&1 | tail -5)"`]) assert.match(start(c), /^2 BLOCKED: the full run node scripts\/check-groups\.mjs already ran on the same code[^:]*: 9 min\./, c);
  assert.equal(start(`PW="$(npm root -g)/playwright" ${run} --only 4`), '0 ', 'a part of it');
  assert.equal(start(`FULL_RUN_WHY="a crash" PW="$(npm root -g)/playwright" ${run}`), '0 ');
  assert.match(start(`FULL_RUN_WHY="again" PW="$(npm root -g)/playwright" ${run}`), /^2 BLOCKED:.* ran 2 times .*Only the owner/, 'asking npm for its folder is no other work');
});

test('one yes, one run: two that start at the same moment, here and in another worktree', () => {
  const s = session(), wt = path.join(tmp(), 'wt');
  s.git('worktree', 'add', '-q', wt);
  write(path.join(wt, 'src/page.ts'), 'export const b = 1;\n');
  const twice = (cwd: string): void => (goes(s.run(E2E, 9, { cwd })), goes(s.run(`FULL_RUN_WHY=crash ${E2E}`, 9, { cwd })), held(s.run(E2E, 9, { cwd }), /Only the owner/));
  twice(s.dir), twice(wt);
  s.type();
  goes(s.call('PreToolUse', 'one', E2E), 'takes the yes, and is not over');
  held(s.call('PreToolUse', 'two', E2E), /Only the owner/);
  held(s.call('PreToolUse', 'three', E2E, { cwd: wt }), /Only the owner/);
  goes(s.call('PostToolUse', 'one', E2E, { duration_ms: 60000, tool_response: {} }));
  goes(s.call('PreToolUse', 'four', E2E, { cwd: wt }), 'cut short after a minute: the yes is free again');
  held(s.call('PreToolUse', 'five', E2E), /Only the owner/);
  // the one that holds it never says how it ended: the owner types again
  s.type();
  goes(s.call('PreToolUse', 'six', E2E));
});

test('many processes reach for one yes: one gets it', async () => {
  const s = session();
  goes(s.run(E2E, 9)), goes(s.run(`FULL_RUN_WHY=crash ${E2E}`, 9)), held(s.run(E2E, 9), /Only the owner/);
  s.type();
  const input = (id: string): string => JSON.stringify({ transcript_path: s.rec, cwd: s.dir, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: id, tool_input: { command: E2E } });
  const code = `import { main } from ${JSON.stringify(pathToFileURL(path.resolve('src/full-run.ts')).href)}; process.exit(main());`;
  const codes = await Promise.all([1, 2, 3, 4, 5].map((n) => new Promise<number | null>((done) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'ignore', 'ignore'] });
    c.on('close', done), c.stdin.end(input(`p${n}`));
  })));
  assert.deepEqual(codes.sort(), [0, 2, 2, 2, 2]);
});

test('every suite in a command has to pass by itself', () => {
  const s = session(), both = `npm test; ${E2E}`;
  goes(s.run(E2E, 9)), goes(s.run('npm test', 9)), s.edit('export const a = 2;\n'); // each alone is long
  goes(s.run(both, 20)), goes(s.run(`FULL_RUN_WHY=crash ${both}`, 20));
  held(s.run(both, 20), /The full test run test \(shop\) ran twice[^]*The full test run test:e2e \(@shop\/portal\) ran twice/);
  s.type();
  held(s.run(`${both}; ${E2E}`, 30), /starts the full run test:e2e \(@shop\/portal\) 2 times on the same code\. Start it once/);
  goes(s.run(both, 20), 'the yes is still there');
  const t = session();
  for (const c of [E2E, 'npm test']) goes(t.run(c, 9)), goes(t.run(`FULL_RUN_WHY=crash ${c}`, 9));
  held(t.run(E2E, 9), /Only the owner/), t.type();
  held(t.run(both, 20), /Only the owner/); // nobody was asked about the other one yet
  goes(t.run(E2E, 9));
  const u = session();
  goes(u.run(E2E, 9)), goes(u.run(`FULL_RUN_WHY=crash ${E2E}`, 9)), goes(u.run('npm test', 9));
  held(u.run(E2E, 9), /Only the owner/), u.type();
  held(u.run(both, 20), /test \(shop\) already ran[^]*FULL_RUN_WHY=/);
});

test('a background start that fails at once is over; only a shell `&` stays open, and not after `wait`', () => {
  const s = session(), bg = { tool_input: { run_in_background: true } };
  for (let i = 0; i < 4; i++) {
    goes(s.call('PreToolUse', `f${i}`, E2E, bg));
    goes(s.call('PostToolUseFailure', `f${i}`, E2E, { ...bg, duration_ms: 500, error: 'could not start' }));
  }
  goes(s.run('(npm test > /tmp/u.log 2>&1) & (npm run build) & wait; tail -3 /tmp/u.log', 1));
  goes(s.run('npm test', 1), 'the command waited for it');
  goes(s.run('npm test > /tmp/u.log 2>&1 &', 0));
  held(s.run('npm test', 1), /still running/);
});

test('off, a repo that is not set up, and whatever goes wrong: the command runs', () => {
  const off = session('base = main\nfull_run_limit = off\n'), bare = session('');
  rmSync(path.join(bare.dir, '.gsd.conf'));
  for (const s of [off, bare]) for (let i = 0; i < 4; i++) goes(s.run(E2E, 9));
  const s = session();
  goes(s.call('PreToolUse', 'x', E2E, { cwd: '/nowhere/at/all' }));
  goes(s.run('pnpm test "open', 9));
  for (const r of [fullRunHook('not json'), (mkdirSync(path.join(s.dir, '.git/gsdt-full-runs.jsonl')), s.call('PreToolUse', 'y', E2E))]) {
    assert.equal(r.rc, 0);
    assert.match(r.stdout, /^\{"systemMessage":"gsdt: full test runs were not counted for this command \(.*\); it runs"\}\n$/);
  }
});

test('a script that the command takes away again is still timed', () => {
  const s = session(), sh = path.join(tmp(), 'once.sh'), command = `bash ${sh}; rm ${sh}`;
  write(sh, `cd ${s.dir}\n${E2E}\n`);
  goes(s.call('PreToolUse', 'x', command)), rmSync(sh);
  goes(s.call('PostToolUse', 'x', command, { duration_ms: 9 * 60000, tool_response: { stdout: '' } }));
  held(s.run(E2E, 9), /already ran on the same code \(tracked and new files\): 9 min for the tests/);
});

test('the same suite several times in one command: each start counts, once the suite is known to be long', () => {
  const s = session();
  for (let i = 0; i < 2; i++) goes(s.run('for i in 1 2 3 4 5; do npm test; done', 4), 'under 3 minutes each');
  goes(s.run(E2E, 9)), s.edit('export const a = 2;\n');
  held(s.run(`${E2E}; ${E2E}`, 18), /starts the full run test:e2e \(@shop\/portal\) 2 times on the same code[^]*FULL_RUN_WHY=/);
  held(s.run(`for i in 1 2; do ${E2E} > /tmp/$i.log; done`, 18), /starts the full run test:e2e \(@shop\/portal\) 2 times/);
  held(s.run(`FULL_RUN_WHY="flaky" ; for i in $(seq 5); do ${E2E}; done; ${E2E}`, 18), /3 times on the same code\. Start it once/);
  goes(s.run(E2E, 9));
  goes(s.run(`FULL_RUN_WHY="crash" ${E2E}`, 9));
  held(s.run(E2E, 9), /ran 2 times/);
});

test('a suite counts in every command that starts it; together they are never the owner\'s matter while nobody knows one alone', () => {
  const s = session();
  const both = `npm test; ${E2E}`;
  goes(s.run(both, 19));
  held(s.run(E2E, 19), /the full run test:e2e \(@shop\/portal\) already ran/);
  held(s.run(both, 19), /already ran/);
  goes(s.run(`FULL_RUN_WHY=crash ${both}`, 19));
  goes(s.run(`FULL_RUN_WHY=crash ${both}`, 19));
  held(s.run('npm test', 0.2), /already ran/);
  goes(s.run('FULL_RUN_WHY="seconds only" npm test', 0.2, { out: '12 passed' }));
  goes(s.run('npm test', 0.2));
});

test('seven launches of one gate, in the shapes they had: three of them on unchanged code', () => {
  const s = session(), d = tmp();
  // the script is written and started in one command, looks into itself for the folder, and is started through a variable
  const full = `#!/bin/bash\n# the whole gate, it's on a fresh database\ncd ${s.dir} || exit 1\nD=${d}; N=gate; export NO_COLOR=1\nurl() { sed -n "s/^$1=//p" .env | tr -d '"' | sed -E "s#/x(\\?|\\$)#/$N\\1#"; }\n`
    + 'pnpm lint > $D/lint.log 2>&1; echo "lint=$?"\npsql -v name=$N < db/roles.sql > $D/db.log 2>&1\nexport DATABASE_URL="$(url DATABASE_URL)"\n'
    + 'case "$DATABASE_URL" in *"/$N"*) ;; *) echo "wrong"; exit 2;; esac\n(cd apps/portal && pnpm exec playwright test > $D/e2e.log 2>&1); echo "e2e=$?"\n';
  write(path.join(d, 'env.sh'), 'export PORT=4100\nexport DATABASE_URL="postgres://localhost/gate"\n');
  const e2e = `cd ${s.dir}/apps/portal\n. ${d}/env.sh\npnpm exec playwright test --reporter=line "$@"\n`;
  const bg = { tool_input: { run_in_background: true } };
  let n = 0;
  const start = (command: string, min: number): HookAnswer => {
    const id = `g${n++}`, r = s.call('PreToolUse', id, command, bg);
    if (r.rc !== 0) return r;
    goes(s.call('PostToolUse', id, command, { duration_ms: 20, ...bg, tool_response: { backgroundTaskId: id } }));
    s.tell({ type: 'queue-operation', timestamp: s.later(min), content: `<task-id>${id}</task-id>\n<status>completed</status>` });
    return r;
  };
  goes(start(`D=${d}\ncat > $D/full.sh <<'E'\n${full}E\nchmod +x $D/full.sh; $D/full.sh`, 17), '1');
  write(path.join(d, 'full.sh'), full), write(path.join(d, 'e2e.sh'), e2e);
  goes(s.run(`bash ${d}/e2e.sh login -g faults 2>&1 | tail`, 9), 'a part');
  const second = `D=${d}; $D/e2e.sh > $D/e2e2.log 2>&1; echo portal=$?\ngrep -nE '^ +[0-9]+ (passed|failed)' $D/e2e2.log`;
  held(start(second, 15), /already ran/);
  goes(start(`FULL_RUN_WHY="the gate still owes a clean pass after a flaky one"; ${second}`, 15), '2: with a reason');
  held(start(`D=${d}\nfor i in 1; do bash $D/e2e.sh > $D/e2e-$i.log 2>&1; echo "run$i=$?"; grep -vE 'x|✓' $D/e2e-$i.log | head -70; done`, 19), /Only the owner/); // 3
  held(start(`FULL_RUN_WHY="to see it again" ; bash ${d}/full.sh; D=${d}; grep -vE '^\\s+✓' $D/e2e.log | tail -70`, 19), /Only the owner/); // 4
  s.edit('export const a = 3; // the mend\n');
  held(start(`D=${d}\nbash $D/full.sh; tail -3 $D/e2e.log\nbash $D/e2e.sh > $D/again.log 2>&1; echo "run2=$?"`, 33), /2 times on the same code/);
  goes(start(`D=${d}; git status --short | head -3; psql -qc 'drop database if exists gate' && bash $D/full.sh; echo "head $(cat $D/full.head)"`, 18), '5: new code');
  goes(start(`FULL_RUN_WHY="the database went away" nohup bash ${d}/e2e.sh &> ${d}/6.log &`, 15), '6');
  held(start(`D=${d}; bash $D/e2e.sh look -g "UI-" > $D/ui.log 2>&1; bash $D/full.sh; tail -3 $D/e2e.log`, 24), /Only the owner/); // 7
});
