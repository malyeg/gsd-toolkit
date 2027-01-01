// `gsdt-foreman` with a phase that is planned in groups (docs/plan-foreman-groups.md): one review round after the other, each
// counted once, the file only when all are good, and what a kill, a limit or a bad answer costs. The stub counts its calls.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { groupReview } from '../../src/group-review.ts';
import { renderGroups } from '../../src/plan-groups.ts';
import type { Group } from '../../src/plan-groups.ts';
import { ID, commitsOf, it, kinds, until } from './foreman-helpers.ts';
import type { World } from './foreman-helpers.ts';

const REVIEWS = '.planning/phases/01-x/01-REVIEWS.md';
/** two groups with a plan each; a group over 40 ids is read twice */
function inGroups(w: World, first = 41, second = 41): string {
  const g = (nr: number, n: number): Group => ({ nr, title: `Part ${nr}`, delivers: 'A part.', uses: [], creates: [], pages: [], ids: Array.from({ length: n }, (_x, i) => `EX-${nr * 100 + i}`), plans: [`01-0${nr}-PLAN.md`] });
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  writeFileSync(`${pd}/01-GROUPS.md`, renderGroups('01', 'X', [g(1, first), g(2, second)], '', 0));
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'in groups');
  return pd;
}
const codexWays = (w: World, o: Record<string, string>): void => writeFileSync(`${w.root}/bin/codex-ways`, JSON.stringify(o));
type Call = { kind: string; ask: string; args?: string[] };
const rounds = (w: World): Call[] => (w.calls() as Call[]).filter((c) => c.kind === 'codex');
/** which part each call of Codex was asked for */
const parts = (w: World): string[] => rounds(w).map((c) => /Only group (\d+) is reviewed here/.exec(c.ask)?.[1] ?? (/Only where the groups meet/.test(c.ask) ? 'seams' : 'all'));
const states = (pd: string): string[] => (groupReview(pd, '01')?.rounds ?? []).map((r) => r.state);
const begin = (w: World): Promise<{ rc: number | null; out: string; err: string }> => w.run('1', '--no-wait');
const tried = (w: World): string[] => (existsSync(`${w.root}/bin/tried`) ? readFileSync(`${w.root}/bin/tried`, 'utf8').trim().split('\n') : []);
/** kill -9 of the foreman while Codex hangs in a round */
async function killedInRound(w: World): Promise<void> {
  const c = w.start('1', '--no-wait');
  let ended = false;
  const gone = new Promise<void>((done) => { c.on('close', () => { ended = true; done(); }); });
  await until(() => ended || existsSync(`${w.root}/bin/hangs`), 60_000);
  assert.equal(ended, false, 'it ended before that round');
  c.kill('SIGKILL');
  await gone;
}

it('two big groups: five rounds, each asked once, and one commit with all of them', async (w) => {
  const pd = inGroups(w), r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err); // the findings are asked
  assert.deepEqual(parts(w), ['1', '1', '2', '2', 'seams']);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
  assert.equal(commitsOf(w, REVIEWS), 1);
  assert.deepEqual([...readFileSync(`${pd}/01-REVIEWS.md`, 'utf8').matchAll(/^## Codex Review \((.*)\)$/gm)].map((m) => m[1]), ['group 1, round 1 of 2', 'group 1, round 2 of 2', 'group 2, round 1 of 2', 'group 2, round 2 of 2', 'seams']);
  assert.equal(kinds(w).filter((k) => k === 'prepare').length, 1);
});

it('a round gets the plans of its group and the split of the phase, no other plan; the seams get all', async (w) => {
  inGroups(w, 3, 3);
  await begin(w);
  const [one, two, seams] = rounds(w).map((c) => c.ask) as [string, string, string];
  assert.match(one, /^#### .*01-01-PLAN\.md$/m);
  assert.doesNotMatch(one, /^#### .*01-02-PLAN\.md$/m);
  assert.match(two, /^#### .*01-02-PLAN\.md$/m);
  for (const t of [one, two, seams]) assert.match(t, /## Group 2/);
  assert.match(seams, /01-01-PLAN\.md/);
  assert.match(seams, /01-02-PLAN\.md/);
});

it('two first rounds: no git, no review and no record of the foreman for them, tried before each; a group read once has no such wall', async (w) => {
  inGroups(w, 41, 3);
  await begin(w);
  const fs = rounds(w).map((c) => (c.args ?? []).find((a) => a.includes('.filesystem=')) ?? ''), shut = (t: string, f: string): boolean => t.includes(`${JSON.stringify(f)}="deny"`);
  assert.deepEqual(fs.map((t) => shut(t, `${w.root}/main/.git`)), [true, true, false, false]);
  assert.deepEqual(fs.map((t) => shut(t, w.state())), [true, true, false, false]);
  assert.equal(tried(w).filter((f) => f === w.state()).length, 2);
});

for (const [what, leak] of [['git', '/main/.git'], ['the records of the foreman', '/phase-1']] as const) it(`two first rounds: when ${what} can be read all the same, no round is paid`, async (w) => {
  inGroups(w);
  writeFileSync(`${w.root}/bin/codex-leak`, leak);
  const r = await begin(w);
  assert.notEqual(r.rc, 0);
  assert.match(r.out + r.err, /the reviewer's limits do not hold here/);
  assert.deepEqual(rounds(w), []);
});

it('killed in the third round: the two before it are not paid again, and nothing half done is in the phase', async (w) => {
  const pd = inGroups(w);
  codexWays(w, { 3: 'hang' });
  await killedInRound(w);
  assert.equal(existsSync(`${pd}/01-REVIEWS.md`), false);
  spawnSync('pkill', ['-9', '-f', `${w.root}/bin/codex`]); // that round ends without an answer
  codexWays(w, {});
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(parts(w), ['1', '1', '2', '2', '2', 'seams']);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
});

it('killed between two rounds, and the record of the last one lost: its end is read again, not paid again', async (w) => {
  const pd = inGroups(w);
  codexWays(w, { 2: 'hang' });
  await killedInRound(w);
  rmSync(`${w.state()}/jobs/001-review/record.json`);
  spawnSync('pkill', ['-9', '-f', `${w.root}/bin/codex`]);
  codexWays(w, {});
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(parts(w), ['1', '1', '1', '2', '2', 'seams']);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
});

for (const [how, undo] of [['written and not committed', ['reset', '-q', '--mixed', 'HEAD~1']], ['not written', ['reset', '-q', '--hard', 'HEAD~1']]] as const) it(`killed when all rounds were good and the file was ${how}: no round is paid again`, async (w) => {
  const pd = inGroups(w, 3, 3);
  await begin(w);
  assert.equal(parts(w).length, 3);
  const text = readFileSync(`${pd}/01-REVIEWS.md`, 'utf8');
  w.git(w.wt, ...undo);
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(parts(w).length, 3);
  assert.equal(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), text);
  assert.equal(commitsOf(w, REVIEWS), 1);
});

it('a usage limit in the third round: it waits, makes that one again, and only that one', async (w) => {
  const pd = inGroups(w);
  codexWays(w, { 3: 'limit' });
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /usage limit: waiting until/);
  assert.deepEqual(parts(w), ['1', '1', '2', '2', '2', 'seams']);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
  assert.doesNotMatch(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), /usage limit/);
});

it('an empty answer is made again', async (w) => {
  const pd = inGroups(w, 3, 3);
  codexWays(w, { 1: 'empty' });
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(parts(w), ['1', '1', '2', 'seams']);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
});

it('three answers in a row that are no review: the owner is asked, and the good round before them stays', async (w) => {
  inGroups(w);
  codexWays(w, { 2: 'empty', 3: 'empty', 4: 'empty' });
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at review/);
  assert.deepEqual(parts(w), ['1', '1', '1', '1']);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await begin(w);
  assert.deepEqual(parts(w), ['1', '1', '1', '1', '1', '2', '2', 'seams']);
});

it('more rounds than the tries of one step: a good one is no try', async (w) => {
  const pd = inGroups(w);
  codexWays(w, { 1: 'empty', 2: 'empty', 4: 'empty', 5: 'empty', 7: 'empty' });
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
  assert.equal(parts(w).length, 10);
});

it('a good round that stands in the file is not paid again, a failed one is', async (w) => {
  const pd = inGroups(w, 3, 3);
  await begin(w);
  const text = readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), at = text.indexOf('## Codex Review (group 2)'), end = text.indexOf('## Codex Review (seams)');
  rmSync(`${w.root}/main/.git/worktrees/phase-1-x/gsdt-plan-reviews`, { recursive: true });
  writeFileSync(`${pd}/01-REVIEWS.md`, `${text.slice(0, at)}## Codex Review (group 2)\n\nYou've hit your usage limit.\n\n${text.slice(end)}`);
  w.git(w.wt, 'commit', '-qam', 'by hand');
  const before = parts(w).length, r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(parts(w).slice(before), ['2']);
  assert.ok(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8').includes(text.slice(text.indexOf('## Codex Review (group 1)'), at).trim()));
});

it('a review that somebody changed and did not commit is not written over', async (w) => {
  const pd = inGroups(w, 3, 3);
  writeFileSync(`${pd}/01-REVIEWS.md`, '# mine\n');
  const r = await begin(w);
  assert.notEqual(r.rc, 0);
  assert.match(r.out + r.err, /01-REVIEWS\.md has changes that are not committed/);
  assert.deepEqual(parts(w), []);
  assert.equal(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), '# mine\n');
});

it('a list of groups that is wrong: it stops before a round is paid, and says why', async (w) => {
  const pd = inGroups(w, 3, 3);
  writeFileSync(`${pd}/01-03-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 03'));
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'a plan of no group');
  const r = await begin(w);
  assert.notEqual(r.rc, 0);
  assert.match(r.out + r.err, /01-03-PLAN\.md is not in the plans: line of exactly one group/);
  assert.deepEqual(parts(w), []);
});

it('from two groups to the build: one review, one replan, no second review', async (w) => {
  const pd = inGroups(w, 3, 3);
  // as gsdt-plan does it: the plans and its line in the ledger are one commit
  const fold = "const sha=execSync('git log -1 --format=%h -- '+pd+'01-REVIEWS.md',{encoding:'utf8'}).trim();fs.writeFileSync(f('PLAN-LEDGER.md'),'### Round 1 \\u2014 '+sha+'\\n');git('add .planning');git('commit -q --amend --no-edit')";
  w.ways({ replan: w.does('fold', fold) });
  const one = await begin(w);
  assert.equal((await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1')).rc, 0);
  const r = await begin(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
  assert.deepEqual(kinds(w), ['codex', 'codex', 'codex', 'prepare', 'replan', 'execute']);
});
