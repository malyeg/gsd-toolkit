// `gsdt-foreman` with a phase that is planned in groups (docs/plan-foreman-groups.md): one review round after the other, each
// counted once, the file only when all are good, and what a kill, a limit or a bad answer costs. The stub counts its calls.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { groupReview, roundMark } from '../../src/group-review.ts';
import { renderGroups } from '../../src/plan-groups.ts';
import type { Group } from '../../src/plan-groups.ts';
import { EXAMPLES, FIRST, grp, lastLooks, looked, mended, partOf, rev, seam, split4, wide } from '../ts/p21-helpers.ts';
import type { World as PlanWorld } from '../ts/p21-helpers.ts';
import { CODEX, ID, PKG, commitsOf, it, kinds, skip, until } from './foreman-helpers.ts';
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

for (const [what, way, at, why] of [
  ['does not say that it read the plan', 'unread', 2, 'does not say "Read in full: 01-02-PLAN.md"'], ['of the seams does not say that it read the plans', 'unread', 3, 'does not say "Read in full: 01-01-PLAN.md", "Read in full: 01-02-PLAN.md"'],
  ['says nothing about the plan', 'mute', 2, 'says neither a finding nor "No findings." for 01-02'],
] as const) it(`a round that ${what} is made once more, and then the owner is asked; nothing else is paid again`, async (w) => {
  const pd = inGroups(w, 3, 3), all = ['1', '2', 'seams'];
  codexWays(w, { [at]: way, [at + 1]: way });
  const r = await begin(w);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at review: the reviewer was asked twice/);
  assert.ok(r.out.includes(why), r.out);
  assert.deepEqual(parts(w), [...all.slice(0, at), all[at - 1]]);
  assert.equal(existsSync(`${pd}/01-REVIEWS.md`), false);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await begin(w);
  assert.deepEqual(parts(w), [...all.slice(0, at), ...all.slice(at - 1, at), ...all.slice(at - 1)], 'after "try again" that round, and those that were never made');
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
});

it('a round that says at the second try that it read the plan counts, and the count begins anew with the next one', async (w) => {
  const pd = inGroups(w, 3, 3);
  codexWays(w, { 1: 'unread', 3: 'unread', 5: 'unread' });
  const r = await begin(w);
  assert.doesNotMatch(r.out, /stuck at review/);
  assert.deepEqual(parts(w), ['1', '1', '2', '2', 'seams', 'seams']);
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

it('the owner takes a review out: it comes back from the rounds that wait, and that is said; after a change of the code it is made anew', async (w) => {
  const pd = inGroups(w, 3, 3), gone = (): void => { w.git(w.wt, 'rm', '-q', '.planning/phases/01-x/01-REVIEWS.md'); w.git(w.wt, 'commit', '-qm', 'no review'); };
  const first = await begin(w);
  assert.equal(parts(w).length, 3, first.out + first.err);
  gone();
  const back = await begin(w);
  assert.equal(parts(w).length, 3, 'nothing that it could read has changed');
  assert.match(back.out, /review of group 1: taken from an earlier run, made on \d{4}-\d\d-\d\d/);
  gone();
  writeFileSync(`${w.wt}/prices.ts`, 'export const zero = 0;\n');
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'code');
  const r = await begin(w);
  assert.deepEqual(parts(w).slice(3), ['1', '2', 'seams'], r.out + r.err);
  assert.doesNotMatch(r.out, /taken from an earlier run/);
  assert.deepEqual(states(pd), ['good', 'good', 'good']);
});

it('what a round was given to read changed while it was made: it does not count, and the reason is the true one', async (w) => {
  inGroups(w, 3, 3);
  codexWays(w, { 1: 'context' });
  const r = await begin(w);
  const jobs = `${w.state()}/jobs`, said = (JSON.parse(readFileSync(`${jobs}/${readdirSync(jobs).sort()[0]}/record.json`, 'utf8')) as { said: string }).said;
  assert.equal(said, 'the review of group 1 does not count: what it was given to read changed while it was made');
  assert.deepEqual(parts(w), ['1', '1', '2', 'seams'], r.out + r.err);
});

it('gsd-core plans a phase of many promises: its job has the silent minutes of every other job', async (w) => {
  const pd = inGroups(w, 41, 41);
  for (const f of ['01-01-PLAN.md', '01-02-PLAN.md']) w.git(w.wt, 'rm', '-q', `.planning/phases/01-x/${f}`);
  writeFileSync(`${pd}/01-GROUPS.md`, '# a list of somebody\n');
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'no plans yet');
  await begin(w);
  const jobs = `${w.state()}/jobs`, plan = readdirSync(jobs).find((x) => /-plan$/.test(x));
  assert.ok(plan !== undefined, readdirSync(jobs).join());
  assert.equal((JSON.parse(readFileSync(`${jobs}/${plan}/ask.json`, 'utf8')) as { idleMs: number }).idleMs / 60_000, 30);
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

// ── with the real gsdt-plan ─────────────────────────────────────────────────

/** A phase that gsdt-plan planned in four groups, and a `claude` that is the planner's stub for gsdt-plan and a small one for the foreman's jobs. */
function plannedWorld(replan: unknown[], brave = false, groups: unknown[] = [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]): { w: PlanWorld; run: (...a: string[]) => { rc: number | null; out: string }; jobs: () => string[]; codex: () => number; end: () => void } {
  const w = wide(), root = path.dirname(w.wt), bin = `${root}/bin`, main = `${root}/main`;
  const r = w.run(['2', '--groups'], groups);
  assert.equal(r.rc, 0, r.err + r.out);
  const g = (cwd: string, ...a: string[]): void => { const x = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }); assert.equal(x.status, 0, x.stderr); };
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@t']] as const) g(main, 'config', k, v);
  g(root, 'init', '-q', '--bare', 'remote.git');
  g(main, 'remote', 'add', 'origin', `${root}/remote.git`);
  g(main, 'push', '-q', 'origin', 'main');
  writeFileSync(`${main}/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = codex\nui_gates = off\nplanner = gsdt\nforeman_until = execute\ninstall = none\n');
  if (brave) {
    writeFileSync(`${w.pd}/02-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
    for (const c of [['add', '-A'], ['commit', '-qm', 'brave']]) g(w.wt, ...c);
  }
  // what the planner answers from here on; the calls before are gone
  for (const f of readdirSync(w.stub)) if (f.startsWith('call-')) rmSync(`${w.stub}/${f}`);
  writeFileSync(`${w.stub}/answers.json`, JSON.stringify({ planner: replan, rules: [], promises: [], tests: [], last: [], together: [], forgot: [] }));
  for (const f of ['claude', 'gsd_run']) renameSync(`${bin}/${f}`, `${bin}/${f}-plan`);
  const put = (f: string, t: string): void => { writeFileSync(`${bin}/${f}`, `#!/usr/bin/env node\n${t}`); chmodSync(`${bin}/${f}`, 0o755); };
  const on = `const {spawnSync}=require('child_process'),fs=require('fs');process.env.STUB_DIR=${JSON.stringify(w.stub)};const plan=(f,input)=>{const r=spawnSync(process.execPath,[${JSON.stringify(bin)}+'/'+f,...process.argv.slice(2)],{input,encoding:'utf8'});process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exit(r.status)};`;
  for (const f of ['claude-plan', 'gsd_run-plan']) renameSync(`${bin}/${f}`, `${bin}/${f}.cjs`);
  put('gsd_run', `${on}plan('gsd_run-plan.cjs','')`);
  put('claude', `${on}
if(process.argv[2]==='auth'){console.log(JSON.stringify({loggedIn:true,authMethod:'claude.ai'}));process.exit(0)}
const ask=fs.readFileSync(0,'utf8'),say=o=>console.log(JSON.stringify(o)),probe=/gsdt-foreman probe: (\\S+)/.exec(ask),kind=/gsdt-foreman job: ([\\w-]+)/.exec(ask)?.[1];
if(probe){const t=fs.readFileSync(probe[1],'utf8');say({type:'user',message:{content:[{type:'tool_result',content:[...t.matchAll(/echo "(gsdt-probe \\S+ (work|wall):\\S+)=ok"/g)].map(m=>m[1]+(m[2]==='work'?'=ok':'=refused')).join('\\n')}]}});say({type:'result'});process.exit(0)}
if(!kind)plan('claude-plan.cjs',ask);
fs.appendFileSync(${JSON.stringify(root)}+'/jobs',JSON.stringify({kind,ask})+'\\n');
let out={result:'moved_on',said:'done',questions:[]};
if(kind==='prepare'){const ids=[...ask.matchAll(/^(F\\d+)(?: \\(\\w+\\))?: /gm)].map(m=>m[1]);out={result:'question',said:'q',questions:[{text:'Fold them in?',findings:ids,options:[{label:'Yes',effect:'the plan changes'},{label:'No',effect:'it stays',leaves_out:ids}],recommended:1}]};
 // brave: F1 to F4 are mended, the rest are the words around them, read back
 if(${String(brave)}){const v=(id,o)=>({finding:id,verdict:'real',reason:'looked at '+id,adds:false,changes:false,sure:true,owner:'none',corrects:false,same:'',...o});out.questions=ids.map(id=>({...out.questions[0],text:'What about '+id+'?',findings:[id],recommended:Number(id.slice(1))>4?2:1,options:[out.questions[0].options[0],{label:'No',effect:'it stays',leaves_out:[id]}]}));
  out.verdicts=ids.map(id=>Number(id.slice(1))>4?v(id,{verdict:'wrong',rest:{read:['held the plans against the code, file by file.'],other:'no',cut:false}}):v(id))}}
if(kind==='execute'){const pd='.planning/phases/02-discounts/';for(const f of fs.readdirSync(pd).filter(f=>f.endsWith('-PLAN.md')))fs.writeFileSync(pd+f.replace('-PLAN.md','-SUMMARY.md'),'---\\nphase: 02\\n---\\ndone\\n');for(const c of [['add','.'],['commit','-qm','build']])spawnSync('git',c)}
say({type:'result',subtype:'success',is_error:false,session_id:'s',total_cost_usd:0.5,structured_output:out,result:''});`);
  put('codex', CODEX.replace(/^#!.*\n/, ''));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, XDG_CONFIG_HOME: `${root}/config`, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PWD: '', GSDT_NO_POPUP: '1' };
  for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX|GSD_)/.test(k)) delete env[k];
  return {
    w, run: (...a) => { const x = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', ...a], { cwd: w.wt, env, encoding: 'utf8', timeout: 110_000 }); return { rc: x.status, out: x.stdout + x.stderr }; },
    jobs: () => (existsSync(`${root}/jobs`) ? readFileSync(`${root}/jobs`, 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { kind: string }).kind) : []),
    codex: () => (existsSync(`${bin}/calls`) ? readFileSync(`${bin}/calls`, 'utf8') : '').split('\n').filter((l) => l.startsWith('{"kind":"codex"')).length,
    end: () => { spawnSync('pkill', ['-9', '-f', root]); rmSync(root, { recursive: true, force: true }); },
  };
}
/** every late step is done: only the finish is open */
function lateDone(w: PlanWorld): void {
  const main = `${path.dirname(w.wt)}/main`;
  const g = (cwd: string, ...a: string[]): void => { const x = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }); assert.equal(x.status, 0, x.stderr); };
  writeFileSync(`${main}/.gsd.conf`, readFileSync(`${main}/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', 'acceptance = off\nfilm = off\ntest = true\n'));
  g(main, 'commit', '-qam', 'conf');
  g(main, 'push', '-q', 'origin', 'main');
  g(w.wt, 'merge', '-q', '--no-edit', 'main');
  for (const [f, t] of [['VERIFICATION', 'status: passed'], ['UAT', 'status: complete'], ['REVIEW', 'status: clean'], ['SECURITY', 'status: verified\nthreats_open: 0'], ['VALIDATION', 'status: complete\nnyquist_compliant: true']] as const) writeFileSync(`${w.pd}/02-${f}.md`, `---\n${t}\n---\n`);
  g(w.wt, 'add', '.');
  g(w.wt, 'commit', '-qm', 'checked');
}
const notMine = (...ids: string[]): unknown => ({ session: 'plan-9', cost: 0.1, out: { plans: [], risks: [], threats: [], new_packages: [], assumptions: [], out_of_scope: [], tasks: [], drop_plans: [], drop_tasks: [], answers: ids.map((finding) => ({ finding, real: false, how: 'the plans of this group cover it already', task: '' })) } });

test('from groups to the build with the real gsdt-plan: every group says "not mine", no plan changes, and the review is folded in', { skip }, () => {
  // four groups with a finding each, and the words around it as a part of its own; the seams found nothing
  const p = plannedWorld([1, 2, 3, 4].map((k) => notMine(`F${k}`, `F${k + 4}`)));
  try {
    const one = p.run('2', '--no-wait');
    assert.equal(one.rc, 3, one.out);
    assert.equal(p.codex(), 5);
    assert.equal(p.run('answer', ID.exec(one.out)?.[1] ?? '', '1').rc, 0);
    const two = p.run('2', '--no-wait');
    assert.equal(two.rc, 0, two.out);
    assert.equal(p.codex(), 5, 'no second review');
    assert.deepEqual(p.jobs(), ['prepare', 'execute']);
    assert.equal(existsSync(`${p.w.pd}/02-LAST-LOOK.md`), true, 'and all plans were looked at once before the build');
  } finally { p.end(); }
});

test('with the real gsdt-plan: a planner that ends badly after it finished a group got on; three in a row that finish none ask the owner', { skip }, () => {
  const bad = { raw: 'broke', code: 1 }, g = (k: number): unknown => notMine(`F${k}`, `F${k + 4}`);
  const p = plannedWorld([g(1), bad, g(2), bad, bad, g(3), g(4)]);
  try {
    const one = p.run('2', '--no-wait');
    assert.equal(p.run('answer', ID.exec(one.out)?.[1] ?? '', '1').rc, 0);
    const two = p.run('2', '--no-wait');
    assert.equal(two.rc, 0, two.out);
    assert.equal(two.out.match(/▶ replan…/g)?.length, 4);
    assert.deepEqual(p.jobs(), ['prepare', 'execute']);
    // the first turn of a big group may be silent for half an hour; every other job as before
    const f = `${path.dirname(p.w.wt)}/config/gsd/foreman`, jobs = `${f}/${readdirSync(f)[0]}/phase-2/jobs`;
    const idle = (kind: string): number => (JSON.parse(readFileSync(`${jobs}/${readdirSync(jobs).find((x) => x.endsWith(`-${kind}`))}/ask.json`, 'utf8')) as { idleMs: number }).idleMs / 60_000;
    assert.deepEqual(['replan', 'last-look', 'prepare', 'execute'].map(idle), [40, 40, 30, 30]);
  } finally { p.end(); }
});

for (const clean of [false, true]) test(`with the real gsdt-plan: a ${clean ? 'clean ' : ''}review that was worked in by hand before the foreman starts, and no plan changed: nobody is asked`, { skip }, () => {
  const p = plannedWorld([]), { w } = p;
  try {
    const round = (part: string, body: string): string => `## Codex Review (${part})\n\n${roundMark(w.pd, '02', part)}\n\n${body}\n`;
    writeFileSync(`${w.pd}/02-REVIEWS.md`, `# Review\n\n${[1, 2, 3, 4].map((k) => round(`group ${k}`, clean ? 'No findings.' : `- **HIGH**: no test for case ${k}`)).join('\n')}\n${round('seams', 'No findings.')}`);
    // a review of the same second as the plans counts as worked in: git keeps whole seconds
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    for (const c of [['add', '-A'], ['commit', '-qm', 'review']]) assert.equal(spawnSync('git', c, { cwd: w.wt }).status, 0);
    const r = w.run(['2', '--replan'], clean ? [] : [1, 2, 3, 4].map((k) => notMine(`F${k}`)));
    assert.equal(r.rc, 0, r.err + r.out);
    const two = p.run('2', '--no-wait');
    assert.equal(two.rc, 0, two.out);
    assert.deepEqual([p.jobs(), p.codex()], [['execute'], 0]);
  } finally { p.end(); }
});

test('with the real gsdt-plan: a review that was worked in by hand stays that when the last look mends a plan: nobody is asked, and it is built', { skip }, () => {
  const p = plannedWorld([]), { w } = p, plan = (): string => readFileSync(`${w.pd}/02-04-PLAN.md`, 'utf8');
  const state = (): string => { const f = `${path.dirname(w.wt)}/config/gsd/foreman`; return `${f}/${readdirSync(f)[0]}/phase-2`; };
  try {
    const round = (part: string, body: string): string => `## Codex Review (${part})\n\n${roundMark(w.pd, '02', part)}\n\n${body}\n`;
    writeFileSync(`${w.pd}/02-REVIEWS.md`, `# Review\n\n${[1, 2, 3, 4].map((k) => round(`group ${k}`, `- **HIGH**: no test for case ${k}`)).join('\n')}\n${round('seams', 'No findings.')}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    for (const c of [['add', '-A'], ['commit', '-qm', 'review']]) assert.equal(spawnSync('git', c, { cwd: w.wt }).status, 0);
    const r = w.run(['2', '--replan'], [1, 2, 3, 4].map((k) => notMine(`F${k}`)));
    assert.equal(r.rc, 0, r.err + r.out);
    for (const f of readdirSync(w.stub)) if (f.startsWith('call-')) rmSync(`${w.stub}/${f}`);
    const looks = lastLooks([looked('look-3', 0)]) as { readers: { together: unknown[] } };
    writeFileSync(`${w.stub}/answers.json`, JSON.stringify({ planner: [mended('F460', 4, 'g2 gives 0')], rules: [], promises: [], tests: [], last: [], together: looks.readers.together, forgot: [] }));
    const before = plan(), two = p.run('2', '--no-wait');
    assert.match(two.out, /▶ last-look…/);
    assert.notEqual(plan(), before, 'the last look changed a plan');
    assert.equal(two.rc, 0, two.out);
    assert.deepEqual([p.jobs(), p.codex()], [['execute'], 0], 'no check of old findings is paid');
    assert.equal((JSON.parse(readFileSync(`${state()}/first.json`, 'utf8')) as { hand: boolean }).hand, true);
  } finally { p.end(); }
});

test('with the real gsdt-plan, brave: nobody is asked about the words around the findings, the planner still gets them, and they are on the list before the merge', { skip }, () => {
  const p = plannedWorld([1, 2, 3, 4].map((k) => notMine(`F${k}`, `F${k + 4}`)), true);
  try {
    const r = p.run('2', '--no-wait');
    assert.equal(r.rc, 0, r.out);
    assert.doesNotMatch(r.out, /gsdt-foreman answer/);
    assert.deepEqual(p.jobs(), ['prepare', 'execute']);
    const first = JSON.parse(readFileSync(`${p.w.stub}/call-planner-1.json`, 'utf8')) as { stdin: string };
    assert.match(first.stdin, /Call 1 held the plans against the code, file by file\./);
    const f = `${path.dirname(p.w.wt)}/config/gsd/foreman`, applied = `${f}/${readdirSync(f)[0]}/phase-2/applied`;
    const note = readdirSync(applied).map((x) => JSON.parse(readFileSync(`${applied}/${x}`, 'utf8')) as { ids: string[]; rests?: Record<string, string> })[0];
    assert.ok(note?.ids.includes('F5'));
    // the planner was asked to read them, never told that they are wrong, and its answer is what the list says
    assert.match(first.stdin, /F5: these are the reviewer's words beside its numbered findings/);
    assert.doesNotMatch(first.stdin, /F5: leave it out/);
    assert.equal(note?.rests?.F5, 'the plans of this group cover it already');
  } finally { p.end(); }
});

test('a clean review of a phase in groups hides no open fault of a plan: the questions are written as ever', { skip }, () => {
  const p = plannedWorld([]), plan = `${p.w.pd}/02-02-PLAN.md`;
  try {
    writeFileSync(`${path.dirname(p.w.wt)}/bin/codex-ways`, JSON.stringify({ 1: 'praise', 2: 'praise', 3: 'praise', 4: 'praise', 5: 'praise' }));
    writeFileSync(plan, `${readFileSync(plan, 'utf8')}\n## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n`);
    assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'an open fault'], { cwd: p.w.wt }).status, 0);
    p.run('2', '--no-wait');
    assert.equal(p.jobs()[0], 'prepare');
  } finally { p.end(); }
});

/** two groups of 50 promises, over the 40 from which on a group is read twice; the first one in five plans */
const bigPlanned = (): unknown[] => {
  const all = [...FIRST, ...EXAMPLES], of = (k: number): string[] => (k > 5 ? all.slice(50) : all.slice(k * 10 - 10, k * 10));
  const part = (k: number): PartOut => partOf(k, {}, { proves: [{ ids: of(k), by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] }) as PartOut;
  const [one, ...more] = [1, 2, 3, 4, 5].map(part) as [PartOut, ...PartOut[]];
  for (const x of more) for (const k of ['plans', 'risks', 'threats'] as const) one.out[k].push(...x.out[k]);
  return [split4([grp(1, all.slice(0, 50), { creates: [1, 2, 3, 4, 5].map((k) => `g${k}(cents) in app/g${k}.py`) }), grp(2, all.slice(50), { creates: ['g6(cents) in app/g6.py'] })]), one, part(6)];
};
type PartOut = { out: Record<'plans' | 'risks' | 'threats', unknown[]> };

test('with the real gsdt-plan: two big groups, one with many plans, clean in all rounds: each is read twice, no round is paid again, and it goes straight on to the build', { skip }, () => {
  const p = plannedWorld([], false, bigPlanned()), root = path.dirname(p.w.wt), planned = (): number => readdirSync(p.w.stub).filter((f) => f.startsWith('call-planner-')).length;
  try {
    writeFileSync(`${root}/bin/codex-ways`, JSON.stringify({ 1: 'clean', 2: 'clean', 3: 'clean', 4: 'clean', 5: 'clean' }));
    const one = p.run('2', '--no-wait');
    assert.equal(one.rc, 0, one.out);
    assert.doesNotMatch(one.out, /stuck|gsdt-foreman answer/);
    assert.deepEqual([p.jobs(), planned(), p.codex()], [['execute'], 0, 5]);
    assert.deepEqual(groupReview(p.w.pd, '02')?.rounds.map((r) => r.state), ['good', 'good', 'good']);
  } finally { p.end(); }
});

for (const brave of [true, false]) test(`with the real gsdt-plan, ${brave ? 'brave' : 'careful'}: clean rounds with praise pay no planner and no new review, ask nobody, and the praise is on the list before the merge`, { skip }, () => {
  const p = plannedWorld([], brave), root = path.dirname(p.w.wt);
  const planned = (): number => readdirSync(p.w.stub).filter((f) => f.startsWith('call-planner-')).length;
  try {
    writeFileSync(`${root}/bin/codex-ways`, JSON.stringify({ 1: 'praise', 2: 'praise', 3: 'praise', 4: 'praise', 5: 'praise-long' }));
    const one = p.run('2', '--no-wait');
    assert.equal(one.rc, 0, one.out);
    assert.doesNotMatch(one.out, /gsdt-foreman answer/);
    assert.deepEqual([p.jobs(), planned(), p.codex()], [['execute'], 0, 5]);
    lateDone(p.w);
    const two = p.run('2', '--no-wait');
    assert.equal(two.rc, 3, two.out);
    assert.match(two.out, /Merge [\s\S]*beside "nothing found"[^\n]*\n\s+- group 1: Sound: call \d read it all\. - Good names\.[^\n]*\n\s+- group 2: [\s\S]*- seams: Sound[\s\S]*1\. Yes, merge it/);
    assert.match(two.out, /\nThe plan review found nothing, in each of its 5 parts: no job checked that, and no planner was asked\.\n/);
    // one of them wrote much: the list says that it goes on, and where
    assert.match(two.out, /- seams: Sound: call 5[^\n]{1000,1200}… \(goes on in 02-REVIEWS\.md\)\n/);
    assert.deepEqual([p.jobs(), planned(), p.codex()], [['execute'], 0, 5], 'and nothing was paid since');
  } finally { p.end(); }
});

test('with the real gsdt-plan, brave: what the planner says only the owner decides is asked before the build, once, and "leave it" pays no planner', { skip }, () => {
  const say = 'THE OWNER DECIDES: how long a total may be kept is a question of law', one = notMine('F1', 'F5') as { out: { answers: { finding: string; how: string }[] } };
  one.out.answers[1]!.how = say;
  const p = plannedWorld([one, ...[2, 3, 4].map((k) => notMine(`F${k}`, `F${k + 4}`))], true), planned = (): number => readdirSync(p.w.stub).filter((f) => f.startsWith('call-planner-')).length;
  try {
    const first = p.run('2', '--no-wait');
    assert.equal(first.rc, 3, first.out);
    assert.match(first.out, /The planner says that this is yours to decide/);
    assert.ok(first.out.includes(say), first.out);
    assert.deepEqual([p.jobs(), planned(), first.out.match(/gsdt-foreman answer/g)?.length], [['prepare'], 4, 1]);
    assert.equal(p.run('answer', ID.exec(first.out)?.[1] ?? '', '2').rc, 0);
    const two = p.run('2', '--no-wait');
    assert.equal(two.rc, 0, two.out);
    assert.deepEqual([p.jobs(), planned(), p.codex()], [['prepare', 'execute'], 4, 5], 'nothing is paid twice');
  } finally { p.end(); }
});

test('with the real gsdt-plan: the plan that held what the owner left is gone, and its words stand in another one: the job is not caught for them', { skip }, () => {
  const p = plannedWorld([]), { w } = p, root = path.dirname(w.wt), plan = (k: number): string => readFileSync(`${w.pd}/02-0${k}-PLAN.md`, 'utf8'), asked = (out: string): string[] => [...new Set([...out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string))];
  const answers = (planner: unknown[], together: unknown[]): void => { for (const f of readdirSync(w.stub)) if (f.startsWith('call-')) rmSync(`${w.stub}/${f}`); writeFileSync(`${w.stub}/answers.json`, JSON.stringify({ planner, rules: [], promises: [], tests: [], last: [], together, forgot: [] })); };
  try {
    const round = (part: string, body: string): string => `## Codex Review (${part})\n\n${roundMark(w.pd, '02', part)}\n\n${body}\n`;
    writeFileSync(`${w.pd}/02-REVIEWS.md`, `# Review\n\n${[1, 2, 3, 4].map((k) => round(`group ${k}`, `- **HIGH**: no test for case ${k}`)).join('\n')}\n${round('seams', 'No findings.')}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    for (const c of [['add', '-A'], ['commit', '-qm', 'review']]) assert.equal(spawnSync('git', c, { cwd: w.wt }).status, 0);
    const its = [seam({ what: 'plan 4 still waits' }), seam({ what: 'plan 4 rounds the other way', one: '3: rounds up', other: '4: rounds down' })], third = [seam({ what: 'plan 4 shows the wrong total' })];
    const change = (given: { finding: string; real: boolean; how: string; task: string }[], done: string): unknown => ({ out: rev({ answers: given, changes: [{ task: '4.1', edits: [], done: [done] }] }) });
    const yes = (finding: string): { finding: string; real: boolean; how: string; task: string } => ({ finding, real: true, how: 'said', task: '4.1' });
    const r = w.run(['2', '--replan'], [...[1, 2, 3].map((k) => notMine(`F${k}`)), change([yes('F4')], 'case 4 is tested'), { readers: { together: [looked('a', 0, its), looked('b', 0, its)] } }, change([yes('F460'), yes('F461')], 'something else')]);
    assert.equal(r.rc, 3, r.err + r.out);
    const one = p.run('2', '--no-wait'), [a, b] = asked(one.out) as [string, string], [o1, o2] = [...one.out.matchAll(/^\s*(F\d+): \(all plans/gm)].map((m) => m[1] as string) as [string, string];
    p.run('answer', a, '2');
    p.run('answer', b, '1');
    answers([change([{ finding: o1, real: false, how: 'the owner lives with it', task: '' }, yes(o2)], 'it rounds up'), mended('F460', 4, 'yet another')], [looked('a', 0, third), looked('b', 0, third)]);
    const two = p.run('2', '--no-wait'), [c] = asked(two.out) as [string];
    assert.match(plan(4), /## Left as it is[\s\S]*still waits[\s\S]*## Open: not ready/, two.out);
    p.run('answer', c, '1');
    const o3 = /^\s*(F\d+): \(all plans/m.exec(two.out)?.[1] as string;
    answers([change([yes(o3)], 'the total is right')], [looked('a', 0), looked('b', 0), ...(lastLooks([], []) as { readers: { together: unknown[] } }).readers.together]);
    // as when a plan is gone: the part that the owner's words stand in moves into the first one
    renameSync(`${root}/bin/gsd_run`, `${root}/bin/gsd_run-real`);
    writeFileSync(`${root}/bin/gsd_run`, `#!/usr/bin/env node
const fs=require('fs'),f=k=>${JSON.stringify(w.pd)}+'/02-0'+k+'-PLAN.md',re=/## Left as it is[\\s\\S]*?(?=^## )/m;
if(process.argv.join(' ').includes('annotate-dependencies')){const t=fs.readFileSync(f(4),'utf8'),l=re.exec(t);if(l){fs.writeFileSync(f(4),t.replace(re,''));fs.writeFileSync(f(1),fs.readFileSync(f(1),'utf8').replace('\\n</tasks>\\n\\n',m=>m+l[0]))}}
require('child_process').spawnSync(${JSON.stringify(`${root}/bin/gsd_run-real`)},process.argv.slice(2),{stdio:'inherit'});
`);
    chmodSync(`${root}/bin/gsd_run`, 0o755);
    const three = p.run('2', '--no-wait');
    assert.match(plan(1), /## Left as it is[\s\S]*still waits[^\n]* — owner: "/, three.out);
    assert.doesNotMatch(plan(4), /Left as it is/);
    assert.doesNotMatch(three.out, /--seen|only the owner/, three.out);
    assert.match(three.out, /replan: moved_on[\s\S]*▶ last-look…/, 'and it goes on');
    // the builder may read two orders, and only a person can tell
    assert.match(three.out, new RegExp(`replan: moved_on[^\\n]*\\n  still left as it is, as you said, and the builder reads it so:\\n    - ${o1}: [^\\n]*still waits[^\\n]*\\n[^\\n]*mended now\\? Then take it back[^\\n]*gsdt-plan 2 --replan --owner "${o1}: mend it"`), three.out);
    assert.doesNotMatch(two.out, /still left as it is/, 'that run mended nothing else that it could be');
  } finally { p.end(); }
});
