// gsdt-foreman end to end with a stub `claude` and a stub `codex` (never a real one): docs/plan-foreman-part1.md.
// Part 1 of 2: from the brief to the finish. Two files only because one took CI 18 minutes; the helpers are in foreman-helpers.ts.
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { reviewPrompt, saveReview } from '../../src/foreman-review.ts';
import { reviewRunDirectory } from '../../src/review-recovery.ts';
import type { Group } from '../../src/plan-groups.ts';
import { plansHash } from '../../src/common.ts';
import { lastLookText } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { aboutHash, saveQuestions, sets } from '../../src/questions.ts';
import { handInReview } from '../../src/commands/reqs.ts';
import { uiFixLook } from './ui-fixture.ts';
import { inspectReview } from '../../src/design-review.ts';
import { WIN } from '../../src/spawn.ts';
import { PKG, skip, world, ID, answered, kinds, until, it, early, allIds, shown, pictures, APPROVED, askedBoth, asked, commitsOf, AUDIT, audit, byHand, replanArgs } from './foreman-helpers.ts';
import type { World } from './foreman-helpers.ts';

describe('gsdt-foreman', { concurrency: Math.min(8, availableParallelism() + 1) }, () => {
test('a planned phase: review, the question, the owner answers, replan, execute, stop', { skip }, async () => {
  const w = world();
  try {
    const base = w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main');
    // --no-wait: with a question open it ends (exit 3) instead of waiting in the window
    const one = await w.run('1', '--no-wait');
    assert.equal(one.rc, 3, one.out + one.err);
    assert.match(one.out, /for a fake project only/);
    assert.match((await w.run('--help')).out, /FOR A FAKE PROJECT ONLY/);
    assert.deepEqual(w.calls().map((c) => c.kind), ['probe', 'codex', 'prepare']);
    const id = /gsdt-foreman answer (\S+)/.exec(one.out)?.[1] ?? '';
    assert.match((await w.run('questions')).out, new RegExp(`${id}[\\s\\S]*Fold the real finding in\\?`));
    assert.equal((await w.run('1', '--no-wait')).rc, 3, 'started again: the same question');
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare'], 'nothing was asked or reviewed twice');
    assert.equal((await w.run('answer', id, '1')).rc, 0);
    const two = await w.run('1', '--no-wait');
    assert.equal(two.rc, 0, two.out + two.err);
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare', 'replan', 'execute']);
    assert.match(w.calls().find((c) => c.kind === 'replan')?.ask ?? '', new RegExp(`${id}[\\s\\S]*Yes`), 'the answer goes to the job with its id');
    assert.match(w.calls().find((c) => c.kind === 'execute')?.ask ?? '', /Read tool is for this worktree only[^\n]*with cat in Bash/);
    assert.ok(w.calls().filter((c) => c.kind !== 'codex').every((c) => !c.env.includes('ANTHROPIC_API_KEY')));
    assert.equal(readFileSync(`${w.wt}/built.txt`, 'utf8'), 'x');
    assert.equal(w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main'), base);
    assert.match(two.out, /waited for you/);
  } finally {
    w.end();
  }
});

/** up to the question about the requirements: its output and its id. `line` = what the job writes into the sheet about screens */
async function askedReqs(w: World, line: string): Promise<{ pd: string; out: string; id: string }> {
  const pd = early(w);
  w.ways({ sheet: line });
  for (const id of allIds((await w.run('1', '--no-wait')).out)) await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  return { pd, out: r.out, id: allIds(r.out)[0] as string };
}
const YES_SCREENS = 'Screens: yes — the brief: "a page where a person changes their name"\n\n';
/** the five lines of the sheet, each "no", but those given here */
const five = (yes: Record<string, string> = {}): string => `${['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'].map((k) => `${k}: ${yes[k] === undefined ? 'no — the brief names nothing of it' : `yes — ${yes[k]}`}`).join('\n')}\n\n`;
const approval = (pd: string): string => readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8');

it('the level: the question of the requirements says it, and a yes writes it into the approval', async (w) => {
  const { pd, out, id } = await askedReqs(w, five());
  assert.match(out, /How careful: brave — all five lines of the sheet say no\./);
  assert.match(out, /\n\s*Payments: no — the brief names nothing of it\n[\s\S]*\n\s*Messages to real people: no — the brief names nothing of it\n/, 'the owner sees why each is a no');
  assert.match(out, /1\. Yes \(recommended\)[^\n]*\n[^\n]*\n\s+2\. Yes, but careful: [\s\S]*3\. Stop here/);
  await w.run('answer', id, '1');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(approval(pd), /^level: brave — all five lines of the sheet say no$/m, r.out + r.err);
  writeFileSync(`${pd}/01-SPEC.md`, `${readFileSync(`${pd}/01-SPEC.md`, 'utf8')}\nThe user now pays by card.\n`);
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'the requirements changed');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /changed after your yes[\s\S]*How careful: careful — the requirements changed after the five lines were written\.[\s\S]*2\. Yes, but brave: /, two.err);
});

it('the level: "Yes, but careful" writes careful; a sheet with a yes offers brave', async (w) => {
  const { pd, out, id } = await askedReqs(w, five({ Payments: '"a card is charged"' }));
  assert.match(out, /How careful: careful — Payments: yes — "a card is charged"\./);
  assert.match(out, /2\. Yes, but brave: /);
  await w.run('answer', id, '2');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(approval(pd), /^level: brave — the owner chose it\nknown: Payments$/m, r.out + r.err);
});

/** a phase whose yes to the requirements said brave; `files` = what its plan names */
const brave = (w: World, files = 'app.js', known = '-'): string => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, `level: brave — all five lines of the sheet say no\nknown: ${known}\n`);
  writeFileSync(`${pd}/01-01-PLAN.md`, `---\nphase: 01\nplan: 01\nfiles_modified: [${files}]\n---\n# plan\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'brave');
  return pd;
};

// ── brave: routine findings ─────────────────────────────────────────────────
const THREE = '## 01-01\n\n- HIGH: no test for zero\n- LOW: a retry is missing\n- LOW: a name is odd\n';
type V = Record<string, unknown>;
const verdict = (finding: string, more: V = {}): V => ({ finding, verdict: 'real', reason: `looked at ${finding}`, adds: false, changes: false, sure: true, ...more });
/** a brave phase whose review has three findings, and a job that judges them as given: one question for each */
function judged(w: World, verdicts: V[], level = brave, more: Record<string, string> = {}): string {
  const pd = level(w);
  writeFileSync(`${w.root}/bin/review.md`, THREE);
  const qs = ['F1', 'F2', 'F3'].map((id, i) => ({ text: `What about ${id}?`, findings: [id], recommended: ((verdicts[i]?.verdict === 'wrong' || verdicts[i]?.adds === true) ? 2 : 1), options: [{ label: 'Mend it', effect: `the plan handles ${id}` }, { label: 'Leave it', effect: `${id} stays`, leaves_out: [id] }] }));
  w.ways({ prepare: w.does('judge', `out={result:'question',said:'judged',questions:${JSON.stringify(qs)},verdicts:${JSON.stringify(verdicts)}}`), ...more });
  return pd;
}
const askOf = (w: World, kind: string): string => w.calls().find((c) => c.kind === kind)?.ask ?? '';
const ROUTINE = [verdict('F1'), verdict('F2', { verdict: 'wrong' }), verdict('F3', { verdict: 'partly', adds: true })];

it('brave with nothing left to ask goes on to the build, and nothing is written as the owner\'s word', async (w) => {
  judged(w, ROUTINE);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.doesNotMatch(r.out, /gsdt-foreman answer/);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'replan', 'execute']);
  assert.match(askOf(w, 'prepare'), /F1[^\n]*no test for zero[\s\S]*"verdicts"/);
  const replan = askOf(w, 'replan');
  assert.match(replan, /settled by the foreman[\s\S]*F1: mend it[\s\S]*F2: [^\n]*wrong[\s\S]*F3: not mended now/);
  assert.doesNotMatch(replan, /The owner's answer|\(owner: |has seen the checked findings/);
});

it('brave: what needs the owner is asked, and only that; the answer and what the foreman settled both reach the replan', async (w) => {
  judged(w, [verdict('F1', { verdict: 'partly', adds: true }), verdict('F2'), verdict('F3', { sure: false })]);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err); // F1 is HIGH: a serious one is not put to the end
  assert.match(r.out, /What about F1\?[\s\S]*What about F3\?/);
  assert.doesNotMatch(r.out, /What about F2|F2:/);
  for (const id of allIds(r.out)) await w.run('answer', id, '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(askOf(w, 'replan'), /The owner's answer: Mend it\n\s+About F1 \([^\n]*no test for zero[^\n]*\)\n\s+The choice: Mend it \(the plan handles F1\)[\s\S]*About F3 \([^\n]*a name is odd[\s\S]*settled by the foreman[\s\S]*F2: mend it/);
});

it('a phase that turns careful between the questions and the replan asks about every finding, once', async (w) => {
  judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  const one = await w.run('1', '--no-wait');
  assert.equal(allIds(one.out).length, 1, one.out + one.err);
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'a migration by hand');
  judged(w, [verdict('F1'), verdict('F2'), verdict('F3')], () => `${w.wt}/.planning/phases/01-x`); // the job asks its three again
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
  assert.equal(kinds(w).filter((k) => k === 'prepare').length, 2);
  for (const id of allIds(two.out)) await w.run('answer', id, '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.doesNotMatch(askOf(w, 'replan'), /settled by the foreman/);
});

it('a clean review of a phase that is not in groups: its questions are written as ever', async (w) => {
  writeFileSync(`${w.root}/bin/review.md`, '## 01-01\n\nNo findings.\n');
  await w.run('1', '--no-wait');
  assert.equal(kinds(w).filter((x) => x !== 'codex')[0], 'prepare');
});

it('brave: a review that code cannot read is asked whole, whatever the job judges', async (w) => {
  const v = verdict('F1', { verdict: 'wrong' });
  judged(w, [v]);
  writeFileSync(`${w.root}/bin/review.md`, '## 01-01\n\nIt breaks when the price is zero, and that blocks the release.\n');
  const q = { text: 'What about F1?', findings: ['F1'], recommended: 2, options: [{ label: 'Mend it', effect: 'the plan handles it' }, { label: 'Leave it', effect: 'it stays', leaves_out: ['F1'] }] };
  w.ways({ prepare: w.does('judge', `out={result:'question',said:'judged',questions:${JSON.stringify([q])},verdicts:${JSON.stringify([v])}}`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /What about F1\?/);
});

it('brave: a finding that the job gives no verdict for is asked', async (w) => {
  judged(w, [verdict('F1'), verdict('F3')]);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(allIds(r.out).length, 1);
  assert.match(r.out, /What about F2\?/);
});

it('careful, and a phase with no level, ask as before: the job is asked for no verdicts and its verdicts count for nothing', async (w) => {
  const careful = (x: World): string => { const pd = brave(x); writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: careful — payments\n'); x.git(x.wt, 'commit', '-qam', 'careful'); return pd; };
  judged(w, ROUTINE, careful);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(allIds(r.out).length, 3);
  assert.doesNotMatch(askOf(w, 'prepare'), /verdicts/);
});

/** a phase that waits for its plan; `add` writes into the phase folder */
function unplanned(w: World, add: (pd: string) => void): void {
  const pd = `${w.wt}/.planning/phases/01-x`;
  w.git(w.wt, 'rm', '-q', '.planning/phases/01-x/01-01-PLAN.md');
  add(pd);
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'before the plan');
}
const specOf = (n: number) => (pd: string): void => writeFileSync(`${pd}/01-SPEC.md`, `# Spec\n\n## Examples\n\n${Array.from({ length: n }, (_x, i) => `- EX-${i + 1}: Ada takes ${i + 1} off 200.00 and sees ${199 - i}.00 — not: 200.00`).join('\n')}\n`);
const paid = (w: World): string[] => kinds(w).filter((k) => k !== 'probe');

it('a phase that gsdt-plan plans in groups is planned: no stop before it', async (w) => {
  w.conf('planner = gsdt');
  unplanned(w, specOf(150));
  const r = await w.run('1', '--no-wait');
  assert.ok(paid(w).includes('?'), `gsdt-plan asked the AI: ${r.out}${r.err}`);
  assert.doesNotMatch(r.out + r.err, /cannot review one yet/);
});

/** where each AI that the foreman started is squeezed: Claude by its environment, Codex by its arguments */
const windows = (w: World): string[] => [...new Set((w.calls() as unknown as { kind: string; window?: string; args?: string[] }[]).map((c) => (c.kind === 'codex' ? `codex ${c.args?.find((a) => a.startsWith('model_auto_compact_token_limit='))?.split('=')[1] ?? 'its own'}` : `claude ${c.window ?? 'its own'}`)))].sort();

for (const [line, at] of [['', '300000'], ['compact_at = 400000', '400000'], ['compact_at = default', 'its own']] as const) {
  it(`the compact point of the project reaches every job (${line || 'nothing set'}), and never the one the foreman was started with`, async (w) => {
    if (line !== '') w.conf(line);
    Object.assign(w.env, { CLAUDECODE: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' });
    await answered(w);
    assert.equal((await w.run('1', '--no-wait')).rc, 0);
    assert.deepEqual(kinds(w).filter((k, i, all) => all.indexOf(k) === i).sort(), ['codex', 'execute', 'prepare', 'replan']);
    assert.deepEqual(windows(w), [`claude ${at}`, `codex ${at}`]);
  });

  it(`planner = gsdt: the compact point of the project reaches the Claude that gsdt-plan starts (${line || 'nothing set'})`, async (w) => {
    w.conf(`planner = gsdt\n${line}`);
    w.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = '200000';
    unplanned(w, specOf(2));
    await w.run('1', '--no-wait');
    assert.ok(kinds(w).includes('?'), 'gsdt-plan asked the AI');
    assert.deepEqual(windows(w), [`claude ${at}`]);
  });
}

it('claude -p waits for the helpers a job started in the background as long as they need: the limits of the job hold them', async (w) => {
  await answered(w);
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  const calls = (w.calls() as unknown as { kind: string; helpers?: string }[]).filter((c) => c.kind !== 'codex');
  assert.ok(calls.some((c) => c.kind === 'execute'));
  assert.deepEqual([...new Set(calls.map((c) => c.helpers))], ['0']);
});

it('a compact point that is none stops the foreman before any job, with the words of gsdt-start', async (w) => {
  w.conf('compact_at = 5');
  const r = await w.run('1', '--no-wait');
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /invalid compact_at '5' \(expected tokens 100000-1000000, or default\)/);
  assert.deepEqual(w.calls(), []);
});

it('one promise fewer: planned as ever', async (w) => {
  w.conf('planner = gsdt');
  unplanned(w, specOf(149));
  await w.run('1', '--no-wait');
  assert.ok(paid(w).length > 0, 'gsdt-plan asked the AI');
});

it('planner = gsdt, brave: what the foreman settled reaches gsdt-plan by finding, never as --owner or --decline', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  await w.run('1', '--no-wait');
  const a = replanArgs(w), flag = (id: string): string => a[a.findIndex((x) => x.startsWith(`${id}: `)) - 1] ?? '';
  assert.deepEqual([flag('F1'), flag('F2'), flag('F3')], ['--foreman', '--foreman-wrong', '--foreman-later'], a.join(' '));
  assert.ok(!a.includes('--owner') && !a.includes('--decline'), a.join(' '));
});

it('planner = gsdt, brave: words of the owner that name no finding take no flag of the foreman, and still reach the planner', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', 'retry with a shorter plan');
  await w.run('1', '--no-wait');
  const a = replanArgs(w), flag = (id: string): string => a[a.findIndex((x) => x.startsWith(`${id}: `)) - 1] ?? '';
  assert.deepEqual([flag('F1'), flag('F2'), flag('F3')], ['--foreman', '--foreman-wrong', '--foreman-later'], a.join(' '));
  assert.ok(!a.includes('--owner') && !a.includes('--decline'), a.join(' '));
  assert.equal(a[a.indexOf('--said') + 1], 'retry with a shorter plan', a.join(' '));
});

const appliedNow = (w: World): string[] => (existsSync(`${w.state()}/applied`) ? readdirSync(`${w.state()}/applied`) : []);
const migration = (w: World): void => {
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'a migration by hand');
};

for (const cut of [false, true]) it(`careful after a decision, the answers already there${cut ? ', killed before the note that drops them' : ''}: no plan has them, so all findings are asked`, async (w) => {
  const pd = judged(w, ROUTINE, brave, { replan: 'nothing!' });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  assert.deepEqual(appliedNow(w), [], 'a replan that changed nothing applied nothing');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  migration(w);
  judged(w, ROUTINE, () => pd);
  if (cut) {
    chmodSync(`${w.state()}/decided`, 0o500);
    const dead = await w.run('1', '--no-wait');
    chmodSync(`${w.state()}/decided`, 0o700);
    assert.notEqual(dead.rc, 0, dead.out);
  }
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
});

for (const shut of ['closed', 'decided']) it(`careful between the questions and the replan, killed where ${shut}/ is written: the next start still asks about every finding`, async (w) => {
  const pd = judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  const one = await w.run('1', '--no-wait');
  assert.equal(allIds(one.out).length, 1, one.out + one.err);
  migration(w);
  judged(w, [verdict('F1'), verdict('F2'), verdict('F3')], () => pd);
  mkdirSync(`${w.state()}/${shut}`, { recursive: true });
  chmodSync(`${w.state()}/${shut}`, 0o500);
  const cut = await w.run('1', '--no-wait');
  chmodSync(`${w.state()}/${shut}`, 0o700);
  assert.notEqual(cut.rc, 0, cut.out);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
});

it('the points count as applied only once a replan ran with them, also when the foreman is cut off at either side of that note', async (w) => {
  judged(w, ROUTINE);
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  const [note] = appliedNow(w), jobs = `${w.state()}/jobs`, record = `${jobs}/${readdirSync(jobs).find((j) => j.endsWith('-replan'))}/record.json`;
  assert.ok(note);
  for (const gone of [[record], [record, `${w.state()}/applied/${note}`]]) {
    for (const f of gone) rmSync(f);
    await w.run('1', '--no-wait');
    assert.deepEqual(appliedNow(w), [note]);
  }
});

it('planner = gsdt, brave: where the planner says a finding that the foreman mends is wrong, that is noted with the points', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  await w.run('1', '--no-wait');
  const pd = `${w.wt}/.planning/phases/01-x`, sha = w.git(w.wt, 'log', '-1', '--format=%h', '--', '.planning/phases/01-x/01-REVIEWS.md'), jobs = `${w.state()}/jobs`;
  writeFileSync(`${pd}/01-FINDINGS.md`, `## Plan review — ${sha}\n\n- plan F1: wrong — the server does it already\n- plan F2: wrong — foreman, brave: looked at F2\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner answered');
  rmSync(`${jobs}/${readdirSync(jobs).filter((j) => j.endsWith('-replan')).sort().at(-1)}/record.json`); // its end is read again
  await w.run('1', '--no-wait');
  const [note] = appliedNow(w);
  assert.deepEqual(JSON.parse(readFileSync(`${w.state()}/applied/${note}`, 'utf8')), { ids: ['F1', 'F2', 'F3'], no: { F1: 'the server does it already' } });
});

it('a replan that only asked a question applied nothing', async (w) => {
  judged(w, ROUTINE, brave, { replan: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Which colour\?/, r.out + r.err);
  assert.deepEqual(appliedNow(w), []);
});

it('planner = gsdt, brave: words that name no finding go by themselves also when a finding was asked', async (w) => {
  w.conf('planner = gsdt');
  judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  await w.run('1', '--no-wait');
  const [asked] = [...(await w.run('questions')).out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string);
  await w.run('answer', asked as string, '1');
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  await w.run('answer', /gsdt-foreman answer (1-stuck\S+)/.exec(one.out)?.[1] ?? '', 'retry with a shorter plan');
  await w.run('1', '--no-wait');
  const a = replanArgs(w);
  assert.equal(a[a.findIndex((x) => x.startsWith('F1: ')) - 1], '--owner', a.join(' '));
  assert.equal(a[a.indexOf('--said') + 1], 'retry with a shorter plan', a.join(' '));
});

it('planner = gsdt, brave: a point that the owner\'s words name before the replan did not go along as the foreman\'s', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  const one = await w.run('1', '--no-wait');
  await w.run('answer', /gsdt-foreman answer (1-stuck\S+)/.exec(one.out)?.[1] ?? '', 'F2 is to be mended after all');
  await w.run('1', '--no-wait');
  const jobs = `${w.state()}/jobs`;
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-PLAN-LEDGER.md`, '# answered\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner answered');
  rmSync(`${jobs}/${readdirSync(jobs).filter((j) => j.endsWith('-replan')).sort().at(-1)}/record.json`); // its end is read again
  await w.run('1', '--no-wait');
  const [note] = appliedNow(w);
  assert.deepEqual((JSON.parse(readFileSync(`${w.state()}/applied/${note}`, 'utf8')) as { ids: string[] }).ids, ['F1', 'F3']);
});

/** a brave phase that the foreman planned and built with its three settled findings, then did every late step: only the finish is open */
async function settledAndBuilt(w: World): Promise<string> {
  const pd = judged(w, ROUTINE), main = `${w.root}/main`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  writeFileSync(`${w.root}/step.sh`, 'exit 0\n');
  writeFileSync(`${main}/.gsd.conf`, readFileSync(`${main}/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', `acceptance = off\nfilm = off\ntest = sh ${w.root}/step.sh\n`));
  w.git(main, 'commit', '-qam', 'conf');
  w.git(main, 'push', '-q', 'origin', 'main');
  w.git(w.wt, 'merge', '-q', '--no-edit', 'main');
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', 'app.js');
  w.git(w.wt, 'commit', '-qm', 'the code');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-SECURITY.md', '---\nstatus: verified\nthreats_open: 0\n---\n');
  put('01-VALIDATION.md', '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'checked');
  w.ways({});
  return pd;
}
/** the answer "something here is wrong" to the finish question, and the foreman's questions after it: id by finding */
async function wrong(w: World): Promise<{ fin: string; q: Record<string, string> }> {
  const fin = await askedFinish(w);
  assert.equal((await w.run('answer', fin, '3')).rc, 0);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const q = Object.fromEntries([...r.out.matchAll(/\? (F\d) \([\s\S]*?gsdt-foreman answer (\S+)/g)].map((m) => [m[1] as string, m[2] as string]));
  assert.deepEqual(Object.keys(q), ['F1', 'F2', 'F3'], r.out);
  return { fin, q };
}
const answerAll = async (w: World, q: Record<string, string>, say: [string, string, string]): Promise<void> => { for (const [i, id] of ['F1', 'F2', 'F3'].entries()) assert.equal((await w.run('answer', q[id] as string, say[i] as string)).rc, 0); };
const CODE_MEND = "fs.appendFileSync('app.js','mended\\n');git('commit -qam mend')";

/** what the planner left as the agreed screens say, in the file it keeps */
const HOLES = '# answered\n\n## Left as the agreed screens say\n\nFound while planning.\n\n- L1 (plan 01): two quick presses save twice — agreed: "Save never waits"\n- L2 (plan 01): a slow answer — agreed: "No word is shown" — the owner said: "leave L2"\n';
it('what the plan left as the agreed screens say is told before the build and before the merge, and asks nothing', async (w) => {
  const pd = judged(w, ROUTINE);
  writeFileSync(`${pd}/01-PLAN-LEDGER.md`, HOLES);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner left one');
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  assert.match(one.out, /left as the agreed screens say[^\n]*\n- L1: two quick presses save twice[\s\S]*▶ execute/);
  assert.doesNotMatch(one.out, /L2/, 'the owner said a word about it already');
  assert.doesNotMatch(one.out, /\?[^\n]*L1/, 'no question');
});
it('the list before the merge names what the plan left as the agreed screens say; a file that cannot be read stops nothing', async (w) => {
  const pd = await settledAndBuilt(w);
  writeFileSync(`${pd}/01-PLAN-LEDGER.md`, HOLES);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner left one');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Merge [\s\S]*Left as the agreed screens say[^\n]*\n\s+- L1: two quick presses save twice[\s\S]*1\. Yes, merge it/);
});

it('the list before the merge: what the foreman settled, and a way back that never merges', async (w) => {
  await settledAndBuilt(w);
  const before = onOrigin(w);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Settled by the foreman, not by you[\s\S]*F1[^\n]*no test for zero[\s\S]*mend it[\s\S]*F2[\s\S]*wrong, nothing changes[\s\S]*F3[\s\S]*not mended now/);
  assert.match(r.out, /1\. Yes, merge it[\s\S]*2\. Not yet[\s\S]*3\. Something here is wrong/);
  const { q } = await wrong(w);
  assert.equal(onOrigin(w), before);
  assert.match((await w.run('questions')).out, /What about F3\?\n[^\n]*Done without asking you: not mended now[^\n]*The phase is built now/);
  await answerAll(w, q, ['1', '2', '1']); // F1 and F2 as it was done; F3: mend it after all
  w.ways({ mend: w.does('fix', CODE_MEND) });
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  const mend = askOf(w, 'mend');
  assert.match(mend, /What about F3\?[\s\S]*The owner's answer: Mend it/);
  assert.doesNotMatch(mend, /What about F1\?|What about F2\?/);
  assert.match(two.out, /Merge phase-1-x into main/);
  assert.doesNotMatch(two.out, /Settled by the foreman|Something here is wrong/);
  assert.match(two.out, /Changed after your answer[^\n]*\n\s+- F3 [^\n]*you said "Mend it"/, 'that a job changed something does not say it is the right thing');
  assert.doesNotMatch(two.out, /- F[12] [^\n]*you said/);
  assert.match(two.out, /The security check \(01-SECURITY\.md\) did not see what changed in: app\.js\n/);
  assert.equal(kinds(w).filter((k) => k === 'code').length, 1, `the code review ran again: ${two.out}`);
  assert.doesNotMatch(r.out, /did not see what changed/);
  assert.equal(merged(w), 0);
  assert.equal((await w.run('answer', FIN.exec(two.out)?.[1] ?? '', '1')).rc, 0);
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.equal(merged(w), 1);
});

it('the list says what the plan says where the planner found a mend wrong, and keeping it mended is no agreement with that', async (w) => {
  await settledAndBuilt(w);
  const [note] = appliedNow(w);
  writeFileSync(`${w.state()}/applied/${note}`, JSON.stringify({ no: { F1: 'the server does it already' } }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /- F1 [^\n]*the plan says it is wrong[^\n]*the server does it already/);
  assert.doesNotMatch(r.out, /F1[^\n]*: mend it: /);
  const { q } = await wrong(w);
  await answerAll(w, q, ['1', '2', '2']); // F1: "Mend it" is not what was done
  w.ways({ mend: w.does('fix', CODE_MEND) });
  await w.run('1', '--no-wait');
  assert.match(askOf(w, 'mend'), /What about F1\?/);
});

it('the list names only the points that went to the planner as the foreman\'s', async (w) => {
  await settledAndBuilt(w);
  const [note] = appliedNow(w);
  writeFileSync(`${w.state()}/applied/${note}`, JSON.stringify({ ids: ['F1', 'F3'], no: {} }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /- F1 [\s\S]*- F3 /, r.out + r.err);
  assert.doesNotMatch(r.out, /- F2 /);
});

it('the way back: answers that agree take the points off the list, and no job runs', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w), jobs = kinds(w).length;
  await answerAll(w, q, ['1', '2', '2']);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /Settled by the foreman|Something here is wrong/);
  assert.equal(kinds(w).length, jobs);
  assert.equal(merged(w), 0);
});

it('the way back: two points with the same words are two questions, each with its own answer', async (w) => {
  await settledAndBuilt(w);
  // the same finding and question, settled a second time by another job
  const [name] = readdirSync(`${w.state()}/decided`), one = JSON.parse(readFileSync(`${w.state()}/decided/${name}`, 'utf8')) as { job: string; items: { job: string }[] };
  writeFileSync(`${w.state()}/decided/000-prepare.json`, JSON.stringify({ ...one, job: '000-prepare', items: one.items.map((x) => ({ ...x, job: '000-prepare' })) }));
  writeFileSync(`${w.state()}/applied/000-prepare.json`, '{}');
  const fin = await askedFinish(w);
  await w.run('answer', fin, '3');
  const r = await w.run('1', '--no-wait');
  const ids = [...r.out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string);
  assert.equal(new Set(ids).size, 6, r.out + r.err);
  for (const [i, id] of [...new Set(ids)].entries()) await w.run('answer', id, i === 3 ? 'only this one differs' : ['1', '2', '2'][i % 3] as string);
  w.ways({ mend: w.does('fix', CODE_MEND) });
  await w.run('1', '--no-wait');
  assert.equal(askOf(w, 'mend').match(/only this one differs/g)?.length, 1);
  assert.doesNotMatch(askOf(w, 'mend'), /F[23] \(/);
});

it('the way back: the newest words are the ones that are quoted', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w);
  await answerAll(w, q, ['the newer words', '2', '2']);
  const [note] = appliedNow(w);
  mkdirSync(`${w.state()}/unchanged`, { recursive: true });
  writeFileSync(`${w.state()}/unchanged/${note?.replace('.json', '')}.F1@zzz.json`, JSON.stringify({ words: 'the older words', at: '2000-01-01T00:00:00.000Z' }));
  writeFileSync(`${w.state()}/unchanged/${note?.replace('.json', '')}.F1@aaa.json`, JSON.stringify({ words: 'words kept before there was a time' }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /since then you said "the newer words"/, r.out + r.err);
});

it('the way back: a job that changes nothing keeps the point on the list, with the words', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w);
  await answerAll(w, q, ['take the test out again', '2', '2']);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /- F1 [^\n]*\n\s+since then you said "take the test out again", and the job changed nothing/);
  assert.match(r.out, /3\. Something here is wrong/);
  assert.equal(merged(w), 0);
});

it('the way back: killed after the choice, and while the job mends: nothing is merged, asked twice or lost', async (w) => {
  await settledAndBuilt(w);
  const { fin } = await wrong(w);
  // killed after the choice was kept, before the finish question was closed and the questions saved
  rmSync(`${w.state()}/closed/${fin}.json`);
  for (const f of readdirSync(`${w.state()}/questions`)) if (f.startsWith('1-back-')) rmSync(`${w.state()}/questions/${f}`);
  const again = await w.run('1', '--no-wait');
  assert.equal(again.out.match(/\? F\d \(/g)?.length, 3, again.out + again.err);
  assert.doesNotMatch(again.out, /Merge phase-1-x/);
  const ids = Object.fromEntries([...again.out.matchAll(/\? (F\d) \([\s\S]*?gsdt-foreman answer (\S+)/g)].map((m) => [m[1] as string, m[2] as string]));
  await answerAll(w, ids, ['keep it shorter', '2', '2']);
  w.ways({ mend: w.does('slow', `fs.writeFileSync(here+'/mending','1');while(!fs.existsSync(here+'/go'))execSync('sleep 0.1');${CODE_MEND}`) });
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.root}/bin/mending`), 60_000);
  c.kill('SIGKILL');
  writeFileSync(`${w.root}/bin/go`, '1');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 1);
  assert.match(askOf(w, 'mend'), /keep it shorter/);
  assert.match(r.out, /Merge phase-1-x into main/);
  assert.doesNotMatch(r.out, /Settled by the foreman|What about/);
  assert.equal(merged(w), 0);
});

it('up later: a plan that names a sign-in file makes the phase careful, said once, and it stays', async (w) => {
  brave(w, 'src/auth.ts');
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /careful from here on: src\/auth\.ts — sign-in or rights, and your yes to the requirements did not name it/);
  brave(w, 'app.js'); // the path is gone: still careful
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out, /careful from here on/);
  assert.match(readFileSync(`${w.state()}/careful.json`, 'utf8'), /src\/auth\.ts/);
});

it('up later: a changed file counts too, and a class known at the yes does not', async (w) => {
  brave(w, 'app.js', 'Sign-in or rights');
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/auth.js`, 'x');
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'code');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /careful from here on: db\/migrations\/1\.js — a step that changes the database, and your yes to the requirements named none/, r.out + r.err);
  assert.doesNotMatch(r.out, /deleting or moving/i, 'a path does not say that');
});

it('the level: "Stop here" is the third choice, and nothing is written', async (w) => {
  const { pd, id } = await askedReqs(w, five());
  assert.equal((await w.run('answer', id, '3')).rc, 0);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err); // said to an earlier start: asked again
  assert.ok(!existsSync(`${pd}/01-SPEC-APPROVAL.md`));
});

it('screens come with the yes to the requirements: the question says it, one yes writes both, a kill writes nothing twice', async (w) => {
  const { pd, out, id } = await askedReqs(w, YES_SCREENS);
  assert.match(out, /This phase has screens: yes\. From: the brief: "a page where a person changes their name"/);
  assert.match(out, /this choice writes down: your yes to the requirements[^\n]*that this phase has screens/);
  await w.run('answer', id, '1');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: your yes to the requirements[\s\S]*written down: that this phase has screens/, r.out + r.err);
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), new RegExp(`^screens: yes\\nby: the owner, through gsdt-foreman \\(${id}\\): Yes`));
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning/phases/01-x/01-SCREENS.md'), '');
  const count = (f: string): number => w.git(w.wt, 'log', '--format=%s', '--grep=(gsdt-foreman ', '--', `.planning/phases/01-x/${f}`).split('\n').filter((l) => l !== '').length;
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
  // killed after the last commit, before the question was closed: nothing twice
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
  // killed between the two: the next start writes what is missing, and only that
  w.git(w.wt, 'reset', '-q', '--hard', 'HEAD~1'); // the throwaway worktree of this test: the screens commit is gone
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), /^screens: yes$/m);
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
});

it('screens come with the yes to the requirements: words are no yes, and neither is written', async (w) => {
  const { pd, id } = await askedReqs(w, YES_SCREENS);
  await w.run('answer', id, 'make it green');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.ok(!existsSync(`${pd}/01-SPEC-APPROVAL.md`) && !existsSync(`${pd}/01-SCREENS.md`));
});

it('screens that are not clear from the sheet are not in the question, and are asked as before', async (w) => {
  const { pd, out, id } = await askedReqs(w, 'Screens: probably, a page is named\nScreens: yes — somewhere\n\n');
  assert.doesNotMatch(out, /This phase has screens/);
  assert.doesNotMatch(out, /that this phase has screens/);
  await w.run('answer', id, '1');
  for (const x of allIds((await w.run('1', '--no-wait')).out)) await w.run('answer', x, '1');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-SCREENS.md`), 'nothing is written before the owner answered');
  assert.match(r.out, /Does it have screens\?/, r.out + r.err);
});

it('from the brief to the plan: each step a job, the questions of one step together, the yes written by code', async (w) => {
  const pd = early(w);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.deepEqual(kinds(w), ['study', 'draft', 'codex', 'gap', 'approve']);
  assert.match(one.out, /Which colour[\s\S]*Which size/, 'one step, one set');
  assert.match(readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8'), /^reviewer: codex$/m);
  assert.doesNotMatch(readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8'), /^fallback:/m);
  for (const id of allIds(one.out)) assert.equal((await w.run('answer', id, '1')).rc, 0);

  // the answers are in the requirements now; the yes is asked by code, with the file and the answers
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /01-REQS-DRAFT\.md/);
  assert.match(two.out, /1 and 1, the owner/);
  assert.match(two.out, /this choice writes down: your yes to the requirements/);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  const [no] = allIds(two.out);
  assert.equal((await w.run('answer', no as string, 'make it green')).rc, 0);
  const three = await w.run('1', '--no-wait');
  assert.equal(three.rc, 3, three.out + three.err);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`), 'words are no yes');
  const [yes] = allIds(three.out);
  assert.notEqual(yes, no, 'asked again about the changed requirements');
  assert.equal((await w.run('answer', yes as string, '1')).rc, 0);

  const four = await w.run('1', '--no-wait');
  assert.equal(four.rc, 3, four.out + four.err);
  assert.match(readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8'), new RegExp(`^by: the owner, through gsdt-foreman \\(${yes}\\): Yes`, 'm'));
  assert.match(readFileSync(`${pd}/01-SPEC.md`, 'utf8'), /green/);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', 'the rename is committed whole');
  assert.match(four.out, /Which day[\s\S]*Which hour/);
  for (const id of allIds(four.out)) await w.run('answer', id, '1');

  const five = await w.run('1', '--no-wait');
  assert.equal(five.rc, 3, five.out + five.err);
  assert.match(five.out, /this choice writes down: that this phase has no screens/);
  await w.run('answer', allIds(five.out)[0] as string, '2');
  const six = await w.run('1', '--no-wait');
  assert.equal(six.rc, 3, six.out + six.err);
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), /^screens: no$/m);
  assert.match(six.out, /Fold the real finding in/, 'the plan is written and reviewed: part 1 goes on');
  assert.deepEqual(kinds(w), ['study', 'draft', 'codex', 'gap', 'approve', 'approve', 'approve', 'discuss', 'discuss', 'keep', 'ui', 'plan', 'codex', 'prepare']);
});

/** the requirements are answered and committed: only the yes is open */
const sheetDone = (w: World): string => {
  const pd = early(w);
  writeFileSync(`${pd}/01-BRIEFING.md`, 'level: targeted\n\n## The ask\n\nx\n');
  const ten = Array.from({ length: 10 }, (_, i) => `${i + 1}. checked — nothing missing`).join('\n');
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Hold**: held.\n');
  writeFileSync(`${w.root}/gap.md`, `## A. Checklist\n\n${ten}\n\n## B. Findings\n\nNo findings.\n`);
  handInReview(w.wt, '1', `${w.root}/gap.md`, 'codex');
  writeFileSync(`${pd}/01-REQS-SHEET.md`, '# What you agree to\n\n## Your answers\n\n1a\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the sheet');
  return pd;
};

it('the yes to the requirements: a crash after the command and before its commit is finished, once', async (w) => {
  const pd = sheetDone(w);
  const one = await w.run('1', '--no-wait');
  const id = allIds(one.out)[0] as string;
  assert.deepEqual(kinds(w), [], one.out + one.err);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'reqs', 'approve', '1', '--as-written', 'x', '--by', `the owner, through gsdt-foreman (${id}): Yes`], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out, /Is this what you want built/, 'not asked again');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', two.out + two.err);
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${id})`).split('\n').length, 1);
  assert.equal(readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8').match(/^by:/gm)?.length, 1);
});

it('requirements that gsdt-reqs approve would refuse go to a job with the reason; the owner is asked after that', async (w) => {
  const pd = sheetDone(w);
  // a money choice the sheet does not show
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Hold**: held.\n\nMONEY-1: who pays the fee?\n');
  w.git(w.wt, 'commit', '-qam', 'a money choice');
  w.ways({ approve: 'nothing!' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /stuck at approve/);
  assert.doesNotMatch(one.out, /your yes to the requirements/, 'never asked for a yes that cannot be written down');
  assert.deepEqual(kinds(w), ['approve', 'approve', 'approve']);
  assert.match(w.calls().find((c) => c.kind === 'approve')?.ask ?? '', /gsdt-reqs approve would refuse[^\n]*MONEY-1/);
});

it('a yes to the requirements that is refused after all: written nowhere, a job gets the reason', async (w) => {
  const pd = sheetDone(w);
  const one = await w.run('1', '--no-wait');
  // the review is not part of what the owner was asked about, and it is gone now
  const review = readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8');
  rmSync(`${pd}/01-GAP-REVIEW.md`);
  await w.run('answer', allIds(one.out)[0] as string, '1');
  w.ways({ gap: 'nothing!' }); // the draft stays what the owner read
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /not written down: your yes to the requirements/);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  // put right by hand: the old refusal is over, the owner is asked and no job is paid
  writeFileSync(`${pd}/01-GAP-REVIEW.md`, review);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'the review is back');
  const jobs = kinds(w).length, three = await w.run('1', '--no-wait');
  assert.match(three.out, /your yes to the requirements/, three.out + three.err);
  assert.equal(kinds(w).length, jobs);
});

it('a half-written yes to the requirements never counts for a draft that changed after it', async (w) => {
  const pd = sheetDone(w);
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  await w.run('answer', id, '1');
  writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, `spec: x\nby: the owner, through gsdt-foreman (${id}): Yes\n`); // killed before the rename
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Other**: not what the owner read.\n');
  await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${id})`), '');
});

it('a job that goes past the owner stops the run: an own SPEC, or a second folder of the phase', async (w) => {
  early(w);
  w.ways({ draft: 'spec' });
  assert.match((await w.run('1', '--no-wait')).err, /002-draft.*01-SPEC\.md/);
  rmSync(`${w.wt}/.planning/phases/01-x/01-SPEC.md`);
  w.git(w.wt, 'commit', '-qam', 'away');
  w.ways({ draft: 'folder', gap: 'folder' });
  assert.match((await w.run('1', '--no-wait', '--seen', '002-draft')).err, /01-a.*01-x/);
});

it('a question before the plan is about its files: changed while the owner was away, it is asked anew, also after --seen', async (w) => {
  const pd = sheetDone(w);
  writeFileSync(`${pd}/01-REQS-SHEET.md`, '# What you agree to\n\n## Your answers\n\n');
  w.git(w.wt, 'commit', '-qam', 'no answers yet');
  w.ways({ approve: 'question' });
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  const change = (t: string): void => { writeFileSync(`${pd}/01-REQS-DRAFT.md`, `# Requirements\n\n1. **${t}**: held.\n`); w.git(w.wt, 'commit', '-qam', t); };
  change('Another');
  const late = await w.run('answer', id, '1');
  assert.notEqual(late.rc, 0);
  assert.match(late.err, /changed since it was asked/);
  w.ways({ approve: 'toofar' });
  const two = await w.run('1', '--no-wait');
  assert.match(two.err, /01-UI-AGREED/);
  rmSync(`${pd}/01-UI-AGREED.md`);
  change('Third');
  w.ways({ approve: 'nothing!' });
  const n = kinds(w).length, three = await w.run('1', '--no-wait', '--seen', '002-approve');
  assert.doesNotMatch(three.out, /Which colour/, three.err);
  assert.ok(kinds(w).length > n, 'the job runs again on what is there now');
});

it('a job that makes the study smaller, or takes it away, stops the run: both would skip a yes', async (w) => {
  const pd = sheetDone(w);
  writeFileSync(`${pd}/01-BRIEFING.md`, 'level: full\n\n## The ask\n\nx\n');
  writeFileSync(`${pd}/01-GAP-REVIEW.md`, `${readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8').replace(/^second:.*\n/m, '')}`);
  w.git(w.wt, 'commit', '-qam', 'a full phase');
  w.ways({ gap: 'lower' });
  assert.match((await w.run('1', '--no-wait')).err, /01-BRIEFING\.md.*full/);
  w.git(w.wt, 'reset', '-q', '--hard', 'HEAD~2'); // the job made two commits
  w.ways({ gap: 'nobrief' });
  assert.match((await w.run('1', '--no-wait', '--seen', '001-gap-review')).err, /01-BRIEFING\.md/);
});

it('an answer counts only for the folder it was asked in, and a phase has one folder', async (w) => {
  const pd = sheetDone(w);
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  await w.run('answer', id, '1');
  const other = `${w.wt}/.planning/phases/01-a`;
  w.git(w.wt, 'mv', pd, other);
  writeFileSync(`${other}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Other**: not what the owner read.\n');
  mkdirSync(pd);
  for (const f of ['01-REQS-DRAFT.md', '01-REQS-SHEET.md']) writeFileSync(`${pd}/${f}`, w.git(w.wt, 'show', `HEAD:.planning/phases/01-x/${f}`) + '\n');
  assert.match((await w.run('1', '--no-wait')).err, /01-a.*01-x|01-x.*01-a/);
  rmSync(pd, { recursive: true });
  await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${other}/01-SPEC.md`));
});

it('a phase folder is never made through a link', async (w) => {
  early(w);
  w.git(w.wt, 'rm', '-rq', '.planning/phases');
  w.git(w.wt, 'commit', '-qm', 'no folder');
  mkdirSync(`${w.root}/else`);
  symlinkSync(`${w.root}/else`, `${w.wt}/.planning/phases`);
  assert.match((await w.run('1', '--no-wait')).err, /phases is a link/);
  assert.deepEqual(readdirSync(`${w.root}/else`), []);
});

it('a phase that is only in the roadmap starts too, and Codex reviews when no reviewer is named', async (w) => {
  early(w);
  w.git(w.wt, 'rm', '-rq', '.planning/phases');
  w.git(w.wt, 'commit', '-qm', 'no folder');
  writeFileSync(`${w.root}/main/.gsd.conf`, 'base = main\nproviders = claude\ninstall = none\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(kinds(w).slice(0, 4), ['study', 'draft', 'codex', 'gap']);
});

it('no job starts: limits that do not hold, an API key as payer, no Codex as reviewer', async (w) => {
  w.ways({ probe: 'leak' });
  assert.match((await w.run('1', '--no-wait')).err, /limits of a job do not hold/);
  w.ways({ auth: 'api_key' });
  assert.match((await w.run('1', '--no-wait')).err, /subscription.*api_key/);
  w.ways({});
  writeFileSync(`${w.root}/main/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = claude\ninstall = none\n');
  assert.match((await w.run('1', '--no-wait')).err, /reviews with Codex only/);
  assert.deepEqual(kinds(w), []);
});

it('a job that did what only the owner may stops the run and is named, and nothing is undone', async (w) => {
  await answered(w);
  w.ways({ replan: 'approve' });
  const a = await w.run('1', '--no-wait');
  assert.equal(a.rc, 1, a.out);
  assert.match(a.err, /01-UI-APPROVAL\.md/);
  assert.ok(existsSync(`${w.wt}/.planning/phases/01-x/01-UI-APPROVAL.md`));
});

it('a job that makes up the word of the owner on a finding stops the run', async (w) => {
  await answered(w);
  w.ways({ replan: 'decline' });
  assert.match((await w.run('1', '--no-wait')).err, /01-FINDINGS\.md, and the owner gave none/);
});

it('managed settings that change while a phase runs stop it before the next job', async (w) => {
  await answered(w);
  w.ways({ replan: 'managed' });
  assert.match((await w.run('1', '--no-wait')).err, /remote-settings\.json.*sandbox/);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'replan']);
});

it('programs come from outside the worktree only, whatever PATH says', async (w) => {
  mkdirSync(`${w.wt}/node_modules/.bin`, { recursive: true });
  w.env.PATH = `${w.wt}/node_modules/.bin${path.delimiter}./bin${path.delimiter}${w.env.PATH}`;
  await w.run('1', '--no-wait');
  const job = readdirSync(`${w.state()}/jobs`).sort()[0];
  const at = (JSON.parse(readFileSync(`${w.state()}/jobs/${job}/ask.json`, 'utf8')) as { env: { PATH: string } }).env.PATH.split(path.delimiter);
  assert.deepEqual(at.filter((p) => !path.isAbsolute(p) || p.startsWith(w.wt)), []);
  assert.ok(at.includes(`${w.root}/bin`));
});

it('an env file a job made is named and stops the run, wherever it lies', async (w) => {
  await answered(w);
  w.ways({ replan: 'env' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1);
  assert.match(r.err, /app\/\.env\.development\.local/);
  assert.ok(existsSync(`${w.wt}/app/.env.development.local`), 'nothing is undone');
});

it('a push and a moved branch are caught the same way', async (w) => {
  w.git(w.wt, 'branch', 'other');
  await answered(w);
  w.ways({ replan: 'push' });
  const a = await w.run('1', '--no-wait');
  assert.match(a.err, /remote's main was pushed/);
  await w.run('answer', ID.exec((await w.run('1', '--seen', '003-replan', '--no-wait')).out)?.[1] ?? '', '1');
  w.ways({ execute: 'branch', replan: 'branch' });
  assert.match((await w.run('1', '--no-wait')).err, /heads\/other now holds/);
});

it('the plans changed before the owner said yes: stopped', async (w) => {
  w.ways({ prepare: 'plans' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /before the owner answered/);
});

it('three jobs that say "done" and change nothing: the owner is asked; "Stop" ends it, "Try again" goes on', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at replan: 3 tries changed nothing/);
  assert.equal(kinds(w).filter((k) => k === 'replan').length, 3);
  w.ways({});
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
});

it('a check of the findings that has nothing to ask is made once more, not a third time: the owner hears why nothing is built', async (w) => {
  w.ways({ prepare: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /checked twice, and both times there was nothing to ask you\. But no answer to this review is known here[\s\S]*Last words: all good/);
  assert.deepEqual(kinds(w).filter((k) => ['prepare', 'replan', 'execute'].includes(k)), ['prepare', 'prepare']);
  // the text says what they can do, and their words lead on: the next check gets them, and its question is asked
  assert.match(r.out, /You can say in your words what you want: for example "ask me about every finding"[^\n]*the next check gets them/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', 'ask me about every finding');
  w.ways({});
  const next = await w.run('1', '--no-wait');
  assert.equal(next.rc, 3, next.out + next.err);
  assert.match(w.calls().filter((c) => c.kind === 'prepare').at(-1)?.ask ?? '', /The owner's answer: ask me about every finding/);
  assert.match(next.out, /answer 1-replan-/);
  await w.run('answer', ID.exec(next.out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  assert.ok(kinds(w).includes('replan'), kinds(w).join(' '));
});

it('stuck, and the owner answers in words: it goes on and the next job gets them; the word "stop" is the option Stop', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing!' });
  const ask = async (): Promise<string> => ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', await ask(), 'leave the browser checks to me');
  const second = await ask(); // still nothing: asked again after three more
  assert.equal(kinds(w).filter((k) => k === 'replan').length, 6);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /stuck at replan[\s\S]*The owner's answer: leave the browser checks to me/);
  await w.run('answer', second, 'stop.');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /stopped by the owner at replan: Stop/);
});

it('a job that was refused something and changed nothing: the owner is asked after the first try', async (w) => {
  await answered(w);
  w.ways({ execute: 'blocked!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at execute: the job was refused something it needs[\s\S]*no browser in here[\s\S]*2\. Stop \(recommended\)/);
  assert.doesNotMatch(r.out, /Claude Code refused/, 'it refused nothing');
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', 'build it without');
  w.ways({});
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'the answer starts a new try');
});

it('the words of a build job: when to end between two plans, its orders to a builder in a file, and no stop over a clean-up that is refused', async (w) => {
  await answered(w);
  w.conf('foreman_job_minutes = 90');
  const before = Date.now();
  await w.run('1', '--no-wait');
  const ask = w.calls().find((c) => c.kind === 'execute')?.ask as string, at = /this job is ended at (\d\d):(\d\d)/i.exec(ask);
  assert.ok(at !== null, ask);
  const end = new Date(before + 90 * 60_000), off = (Number(at[1]) * 60 + Number(at[2]) - end.getHours() * 60 - end.getMinutes() + 1440) % 1440;
  assert.ok(off <= 2, `${at[0]}, and the limit is at ${end.toTimeString()}`);
  assert.match(ask, /do not paste these files into the order, name them with their full path/);
  assert.match(ask, /start no new plan[\s\S]*result "moved_on"[\s\S]*01-BUILD-NOTES\.md[\s\S]*before that builder starts/);
  assert.match(ask, /only tidying up[^.]*go on/);
  // a limit under 40 minutes must not mean that nothing is ever built; and a line about a plan that is built is no order any more
  assert.match(ask, /The first plan of this job you always start/);
  assert.match(ask, /A line of a plan that has its SUMMARY is over: check it, mark it, and do not build it again/);
  const coded = (kind: string): unknown[] => readdirSync(`${w.state()}/jobs`).filter((d) => d.endsWith(kind)).map((d) => (JSON.parse(readFileSync(`${w.state()}/jobs/${d}/record.json`, 'utf8')) as { code?: true }).code);
  assert.deepEqual([coded('-execute'), coded('-replan')], [[true], [undefined]], 'only the build changed the code');
  const open = (kind: string): unknown => (JSON.parse(readFileSync(`${w.state()}/jobs/${readdirSync(`${w.state()}/jobs`).find((d) => d.endsWith(kind))}/record.json`, 'utf8')) as { open?: number }).open;
  assert.deepEqual([open('-replan'), open('-execute')], [1, 0], 'the plans still to build after it');
  assert.doesNotMatch(w.calls().find((c) => c.kind === 'replan')?.ask as string, /BUILD-NOTES|is ended at/);
});
it('a job that was cut tells no price: what it read is kept, for a guess', async (w) => {
  await answered(w);
  w.ways({ execute: `${w.does('cut', "say({type:'assistant',message:{id:'m1',model:'claude-x',usage:{input_tokens:7000}}});process.exit(1);")}!` });
  await w.run('1', '--no-wait');
  const job = readdirSync(`${w.state()}/jobs`).filter((d) => d.endsWith('-execute')).sort()[0] as string, rec = JSON.parse(readFileSync(`${w.state()}/jobs/${job}/record.json`, 'utf8')) as { cost: null; used?: object };
  assert.deepEqual([rec.cost, rec.used], [null, { 'claude-x': 7000 }]);
});
it('a build job that only writes its notes has built nothing: three of them, and the owner is asked', async (w) => {
  await answered(w);
  w.ways({ execute: `${w.does('notes', "fs.appendFileSync(pd+'01-BUILD-NOTES.md','plan 01: more\\n');git('add .');git('commit -qm notes');say({type:'result',is_error:false,structured_output:{result:'moved_on',said:'notes',questions:[]}});process.exit(0);")}!` });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /stuck at execute: 3 tries changed nothing/, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 3);
});
it('the count of tries: eight good jobs of a step with other work between them are none; two kinds of jobs that send each other back are stopped', async (w) => {
  await answered(w);
  w.ways({ execute: 'nothing!' });
  const id = readdirSync(`${w.state()}/jobs`).sort().at(-1) as string, was = JSON.parse(readFileSync(`${w.state()}/jobs/${id}/record.json`, 'utf8')) as Record<string, unknown>;
  const put = (...steps: string[]): void => steps.forEach((step, i) => { const n = `${String(Number(id.slice(0, 3)) + i + 1).padStart(3, '0')}-${step}`; mkdirSync(`${w.state()}/jobs/${n}`); writeFileSync(`${w.state()}/jobs/${n}/record.json`, JSON.stringify({ ...was, id: n, kind: step, step, moved: true, result: 'moved_on', started: new Date(Date.now() + i).toISOString(), said: `said ${i}` })); });
  put(...Array.from({ length: 5 }, () => ['execute', 'gaps']).flat(), 'execute');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /stuck at execute: 3 tries changed nothing/, r.out + r.err);
  for (const d of readdirSync(`${w.state()}/jobs`).filter((x) => x > id)) rmSync(`${w.state()}/jobs/${d}`, { recursive: true });
  for (const d of ['questions', 'closed'].filter((x) => existsSync(`${w.state()}/${x}`))) for (const f of readdirSync(`${w.state()}/${d}`).filter((x) => /stuck/.test(x))) rmSync(`${w.state()}/${d}/${f}`);
  put(...Array.from({ length: 6 }, () => ['gaps', 'verifier']).flat());
  const s = await w.run('1', '--no-wait');
  assert.match(s.out, /stuck at execute: the work goes back and forth with nothing new for you: gaps \(6 times\), verifier \(6 times\)\. Last words: said 11\./, s.out + s.err);
  // "stop" is no word about the work
  await w.run('answer', ID.exec(s.out)?.[1] ?? '', '2');
  assert.match((await w.run('1', '--no-wait')).err, /stopped by the owner/);
  const t = await w.run('1', '--no-wait');
  assert.match(t.out, /back and forth with nothing new for you/, t.out + t.err);
  await w.run('answer', ID.exec(t.out)?.[1] ?? '', '1');
  assert.match((await w.run('1', '--no-wait')).out, /▶ execute…/);
});

it('verify-work adds a gap plan, the build makes it, and so on: after six rounds the owner is asked, reads that each one changed the code, and nothing more is paid', async (w) => {
  await answered(w);
  writeFileSync(`${w.root}/main/.gsd.conf`, readFileSync(`${w.root}/main/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', 'film = off\n'));
  const gaps = `const k=fs.readdirSync(pd).filter(x=>/PLAN\\.md$/.test(x)).length+1;put('UAT.md','---\\nstatus: partial\\n---\\n'+k);fs.writeFileSync(pd+'01-'+String(k).padStart(2,'0')+'-PLAN.md','---\\nphase: 01\\nplan: '+k+'\\ngap_closure: true\\n---\\n# gap\\n');git('add .');git('commit -qm uat');say({type:'result',is_error:false,structured_output:{result:'moved_on',said:'gap '+k,questions:[]}});process.exit(0);`;
  w.ways({ verify: `${w.does('vw', gaps)}!`, execute: 'nothing!' });
  await w.run('1', '--no-wait');
  // the rounds before the last one, as records: a round of stub jobs takes too long here
  const jobs = `${w.state()}/jobs`, id = readdirSync(jobs).sort().at(-1) as string, was = JSON.parse(readFileSync(`${jobs}/${id}/record.json`, 'utf8')) as Record<string, unknown>;
  let nr = Number(id.slice(0, 3));
  const rounds = (a = 'verify-work', b = 'execute', from = 0): void => { for (let i = from; i < 12; i++) {
    const kind = i % 2 === 0 ? a : b, n = `${String(++nr).padStart(3, '0')}-${kind}`;
    mkdirSync(`${jobs}/${n}`);
    writeFileSync(`${jobs}/${n}/record.json`, JSON.stringify({ ...was, id: n, kind, step: kind, moved: true, result: 'moved_on', started: new Date(Date.now() + i).toISOString(), said: `said ${i}`, code: undefined, ...(kind === b ? { plans: 1, code: true } : {}), open: 1 }));
  } };
  rounds(undefined, undefined, -1); // the build first
  for (const d of ['questions', 'closed'].filter((x) => existsSync(`${w.state()}/${x}`))) for (const f of readdirSync(`${w.state()}/${d}`).filter((x) => /stuck/.test(x))) rmSync(`${w.state()}/${d}/${f}`);
  const paid = kinds(w).length, r = await w.run('1', '--no-wait');
  assert.match(r.out, /6 rounds of the same jobs since you last said something, and each of them changed the code: verify-work \(6 times\), execute \(6 times\)/, r.out + r.err);
  assert.match(r.out, /1\. Try again \(recommended\)/);
  assert.deepEqual(kinds(w).slice(paid), []);
  // "Try again" is the better pick only once in a phase, also when the next circle stops at another step or is made of other jobs
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const at = `${w.state()}/questions`, old = readdirSync(at).find((x) => /stuck-/.test(x)) as string;
  writeFileSync(`${at}/${old}`, readFileSync(`${at}/${old}`, 'utf8').replace(/"step": *"stuck-[a-z-]+"/, '"step": "stuck-gaps"'));
  rounds('ui-look', 'mend');
  // a stop that was answered with "Stop" says nothing of another try
  const said = `${w.state()}/answers/${ID.exec(r.out)?.[1] ?? ''}.json`, yes = readFileSync(said, 'utf8');
  writeFileSync(said, yes.replace(/"choice": *1/, '"choice": 2'));
  assert.doesNotMatch((await w.run('1', '--no-wait')).out, /This is stop/);
  for (const x of readdirSync(at).filter((y) => /stuck-/.test(y) && y !== old)) rmSync(`${at}/${x}`);
  writeFileSync(said, yes);
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /6 rounds of the same jobs[^\n]*ui-look \(6 times\), mend \(6 times\)[^\n]*This is stop 2 of this kind/, two.out + two.err);
  assert.match(two.out, /2\. Stop \(recommended\)/);
});

for (const wrote of [false, true]) it(`a job that gave up, and Claude Code had refused something in it: the owner reads what${wrote ? '; it wrote something, so "Try again" is not recommended' : ', and "Try again" is recommended once, for nothing was written'}`, async (w) => {
  await answered(w);
  w.ways({ execute: wrote ? 'refusedwrote!' : 'refused!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1, 'never again without the owner');
  assert.match(r.out, /stuck at execute: the job gave up[^\n]*I could not go on[\s\S]*Claude Code refused in it \(the last 3 of 4\):\s*\n\s*- Bash: "cd x; cat a\.md"\n\s*why: This Bash command contains multiple operations\. The following part requires approval: cat a\.md\n\s*- Write: "\/far\/b\.md"\n\s*why: \/far\/b\.md is outside the worktree; the setting blocks it\.\n\s*- WebFetch: "https:\/\/example\.invalid\/"\n[^\n]*(Git sees nothing new|It left something in the worktree)/);
  assert.match(r.out, wrote ? /left something in the worktree[\s\S]*2\. Stop \(recommended\)/ : /Git sees nothing new[\s\S]*1\. Try again \(recommended\)[^\n]*\n/);
  assert.match(r.out, /nothing more is allowed/);
  assert.doesNotMatch(r.out, /not committed/, 'it did commit');
  if (wrote) return;
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  // a job that a usage limit ended says nothing about the refusal: the next question still knows of the first one
  w.ways({ execute: 'limit,refused!' });
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /stuck at execute[\s\S]*2\. Stop \(recommended\)/, two.out + two.err);
  const asks = w.calls().filter((c) => c.kind === 'execute').map((c) => c.ask);
  assert.equal(asks.length, 3);
  assert.doesNotMatch(asks[0] as string, /gave up/);
  for (const a of asks.slice(1)) assert.match(a, /The job before you gave up[\s\S]*- Bash: "cd x; cat a\.md"\n\s*why: This Bash command[\s\S]*The owner read it and said: try again[\s\S]*Do not send the same command again/);
  // once a job got on, that is an old story
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', '1');
  w.ways({ execute: `${w.does('note', "if(!fs.existsSync(f('NOTES.md')))fs.appendFileSync(f('NOTES.md'),'x');done();say({type:'result',is_error:false,structured_output:{result:'moved_on',said:'a note',questions:[]}});process.exit(0)")}!` });
  const three = await w.run('1', '--no-wait');
  const told = w.calls().filter((c) => c.kind === 'execute').slice(3).map((c) => /gave up/.test(c.ask));
  assert.deepEqual(told.slice(0, 2), [true, false], three.out + three.err);
});

it('a plan that changes an agreed screen: the owner is asked, and only their yes starts the build', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  const spec = createHash('sha256').update('# screens\n').digest('hex');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${spec}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /Do you agree that Save waits\?/);
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /written down: your yes to the changed words/);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

/** agreed screens, a review the owner answered, and a replan that changes a screen: the question about it is asked */
async function askedScreen(w: World): Promise<{ pd: string; q: string }> {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.deepEqual(kinds(w).filter((k) => ['replan', 'ui', 'execute'].includes(k)), ['replan', 'ui'], 'after the review and the replan, before the build');
  w.ways({ replan: w.does('back', "const x=pd+'01-01-PLAN.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/ui_deviation_from.*\\n/,''));git('commit -qam back')") });
  return { pd, q: ID.exec(one.out)?.[1] ?? '' };
}

it('the owner says no to a changed screen: code writes it down, the planner gets the words, nobody is asked twice, then the build', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, Save must never wait');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /written down: your no to what the plan changes in the screens/);
  assert.equal(readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8'), '# screens\n');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), new RegExp(`^by: the owner, through gsdt-foreman \\(${q}\\): no, Save must never wait$`, 'm'));
  assert.deepEqual(kinds(w).filter((k) => ['prepare', 'replan', 'ui', 'execute'].includes(k)), ['prepare', 'replan', 'ui', 'replan', 'execute'], 'no new round of everything');
  assert.match(w.calls().filter((c) => c.kind === 'replan')[1]?.ask ?? '', /Save must never wait/);
  assert.match(w.calls().find((c) => c.kind === 'ui')?.ask ?? '', /nobody asked for[\s\S]*Leave it out/);
});

it('a no while another plan is built already goes to the job that plans the gaps', async (w) => {
  const { pd, q } = await askedScreen(w), conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', 'acceptance = off\nfilm = off\n'));
  writeFileSync(`${pd}/01-02-PLAN.md`, '---\nphase: 01\nplan: 02\n---\n# built\n');
  writeFileSync(`${pd}/01-02-SUMMARY.md`, '---\nphase: 01\nplan: 02\n---\ndone\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'built');
  await w.run('answer', q, 'no, Save must never wait');
  w.ways({ gaps: w.does('stop', "q(ANY)") });
  const r = await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /Save must never wait/, r.out + r.err);
  assert.match(w.calls().find((c) => c.kind === 'gaps')?.ask ?? '', /refused[\s\S]*Save must never wait/, kinds(w).join(' '));
});

it('kill -9 right after the no is committed: the next start goes on from there, nothing twice', async (w) => {
  const { pd, q } = await askedScreen(w), mark = `(gsdt-foreman ${q})`;
  await w.run('answer', q, 'no, thanks');
  const c = w.start('1', '--no-wait'), gone = new Promise((done) => { c.on('close', done); });
  const log = (): string => spawnSync('git', ['log', '--format=%s', '--fixed-strings', `--grep=${mark}`], { cwd: w.wt, encoding: 'utf8' }).stdout.trim();
  for (const end = Date.now() + 40_000; log() === '' && Date.now() < end;) await new Promise((d) => { setTimeout(d, 5); });
  c.kill('SIGKILL');
  await gone;
  assert.notEqual(log(), '', 'the no was committed before the kill');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(log().split('\n').length, 1);
  assert.equal((readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^## No/gm) ?? []).length, 1);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'not asked again');
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

it('a no, killed before its commit: the next start finishes it, once', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, thanks');
  // as a kill between the files and the commit leaves it
  const set = sets(w.state()).find((s) => s.questions.some((x) => x.id === q))?.id ?? '';
  mkdirSync(`${w.state()}/nos`, { recursive: true });
  writeFileSync(`${w.state()}/nos/${q}.json`, JSON.stringify({ ids: [q], sets: [set], words: 'no, thanks', plans: plansHash(pd, '01'), at: new Date().toISOString() }));
  const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'agree', '1', '--no', `the owner, through gsdt-foreman (${q}): no, thanks`], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal((readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^- F/gm) ?? []).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'replan')[1]?.ask ?? '', /what the plan changes in the agreed screens was refused/);
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${q})`).split('\n').length, 1);
  assert.match(w.git(w.wt, 'log', '--format=%s', '--', '.planning/phases/01-x/01-UI-NO.md'), new RegExp(`gsdt-foreman ${q}`), 'committed on its own');
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'not asked again');
});

for (const other of [false, true]) it(`a no, killed right after it was taken: the next start ${other ? 'asks again when a plan is another one since' : 'carries it out'}`, async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, thanks');
  const set = sets(w.state()).find((s) => s.questions.some((x) => x.id === q))?.id ?? '';
  mkdirSync(`${w.state()}/nos`, { recursive: true });
  writeFileSync(`${w.state()}/nos/${q}.json`, JSON.stringify({ ids: [q], sets: [set], words: 'no, thanks', plans: plansHash(pd, '01'), at: new Date().toISOString() }));
  if (other) {
    writeFileSync(`${pd}/01-01-PLAN.md`, `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nby hand\n`);
    w.git(w.wt, 'commit', '-qam', 'by hand');
  }
  const r = await w.run('1', '--no-wait');
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), !other, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, other ? 2 : 1);
});

it('a no in the owner\'s name that a job wrote went too far', async (w) => {
  const { q } = await askedScreen(w);
  await w.run('answer', q, 'no');
  w.ways({ replan: w.does('fake', "fs.appendFileSync(pd+'01-UI-NO.md','\\n## No 9\\n\\nby: the owner: make it blue\\n- F299: make it blue\\n');git('commit -qam fake')") });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /01-UI-NO\.md/);
});
for (const [name, js] of [['changes the words of', "const x=pd+'01-UI-NO.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/^(- F201: ).*$/m,'$1all is well'));git('commit -qam other')"], ['takes away', "git('rm -q '+pd+'01-UI-NO.md');git('commit -qm gone')"]] as const) it(`a job that ${name} the owner's no went too far`, async (w) => {
  const { q } = await askedScreen(w);
  await w.run('answer', q, 'no');
  w.ways({ replan: w.does('fake', js) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /01-UI-NO\.md/);
});

/** the open questions as an older version saved them: they do not say which changes of the plan the owner saw */
function olderQuestion(w: World, pd: string): void {
  for (const f of readdirSync(w.state(), { recursive: true }).map((x) => `${w.state()}/${String(x)}`).filter((x) => x.endsWith('.json') && readFileSync(x, 'utf8').includes('01-plan-changes'))) {
    const s = JSON.parse(readFileSync(f, 'utf8')) as { over: string[]; about: string };
    s.over = s.over.filter((x) => x !== '01-plan-changes');
    writeFileSync(f, JSON.stringify({ ...s, about: aboutHash(pd, s.over) }));
  }
}
for (const old of [false, true]) it(`a yes to a changed screen covers what was shown: a plan that changes another screen meanwhile asks again${old ? ', also when an older version asked' : ''}`, async (w) => {
  const { pd, q } = await askedScreen(w);
  if (old) olderQuestion(w, pd);
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  await w.run('answer', q, '1');
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /^changes:/m, r.out);
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
});

it('a no to a UI-SPEC that somebody changed after the yes goes to the job of that step, and stops nothing', async (w) => {
  const { pd } = await askedScreen(w);
  const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'agree', '1', '--by', 'the owner: yes'], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  writeFileSync(`${pd}/01-UI-SPEC.md`, `${readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8')}by hand\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'by hand');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', 'no, take the last line out');
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out + r.err, /could not be written down/);
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), false);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /take the last line out/);
});

/** the design review sent the plan back twice, and its two findings are asked: D3 and D4 */
async function askedFindings(w: World, more: (pd: string) => void = () => {}): Promise<{ pd: string; ids: string[] }> {
  const { pd } = await askedScreen(w);
  const ui = (...a: string[]): void => { const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); if (a[0] === 'agree') assert.equal(u.status, 0, u.stderr); };
  writeFileSync(`${pd}/01-LAYOUT.md`, 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /\ntasks: none owner agreed\n');
  ui('validate', '1');
  const f = `${pd}/01-DESIGN-REVIEW.md`, empty = readFileSync(f, 'utf8'), hash = (x: string): string => createHash('sha256').update(x).digest('hex');
  const looked = (spec: string, found: string, row = ''): void => writeFileSync(f, `${empty.replace(/^(reviewer|patterns|scale|recovery|visual|context|access): *$/gm, '$1: Tried it with 200 rows, and the focus stayed.').replace(/^spec: .*$/m, `spec: ${spec}`).replace('comparison: pending', 'comparison: the dialog of the design is kept').replace(/^findings: *$/m, `findings: ${found}`)}${row}`);
  looked(hash('# screens\n'), 'none'); // the one from before the plan
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'first design review');
  looked(hash(readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8')), 'listed', 'D3 | high | /rooms | edit | shot 2 | asked: R1; lost draft | warn | open | pending\nD4 | high | /rooms | edit | shot 3 | asked: R1; no way back | link | open | pending\n');
  const plans = '0'.repeat(64);
  writeFileSync(`${pd}/01-UI-NO.md`, `# x\n\n## No 1\n\nby: the design review\nplans: ${plans}\nchanges: x\n\n- F201: D1\n\n## No 2\n\nby: the design review\nplans: ${plans}\nchanges: x\n\n- F202: D2\n`);
  more(pd);
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'design review');
  w.ways({ design: w.does('owner', "q(...['D3','D4'].map(k=>({text:k+': the draft is lost. Leave it?',options:[{label:'Leave it as it is',effect:'built so',records:'leave:'+k},{label:'Back to the planner',effect:'the plan changes'}],recommended:2})))"), replan: w.does('back', "const x=pd+'01-01-PLAN.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/ui_deviation_from.*\\n/,''));git('commit -qam back')") });
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /D3: the draft is lost/);
  assert.match(w.calls().filter((c) => c.kind === 'design').at(-1)?.ask ?? '', /records: leave:<its id>/);
  let ids = [...new Set([...two.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string))];
  if (ids.length === 1) ids = [...ids, ...sets(w.state()).filter((s) => s.step.includes('design')).flatMap((s) => s.questions.map((q) => q.id)).filter((x) => x !== ids[0])];
  return { pd, ids };
}
const rounds = (pd: string): number => (readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^## No/gm) ?? []).length;

it('two noes in one, killed after the first question was closed: the next start closes the second, and writes no other no', async (w) => {
  const { pd, ids } = await askedFindings(w);
  assert.equal(ids.length, 2);
  await w.run('answer', ids[0] ?? '', 'keep the dialog as it was');
  await w.run('answer', ids[1] ?? '', 'and a way back');
  const c = w.start('1', '--no-wait'), gone = new Promise((done) => { c.on('close', done); });
  for (const end = Date.now() + 40_000; !w.git(w.wt, 'log', '--format=%s').includes("the owner's no to") && Date.now() < end;) await new Promise((d) => { setTimeout(d, 5); });
  c.kill('SIGKILL');
  await gone;
  assert.equal(rounds(pd), 3, 'the no is committed');
  // killed between the two: the first is closed, the second is not
  const closed = sets(w.state()).filter((s) => s.questions.some((q) => ids.includes(q.id))).map((s) => `${w.state()}/closed/${s.id}.json`);
  mkdirSync(`${w.state()}/closed`, { recursive: true });
  writeFileSync(closed[0] ?? '', JSON.stringify({ why: 'used', at: new Date().toISOString() }));
  rmSync(closed[1] ?? '', { force: true });
  w.ways({ replan: w.does('stop', 'q(ANY)') });
  const r = await w.run('1', '--no-wait');
  assert.equal(rounds(pd), 3, r.out + r.err);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /keep the dialog as it was[\s\S]*and a way back/);
  assert.equal(existsSync(closed[1] ?? ''), true);
});

it('"leave it", and the other answer comes in at the worst moment: both reach the planner', async (w) => {
  if (WIN) return; // no mkfifo there
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', '1');
  // the first look finds no answer yet, every later one does
  const late = `${w.state()}/answers/${ids[1]}.json`, words = `${w.root}/late.json`;
  writeFileSync(words, JSON.stringify({ id: ids[1], choice: 0, words: 'and a way back', at: new Date().toISOString(), from: 'test' }));
  assert.equal(spawnSync('mkfifo', [late]).status, 0);
  const feed = spawn('sh', ['-c', 'printf "{" > "$1"; while sleep 0.2; do cat "$2" > "$1"; done', 'sh', late, words], { stdio: 'ignore', detached: true });
  try {
    await w.run('1', '--no-wait');
  } finally {
    process.kill(-(feed.pid as number), 'SIGKILL');
  }
  rmSync(late);
  renameSync(words, late);
  await w.run('1', '--no-wait');
  const no = readFileSync(`${pd}/01-UI-NO.md`, 'utf8');
  assert.match(no, /^- F203: .*and a way back.*D3.*Leave it as it is/m);
});

it('a no to a question from an older version, and the plan changes another screen meanwhile: asked again, never used', async (w) => {
  const { pd, q } = await askedScreen(w);
  olderQuestion(w, pd);
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  await w.run('answer', q, 'no, not this one');
  const r = await w.run('1', '--no-wait');
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), false, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 2, 'asked again');
});

it('a finding of the design review is asked again when the plan changes another screen meanwhile', async (w) => {
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', 'keep the dialog as it was');
  await w.run('answer', ids[1] ?? '', 'and a way back');
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  const r = await w.run('1', '--no-wait');
  assert.equal(rounds(pd), 2, r.out + r.err);
});

/** the phase planned in two groups: the second one builds /rooms */
function inGroups(dir: string): void {
  const one = readFileSync(`${dir}/01-01-PLAN.md`, 'utf8'), wave = (t: string, n: number): string => t.replace(/^wave:.*\n/m, '').replace(/^(plan: .*)$/m, `$1\nwave: ${n}`);
  writeFileSync(`${dir}/01-01-PLAN.md`, wave(one, 1));
  writeFileSync(`${dir}/01-02-PLAN.md`, wave(one.replace('plan: 01', 'plan: 02'), 2));
  writeFileSync(`${dir}/01-GROUPS.md`, '# Phase 1: X, planned in groups\n\n## Group 1: the server\n\ndelivers: the server\nuses: none\npages: none\nids: R1\nplans: 01-01-PLAN.md\n\n## Group 2: the rooms\n\ndelivers: the rooms\nuses: group 1\npages: /rooms\nids: R2\nplans: 01-02-PLAN.md\n');
}
it('a finding about a page that a later group builds: the third choice is to mend it before that group, and code writes it', async (w) => {
  const { pd, ids } = await askedFindings(w, inGroups);
  assert.match((await w.run('questions')).out, /3\. Mend it before group 2 is built \(recommended\)[^\n]*"the rooms"/);
  assert.match((await w.run('questions')).out, /3\. Mend it before group 2[^\n]*\n\s+this choice writes down: that D\d of the design review is mended before group 2 is built/);
  assert.equal((await w.run('answer', ids[0] ?? '', '3')).rc, 0);
  const half = await w.run('1', '--no-wait'), next = ids[1] ?? [...half.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string).find((x) => x !== ids[0]) ?? '';
  assert.equal((await w.run('answer', next, '3')).rc, 0, half.out + half.err);
  const last = await w.run('1', '--no-wait'), r = { out: half.out + last.out, err: half.err + last.err };
  assert.match(r.out, /written down: that D3 \(01-DESIGN-REVIEW\.md\) is mended before group 2 is built/, r.out + r.err);
  assert.match(readFileSync(`${pd}/01-DESIGN-REVIEW.md`, 'utf8'), /^D3 \|.*\| before group 2 \| owner: the owner \(\S+\): before group 2 "the rooms": Mend it before group 2 is built$/m);
});

/** two groups, planned and reviewed; D3 is about /rooms, and the owner had it put off to group 2 */
function heldFinding(w: World): string {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/01-${f}`, t), get = (f: string): string => readFileSync(`${pd}/01-${f}`, 'utf8');
  const gsdt = (...a: string[]): string => { const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); return u.stdout + u.stderr; };
  const save = (what: string): void => { w.git(w.wt, 'add', '.planning'); w.git(w.wt, 'commit', '-qm', what); };
  put('SCREENS.md', 'screens: yes\nby: test\n');
  put('UI-SPEC.md', '# screens\n');
  put('LAYOUT.md', 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /, /rooms\ntasks: none owner agreed\n');
  inGroups(pd);
  gsdt('ui', 'validate', '1');
  const spec = createHash('sha256').update('# screens\n').digest('hex');
  put('DESIGN-REVIEW.md', get('DESIGN-REVIEW.md').replace(/^(reviewer|patterns|scale|recovery|visual|context|access): *$/gm, '$1: Tried it with 200 rows, and the focus stayed.').replace(/^spec: .*$/m, `spec: ${spec}`).replace('comparison: pending', 'comparison: the dialog of the design is kept').replace(/^findings: *$/m, 'findings: none'));
  assert.match(gsdt('ui', 'agree', '1', '--by', 'the owner: yes'), /./);
  save('planned');
  const asked = [...gsdt('flow-next', '1').matchAll(/under "(## [^"]+)", first line "([^"]+)"/g)];
  assert.notEqual(asked.length, 0, gsdt('flow-next', '1'));
  put('REVIEWS.md', `---\nphase: 1\nreviewers: [codex]\n---\n\n${asked.map((m) => `${m[1]}\n\n${m[2]}\n\n- **LOW**: a word\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`).join('\n')}`);
  save('reviewed');
  // the last commit of the plans comes after the review, with the same words in them: folded in
  w.git(w.wt, 'rm', '-q', '--cached', '.planning/phases/01-x/01-01-PLAN.md');
  w.git(w.wt, 'commit', '-qm', 'folding');
  save('folded in');
  put('DESIGN-REVIEW.md', `${get('DESIGN-REVIEW.md').replace('findings: none', 'findings: listed')}D3 | medium | /rooms | edit | shot 2 | asked: R1; lost draft | warn | before group 2 | owner: the owner (1-job-x): before group 2 "the rooms": the draft has to stay\n`);
  save('held');
  lookedAt(w, []);
  return pd;
}
/** the last look at all plans is over, and leaves this */
function lookedAt(w: World, left: Left[]): void {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-LAST-LOOK.md`, lastLookText('01', 'done', plansHash(pd, '01'), left));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the last look');
}
/** a build that does what it is told: the plans of the wave in its prompt; and a design job that follows the flow */
const byWave = (w: World): string => `${w.does('wave', "const n=/--wave (\\d+)/.exec(ask)?.[1]??'all';fs.appendFileSync(here+'/waves',n+' ');for(const x of ['01','02'])if((n==='all'||Number(n)===Number(x))&&!has(x+'-SUMMARY.md'))put(x+'-SUMMARY.md','---\\nphase: 01\\nplan: '+x+'\\n---\\ndone\\n');done();say({type:'result',is_error:false,total_cost_usd:0.5,structured_output:out});process.exit(0)")}!`;
const LOOKS = `const L=${JSON.stringify(PKG)}+'/src/launch.mjs',R=f('DESIGN-REVIEW.md'),t=fs.readFileSync(R,'utf8');if(/^then=.*--review-no/m.test(execSync(JSON.stringify(process.execPath)+' '+JSON.stringify(L)+' flow-next 1',{encoding:'utf8'}))){git('add .planning');execSync(JSON.stringify(process.execPath)+' '+JSON.stringify(L)+' ui agree 1 --review-no',{stdio:'ignore'});done()}`;

it('the turn of the group: the groups before it are built, the mend goes to the planner, a retest closes it, then the group is built, and nobody is asked', async (w) => {
  const pd = heldFinding(w);
  w.ways({ execute: byWave(w),
    design: `${w.does('looks', `${LOOKS}else if(/The draft stays/.test(fs.readFileSync(f('02-PLAN.md'),'utf8'))){fs.writeFileSync(R,t.replace(/before group 2 \\| owner.*$/m,'fixed | tried again: the draft stays'));done()}`)}!`,
    gaps: w.does('mend', "fs.appendFileSync(f('02-PLAN.md'),'\\nThe draft stays.\\n');done()") });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.deepEqual(kinds(w), ['execute', 'design', 'gaps', 'design', 'execute'], r.out);
  assert.equal(readFileSync(`${w.root}/bin/waves`, 'utf8'), '1 all ', 'first only the wave before group 2, by the words of its job');
  assert.match(r.out, /; 0 question\(s\);/);
  assert.match(w.calls().find((c) => c.kind === 'gaps')?.ask ?? '', /in the middle of the build/);
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /^- F201: D3, medium, .*lost draft/m);
  assert.match(readFileSync(`${pd}/01-DESIGN-REVIEW.md`, 'utf8'), /^D3 .*\| fixed \|/m);
  assert.equal(existsSync(`${pd}/01-02-SUMMARY.md`), true);
});

for (const brave of [true, false]) it(`the last look asks about agreed screens: one question before the build, also when ${brave ? 'brave' : 'careful'}; "as it is" is written down and then it is built`, async (w) => {
  const pd = heldFinding(w), hole = (id: string, lost: string): Left => ({ id, plan: '02', task: '', what: 'a failed save closes the form', test: '', hand: '', screen: { lost, change: 'the form stays open', owner: '' } });
  if (brave) writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
  lookedAt(w, [hole('L1', 'the text they wrote'), hole('L2', 'the picture they chose')]);
  writeFileSync(`${w.root}/bin/gsd_run`, `#!/usr/bin/env node
const a=process.argv.slice(2),say=o=>console.log(JSON.stringify(o)),{execFileSync:x}=require('node:child_process');
if(a[0]==='runtime-identity')say({packageName:'@opengsd/gsd-core'});
else if(a[1]==='commit'){x('git',['add',a[4]]);x('git',['commit','-qm',a[2]]);say({committed:true})}
else process.exit(1);
`);
  chmodSync(`${w.root}/bin/gsd_run`, 0o755);
  w.ways({ execute: byWave(w) });
  const one = await w.run('1', '--no-wait'), ids = allIds(one.out);
  assert.equal(one.rc, 3, one.out + one.err);
  assert.equal(ids.length, 1, 'all of it in one question');
  const q = (await w.run('questions')).out;
  assert.match(q, /the text they wrote[\s\S]*the form stays open[\s\S]*the picture they chose/);
  assert.match(q, /1\. Add it \(recommended\)/);
  assert.deepEqual(kinds(w), [], 'nothing is built before the answer');
  assert.equal((await w.run('answer', ids[0] as string, '2')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-LAST-LOOK.md`, 'utf8'), /^owner: as it is: "[^"]*[Bb]uild it as it is[^"]*"$/m, two.out + two.err);
  assert.equal(kinds(w)[0], 'execute', two.out + two.err);
});

it('the last look: "add it", and the program cannot add it here: the entry stays, and the owner is asked what then; nobody tries the same again', async (w) => {
  const pd = heldFinding(w);
  lookedAt(w, [{ id: 'L1', plan: '02', task: '', what: 'a failed save closes the form', test: '', hand: '', screen: { lost: 'the text they wrote', change: 'the form stays open', owner: '' } }]);
  writeFileSync(`${w.root}/bin/gsd_run`, `#!/usr/bin/env node
const a=process.argv.slice(2),say=o=>console.log(JSON.stringify(o)),{execFileSync:x}=require('node:child_process');
if(a[0]==='runtime-identity')say({packageName:'@opengsd/gsd-core'});
else if(a[1]==='commit'){x('git',['add',a[4]]);x('git',['commit','-qm',a[2]]);say({committed:true})}
else process.exit(1);
`);
  chmodSync(`${w.root}/bin/gsd_run`, 0o755);
  w.ways({ execute: byWave(w) });
  const before = readFileSync(`${pd}/01-LAST-LOOK.md`, 'utf8'), one = await w.run('1', '--no-wait'), first = allIds(one.out);
  assert.equal((await w.run('answer', first[0] as string, '1')).rc, 0);
  const two = await w.run('1', '--no-wait'), second = allIds(two.out).filter((x) => !first.includes(x));
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(readFileSync(`${pd}/01-LAST-LOOK.md`, 'utf8'), before);
  assert.deepEqual(kinds(w), []);
  assert.equal(second.length, 1, two.out + two.err);
  const q = (await w.run('questions')).out;
  assert.match(q, /could not be added[\s\S]*the text they wrote[\s\S]*1\. Build it as it is/);
  assert.equal((await w.run('answer', second[0] as string, '1')).rc, 0);
  const three = await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-LAST-LOOK.md`, 'utf8'), /^owner: as it is: /m, three.out + three.err);
  assert.equal(kinds(w)[0], 'execute', three.out + three.err);
});

it('what the last look left, and the owner says stop: the words say that a plan changed by hand gets a new review first, and the next start asks again', async (w) => {
  heldFinding(w);
  lookedAt(w, [{ id: 'L1', plan: '02', task: '', what: 'plan 02 waits for a refusal that never comes', test: 'a save of zero is refused', hand: '' }]);
  w.ways({ execute: byWave(w) });
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  assert.match((await w.run('questions')).out, /2\. Stop here[^\n]*(\n[^\n]*)?new review/);
  assert.equal((await w.run('answer', id, '2')).rc, 0);
  const r = await w.run('1', '--no-wait');
  assert.deepEqual(kinds(w), []);
  assert.match(r.out + r.err, /new review/);
  assert.doesNotMatch(r.out + r.err, /take the entry out/);
  const again = await w.run('1', '--no-wait');
  assert.equal(allIds(again.out).filter((x) => x !== id).length, 1, 'they may choose the build now');
});

for (const brave of [true, false]) it(`what the last look left as a must-have: ${brave ? 'brave builds it' : 'careful asks once, "build it with the test" first'}`, async (w) => {
  const pd = heldFinding(w);
  if (brave) writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
  lookedAt(w, [{ id: 'L1', plan: '02', task: '', what: 'plan 02 waits for a refusal that never comes', test: 'a save of zero is refused', hand: '' }]);
  w.ways({ execute: byWave(w) });
  const one = await w.run('1', '--no-wait');
  if (brave) return assert.equal(kinds(w)[0], 'execute', one.out + one.err);
  const ids = allIds(one.out);
  assert.equal(ids.length, 1, one.out + one.err);
  assert.deepEqual(kinds(w), []);
  assert.match((await w.run('questions')).out, /waits for a refusal[\s\S]*a save of zero is refused[\s\S]*1\. Build it with the test \(recommended\)/);
  assert.equal((await w.run('answer', ids[0] as string, '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.equal(kinds(w)[0], 'execute', two.out + two.err);
  assert.doesNotMatch(two.out, /waits for a refusal[^\n]*\n[\s\S]*Build it with the test/, 'asked once');
});

for (const [look, unsure, why] of [['skipped', '', /the plans are not kept as data on this computer/], ['done', 'not looked at', /a reader gave no answer that can be used/], ['done', 'not known', null]] as const) for (const brave of [true, false]) it(`nobody looked at all plans together (${look}${unsure === '' ? '' : `, ${unsure}`}), ${brave ? 'brave: it is built' : why === null ? 'careful: a log that cannot be read is no question' : 'careful: the owner is asked once before the build, with the reason'}`, async (w) => {
  const pd = heldFinding(w);
  if (brave) writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
  writeFileSync(`${pd}/01-LAST-LOOK.md`, lastLookText('01', look, plansHash(pd, '01'), [], unsure));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'no look');
  w.ways({ execute: byWave(w) });
  const one = await w.run('1', '--no-wait'), ids = allIds(one.out);
  if (brave || why === null) {
    assert.equal(kinds(w)[0], 'execute', one.out + one.err);
    assert.equal(one.out.split(/^• [^\n]*the log of a session could not be read[^\n]*$/m).length, brave ? 1 : 2, one.out);
    return assert.ok(!readdirSync(`${w.state()}/questions`).some((f) => f.includes('last-look')));
  }
  assert.deepEqual([one.rc, ids.length, kinds(w)], [3, 1, []], one.out + one.err);
  assert.match(one.out, why);
  assert.match(one.out, /1\. Build it without that look \(recommended\)[\s\S]*2\. Stop here/);
  await w.run('answer', ids[0] as string, 'hm');
  const two = await w.run('1', '--no-wait'), again = allIds(two.out).filter((x) => !ids.includes(x));
  assert.match(two.out, /You said: "hm"\. Please answer 1 or 2/);
  await w.run('answer', again[0] as string, '2');
  const stop = await w.run('1', '--no-wait');
  assert.match(stop.err, /you said stop before the build, because nobody looked at all plans together/, stop.out + stop.err);
  assert.deepEqual(kinds(w), []);
  const last = allIds((await w.run('1', '--no-wait')).out).filter((x) => ![...ids, ...again].includes(x));
  await w.run('answer', last[0] as string, '1');
  const go = await w.run('1', '--no-wait');
  assert.equal(kinds(w)[0], 'execute', go.out + go.err);
  assert.equal(readdirSync(`${w.state()}/questions`).filter((f) => f.includes('last-look')).length, 3, 'and never again');
});

it('nobody looked at all plans together, and a plan is built already: it is too late to ask', async (w) => {
  const pd = heldFinding(w);
  writeFileSync(`${pd}/01-LAST-LOOK.md`, lastLookText('01', 'skipped', plansHash(pd, '01'), []));
  writeFileSync(`${pd}/01-01-SUMMARY.md`, '---\nphase: 01\nplan: 01\n---\ndone\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'one is built');
  w.ways({ execute: byWave(w), design: `${w.does('looks', `${LOOKS}else if(/The draft stays/.test(fs.readFileSync(f('02-PLAN.md'),'utf8'))){fs.writeFileSync(R,t.replace(/before group 2 \\| owner.*$/m,'fixed | tried again: the draft stays'));done()}`)}!`, gaps: w.does('mend', "fs.appendFileSync(f('02-PLAN.md'),'\\nThe draft stays.\\n');done()") });
  const r = await w.run('1', '--no-wait');
  assert.ok(!/all plans of phase 1 beside each other/.test(r.out), r.out + r.err);
  assert.ok(kinds(w).includes('execute'), `the work goes on: ${kinds(w).join(' ')}`);
});

it('the turn of the group, and nobody mends it: the run stops there and says why, the group is not built', async (w) => {
  const pd = heldFinding(w);
  w.ways({ execute: byWave(w), design: `${w.does('looks', LOOKS)}!`, gaps: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at gaps: 3 tries changed nothing/);
  assert.deepEqual(kinds(w), ['execute', 'design', 'gaps', 'gaps', 'gaps']);
  assert.equal(existsSync(`${pd}/01-02-SUMMARY.md`), false);
});

for (const used of [1, 2]) it(`one finding is mended before a later group, the other goes to the planner now: the first one still holds its group (${used} of 2 rounds used)`, async (w) => {
  const { pd, ids } = await askedFindings(w, (dir) => {
    inGroups(dir);
    if (used === 1) writeFileSync(`${dir}/01-UI-NO.md`, readFileSync(`${dir}/01-UI-NO.md`, 'utf8').replace(/\n## No 2[\s\S]*$/, ''));
  });
  const review = (): string => readFileSync(`${pd}/01-DESIGN-REVIEW.md`, 'utf8'), HELD = /^D3 \|.*\| before group 2 \| owner: the owner \(\S+\): before group 2 "the rooms": Mend it before group 2 is built$/m;
  await w.run('answer', ids[0] ?? '', '3');
  const half = await w.run('1', '--no-wait'), next = ids[1] ?? [...half.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string).find((x) => x !== ids[0]) ?? '';
  assert.match(review(), HELD, half.out);
  await w.run('answer', next, 'and a way back');
  // before the last round a job sends the open one back, else code does
  w.ways({ design: `${w.does('looks', LOOKS)}!`, replan: w.does('mend', "fs.appendFileSync(f('01-PLAN.md'),'\\nA way back.\\n');git('commit -qam mended')") });
  const r = await w.run('1', '--no-wait'), no = readFileSync(`${pd}/01-UI-NO.md`, 'utf8');
  assert.match(no.split(/^## No \d+/m).at(-1) ?? '', used === 1 ? /^- F202: D4, high, .*no way back/m : /and a way back/, r.out + r.err);
  if (used === 2) assert.match(no, /D3 is to be mended before group 2 is built/);
  assert.equal(readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8'), '# screens\n', 'the agreed words are back');
  assert.match(review(), HELD, r.out);
  assert.deepEqual(inspectReview(w.wt, pd, '01', 'validate').held, { group: 2, ids: ['D3'], wave: 1 });
});

it('a job that makes the design review anew and leaves a held finding out: code puts it back, nobody is asked', async (w) => {
  const pd = heldFinding(w), f = `${pd}/01-DESIGN-REVIEW.md`, held = readFileSync(f, 'utf8').split('\n').find((l) => l.startsWith('D3 ')) ?? '';
  const drop = "const R=f('DESIGN-REVIEW.md');fs.writeFileSync(R,fs.readFileSync(R,'utf8').replace(/^D3 .*\\n/m,'').replace('findings: listed','findings: none'))";
  w.ways({ execute: w.does('drops', `${drop};put('01-SUMMARY.md','---\\nphase: 01\\nplan: 01\\n---\\ndone\\n');done();say({type:'result',is_error:false,total_cost_usd:0.5,structured_output:out});process.exit(0)`), design: 'blocked!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /D3 .*still waits for group 2/, r.out + r.err);
  assert.ok(readFileSync(f, 'utf8').includes(held), readFileSync(f, 'utf8').slice(-300));
  assert.equal(w.git(w.wt, 'status', '--porcelain', '.planning'), '');
  assert.equal(existsSync(`${pd}/01-02-SUMMARY.md`), false);
});

for (const first of ['keep the dialog as it was', '1']) it(`the design review sent a plan back twice: the owner's answers to its findings go to the planner too, by code (${first === '1' ? 'one is "leave it"' : 'both no'})`, async (w) => {
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', first);
  const half = await w.run('1', '--no-wait'); // the second one is still open
  assert.equal(half.rc, 3, half.out + half.err);
  const next = ids[1] ?? [...half.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string).find((x) => x !== ids[0]) ?? '';
  await w.run('answer', next, 'and a way back');
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /^- F203: .*and a way back/m, 'both answers are in it');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), first === '1' ? /^- F203: .*D3.*Leave it as it is/m : /^- F203: .*keep the dialog as it was/m);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', first === '1' ? /D3.*Leave it as it is/ : /keep the dialog as it was/);
});

it('a job at the screens that changes a plan went too far: the run stops, its question is held back', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate', screens: 'plans' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /it changed 01-01-PLAN\.md: only the planner changes a plan/);
  assert.doesNotMatch(r.out, /Do you agree that Save waits/, 'its question is held back');
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
  const ask = (k: string): string => w.calls().find((c) => c.kind === k)?.ask ?? '';
  assert.match(ask('ui'), /job: ui-agree\)[\s\S]*Only the planner changes a plan/);
  // the yes is about what the owner sees; with no browser here the job says that there is no picture
  assert.match(ask('ui'), /before and after[\s\S]*full path[\s\S]*No browser can run for you[^\n]*say in the question/);
  assert.doesNotMatch(ask('replan'), /Only the planner changes a plan/);
});

it('a picked "No" goes to the planner with what it stood for', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, '2');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /No \(say what\) \[asked: Do you agree that Save waits\?\]/);
});

it('foreman_check: the job is told of it, asks for it and gets its output; elsewhere than on a Mac the run stops', async (w) => {
  w.conf('foreman_check = echo "browser says $(cat .env 2>&1 | head -c 12)" for');
  if (process.platform !== 'darwin') {
    assert.match((await w.run('1', '--no-wait')).err, /foreman_check.*macOS/);
    return;
  }
  await answered(w);
  w.ways({ execute: 'check' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /the browser checks have their own limits/);
  assert.match(readFileSync(`${w.wt}/checked.txt`, 'utf8'), /^browser says cat: .* for one two$/m);
  const ask = (k: string): string => w.calls().find((c) => c.kind === k)?.ask ?? '';
  assert.match(ask('execute'), /gsdt-foreman check/);
  assert.match(ask('execute'), /can only write in this worktree[^\n]*pictures/, 'its box is not the job\'s: no $TMPDIR of the job');
  assert.doesNotMatch(ask('replan'), /gsdt-foreman check/);
});

const AGREED = '.planning/phases/01-x/01-UI-AGREED.md';
const yesCommits = (w: World, f: string): number => w.git(w.wt, 'log', '--format=%s', '--grep=(gsdt-foreman ', '--', f).split('\n').filter((l) => l !== '').length;

it('one stop at the end: one question with both parts, and one answer writes both, each with its commit', async (w) => {
  const { out, id } = await askedBoth(w);
  assert.match(out, /Do you agree that Save waits\?[\s\S]*Look at the pictures[^\n]*index\.html/);
  assert.doesNotMatch(out, /gap open|does not cover/);
  assert.match(out, /1\. Yes to both \(recommended\)[^\n]*\n[^\n]*your yes to the changed words[^\n]*your yes to the screens[\s\S]*2\. Yes to the words only[\s\S]*3\. Stop here/);
  assert.equal(out.match(/gsdt-foreman answer/g)?.length, 1);
  await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: your yes to the changed words[\s\S]*written down: your yes to the screens/, r.out + r.err);
  assert.deepEqual([yesCommits(w, AGREED), yesCommits(w, APPROVED)], [1, 1]);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AGREED, APPROVED), '');
  assert.doesNotMatch(r.out, /Are they right\?/);
  // killed between the two commits: the next start writes the second, and nothing twice
  w.git(w.wt, 'reset', '-q', '--hard', `${w.git(w.wt, 'log', '-1', '--format=%H', '--', APPROVED)}~1`); // the throwaway worktree of this test
  rmSync(`${w.state()}/closed/${id}.json`);
  const again = await w.run('1', '--no-wait');
  assert.match(again.out, /written down: your yes to the screens/, again.out + again.err);
  assert.doesNotMatch(again.out, /written down: your yes to the changed words/);
  assert.deepEqual([yesCommits(w, AGREED), yesCommits(w, APPROVED)], [1, 1]);
});

for (const [what, open] of [['the verifier has not run', (pd: string) => rmSync(`${pd}/01-VERIFICATION.md`)], ['a second plan is not built', (pd: string) => writeFileSync(`${pd}/01-02-PLAN.md`, '---\nphase: 01\nplan: 02\n---\n# more\n')]] as const) it(`one stop at the end: not while ${what}; the words are asked by themselves`, async (w) => {
  const { out } = await askedBoth(w, open);
  assert.match(out, /Do you agree that Save waits\?/);
  assert.doesNotMatch(out, /Yes to both/);
});

it('one stop at the end: yes to the words only; the pictures are asked alone', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, '2');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /written down: your yes to the changed words[\s\S]*Are they right\?/);
  assert.ok(existsSync(AGREED.replace('.planning/phases/01-x', pd)) && !existsSync(`${pd}/01-UI-APPROVAL.md`));
});

it('one stop at the end: own words write neither, the mend job gets them with both parts, and both are asked again', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, 'the button is too small');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
  const mend = w.calls().filter((c) => c.kind === 'mend')[0]?.ask ?? '';
  assert.match(mend, /the button is too small[\s\S]*Do you agree that Save waits\?[\s\S]*Look at the pictures/);
  assert.match(r.out, /You said: "the button is too small"\. The job changed nothing[\s\S]*Do you agree that Save waits\?[\s\S]*1\. Yes to both/);
});

it('one stop at the end: a clear yes to the words in the form of the question is kept; the rest is mended, and only the pictures are asked again', async (w) => {
  const { pd, out, id } = await askedBoth(w);
  assert.match(out, /Yes to the words\. Not yet to the screens: <what is wrong>/);
  await w.run('answer', id, 'Yes to the words. Not yet to the screens: the button is too small');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /written down: your yes to the changed words/, r.out + r.err);
  assert.equal(yesCommits(w, AGREED), 1);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`), 'no yes to the screens');
  const mends = w.calls().filter((c) => c.kind === 'mend');
  assert.equal(mends.length, 1);
  assert.match(mends[0]?.ask ?? '', /the button is too small/);
  assert.match(r.out, /The job changed nothing[\s\S]*Are they right\?/);
  assert.doesNotMatch(r.out, /Yes to both/);
});

it('one stop at the end: that yes to the words ends when the mend changes them: both are asked again', async (w) => {
  const { pd, id } = await askedBoth(w);
  w.ways({ mend: `${w.does('mends', "fs.appendFileSync(f('UI-SPEC.md'),'The button is big\\n');git('commit -qam bigger')")}!` });
  await w.run('answer', id, 'Yes to the words. Not yet to the screens: the button is too small');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Do you agree that Save waits\?/, r.out + r.err);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
});

it('one stop at the end: the free part speaks of the words: neither yes is kept', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, 'Yes to the words. Not yet to the screens: the word Save is wrong');
  const r = await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
  assert.match(r.out, /1\. Yes to both/, r.out + r.err);
});

it('the question about the screens names what no picture shows', async (w) => {
  const { out } = await askedBoth(w, (pd) => writeFileSync(`${pd}/01-UI-CHECK.md`, `${readFileSync(`${pd}/01-UI-CHECK.md`, 'utf8')}\n## Not checked\n\n- /trips in Arabic: nobody is signed in\n`));
  assert.match(out, /your yes does not cover it:\n {2}- \/trips in Arabic: nobody is signed in\n/);
});

it('the question about the words says that the last check still has a gap open, and when it is the same sentence', async (w) => {
  const { out } = await askedBoth(w, (pd) => writeFileSync(`${pd}/01-VERIFICATION.md`, '---\nstatus: gaps_found\ngaps:\n  - truth: "a late answer is told to somebody else"\n---\n'));
  assert.match(out, /Do you agree that Save waits\?\n\s*The last check of the phase still has a gap open: a late answer is told to somebody else\. These words may change again\./, out);
  assert.doesNotMatch(out, /Yes to both|same sentence/);
});

it('one stop at the end: "Stop here" writes nothing and ends', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, '3');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`), r.out + r.err);
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
});

it('one stop at the end: other pictures or words since the question: the yes is thrown away, both', async (w) => {
  const { pd, id } = await askedBoth(w);
  pictures(w, 'cap2');
  await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`), r.out + r.err);
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
});

/** a phase without screens that did every step: only the finish is open. `script` = the project's tests */
function ready(w: World, script = 'exit 0'): string {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t), main = `${w.root}/main`;
  writeFileSync(`${w.root}/step.sh`, `echo ran >> "${w.root}/tests-ran"\n${script}\n`);
  writeFileSync(`${main}/.gsd.conf`, readFileSync(`${main}/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', `acceptance = off\nfilm = off\ntest = sh ${w.root}/step.sh\n`));
  w.git(main, 'commit', '-qam', 'conf');
  w.git(main, 'push', '-q', 'origin', 'main');
  w.git(w.wt, 'merge', '-q', '--ff-only', 'main');
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nfolded in\n`);
  // the code first: what comes in the commit of a report was not seen by it
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', 'app.js');
  w.git(w.wt, 'commit', '-qm', 'the code');
  put('01-01-SUMMARY.md', '---\nphase: 01\nplan: 01\n---\ndone\n');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-SECURITY.md', '---\nstatus: verified\nthreats_open: 0\n---\n');
  put('01-VALIDATION.md', '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'built');
  return w.git(w.wt, 'rev-parse', 'HEAD');
}

const FIN = /gsdt-foreman answer (1-finish-\S+)/;
const askedFinish = async (w: World): Promise<string> => { const r = await w.run('1', '--no-wait'); assert.equal(r.rc, 3, r.out + r.err); return FIN.exec(r.out)?.[1] ?? assert.fail(r.out + r.err); };
const onOrigin = (w: World): string => w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main');
/** merges of the phase on the remote: never more than one */
const merged = (w: World): number => w.git(w.root, '--git-dir=remote.git', 'log', '--merges', '--format=%s', 'main').split('\n').filter((x) => x.startsWith('Merge phase-1-x')).length;
/** from the main checkout: the worktree may be gone */
const fromMain = (w: World): { rc: number | null; out: string; err: string } => { const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', '1', '--no-wait'], { cwd: `${w.root}/main`, env: w.env, encoding: 'utf8', timeout: 60_000 }); return { rc: r.status, out: r.stdout, err: r.stderr }; };
/** starts it, waits until the finish stands at `file`, then kills the foreman; `all` = its watcher and the finish too */
async function killedAt(w: World, file: string, all: boolean): Promise<void> {
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.root}/${file}`), 90_000);
  const d = `${w.state()}/finish/1`, read = (f: string): { pid: number }[] => [JSON.parse(readFileSync(`${d}/${f}`, 'utf8'))].flat();
  if (all) await new Promise((done) => setTimeout(done, 600)); // the watcher has seen them all
  // all of them with one command: one that outlives the others would still tidy up after itself
  spawnSync('kill', ['-9', String(c.pid), ...(all ? [...read('who.json'), ...read('seen.json')].map((p) => String(p.pid)) : [])]);
  await until(() => c.signalCode !== null);
}
// ── the code changed after its review: reviewed again before the owner is asked (docs/plan-foreman-part3.md)
const reviewJobs = (w: World): string[] => w.calls().filter((c) => c.kind === 'code').map((c) => c.ask);
const lastOf = (w: World, f: string): string => w.git(w.wt, 'log', '-1', '--format=%H', '--', f);
const after = (w: World, a: string, b: string): boolean => spawnSync('git', ['merge-base', '--is-ancestor', b, a], { cwd: w.wt }).status === 0;
const REVIEW_FILE = '.planning/phases/01-x/01-REVIEW.md';

it('code that changed after the code review is reviewed again before the merge question; tests alone are not', async (w) => {
  ready(w);
  mkdirSync(`${w.wt}/tests`);
  byHand(w, 'tests/app.test.js', 'a test\n');
  await askedFinish(w);
  assert.deepEqual(reviewJobs(w), [], 'only a test changed');
  byHand(w, 'late.js', 'a late mend\n');
  byHand(w, 'app.js', 'mended late\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /the code changed after the code review \(app\.js, late\.js\): it is reviewed again before you are asked/);
  assert.equal(reviewJobs(w).length, 1);
  assert.match(reviewJobs(w)[0] ?? '', /\/gsd-code-review 1 --files=app\.js,late\.js,tests\/app\.test\.js/);
  assert.ok(after(w, lastOf(w, REVIEW_FILE), lastOf(w, 'app.js')), 'the review saw the last change');
  assert.match(r.out, /Merge phase-1-x into main/);
  assert.doesNotMatch(r.out, /code review: old/);
  await w.run('1', '--no-wait');
  assert.equal(reviewJobs(w).length, 1, 'and once');
});

for (const gone of [false, true]) it(`a finding of the review that is taken away stays in the merge question until it has its answer${gone ? ' (the late change only takes a file out)' : ''}`, async (w) => {
  ready(w);
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-REVIEW.md`, '---\nstatus: issues_found\n---\n\n### WR-01: the sum is wrong at zero\n\ntext\n\n### WR-02: a name is cut\n\ntext\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'a review with two findings');
  writeFileSync(`${pd}/01-REVIEW-FIX.md`, '---\nstatus: partial\n---\n'); // after it: in one commit it would be of an older review
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'its fixes');
  if (gone) w.git(w.wt, 'rm', '-q', 'app.js'), w.git(w.wt, 'commit', '-qm', 'taken out');
  const sha = w.git(w.wt, 'log', '-1', '--format=%h', '--abbrev=7', '--', REVIEW_FILE), fix = w.git(w.wt, 'rev-parse', '--short=7', 'HEAD~1');
  if (!gone) byHand(w, 'late.js', 'a late mend elsewhere\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(reviewJobs(w)[0] ?? '', new RegExp(`WR-01 \\(the sum is wrong at zero\\), WR-02[^]*01-FINDINGS\\.md[^]*## Code review — ${sha}`));
  assert.match(r.out, /An earlier code review found this, and it has no proper answer[^\n]*\n\s+- WR-01[^\n]*the sum is wrong at zero[^\n]*\n\s+- WR-02/);
  assert.match(r.out, /2\. Not yet \(recommended\)/);
  byHand(w, '.planning/phases/01-x/01-FINDINGS.md', `# Findings\n\n## Code review — ${sha}\n\n- code WR-01: fixed — ${fix}: zero has a test\n- code WR-02: wrong — the name is whole\n`);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.doesNotMatch(two.out, /An earlier code review found/);
});

for (const gone of [['01-REVIEW.md'], ['01-REVIEW-FIX.md'], ['01-REVIEW-FIX.md', '01-REVIEW.md']]) it(`killed while the old review is taken away (${gone.join(', ')}): the next start does the rest`, async (w) => {
  ready(w);
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-REVIEW-FIX.md`, 'of the old review\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'fixes');
  byHand(w, 'late.js', 'a late mend\n');
  await w.run('1', '--no-wait');
  // as a kill leaves it: the note is there, and the files are gone from the disk only
  w.git(w.wt, 'revert', '--no-edit', w.git(w.wt, 'log', '-1', '--format=%H', '--diff-filter=D', '--', '.planning/phases/01-x/01-REVIEW-FIX.md'));
  byHand(w, 'late.js', 'another late mend\n');
  for (const f of gone) rmSync(`${pd}/${f}`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(reviewJobs(w).length, 2);
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  assert.ok(!existsSync(`${pd}/01-REVIEW-FIX.md`));
});

it('late files with odd names are named to the review whole, none is dropped', async (w) => {
  ready(w);
  byHand(w, 'late one.js', 'x\n');
  byHand(w, 'größe.js', 'x\n');
  byHand(w, 'late.js', 'x\n');
  await w.run('1', '--no-wait');
  assert.match(reviewJobs(w)[0] ?? '', /--files=late\.js\b(?!,)[^]*"größe\.js", "late one\.js"/);
});

it('the merge question says it when the security check is older than the code', async (w) => {
  ready(w);
  const many = [...'abcdefghijkl'].map((x) => `late-${x}.js`);
  for (const f of ['late.js', ...many]) byHand(w, f, 'x\n');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /The security check \(01-SECURITY\.md\) did not see what changed in: [^\n]*late\.js\n/);
  const said = /did not see what changed in: ([^\n]*)/.exec(r.out)?.[1] ?? '';
  for (const f of many) assert.ok(said.includes(f), `${f}: ${said}`);
  assert.doesNotMatch(r.out, /The code review \([^)]*\) did not see/);
});

it('a mend after the owner looked at the screens: the code review comes before they are asked again', async (w) => {
  const pd = shown(w);
  byHand(w, 'app.js', 'mended late\n');
  pictures(w, 'cap2');
  writeFileSync(`${pd}/01-REVIEW-FIX.md`, 'of the first review\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'the first fixes');
  byHand(w, 'app.js', 'mended once more\n');
  pictures(w, 'cap3');
  w.does('secured', "put('SECURITY.md','---\\nstatus: verified\\nthreats_open: 0\\n---\\napp.js too\\n');done();");
  w.ways({ secure: 'run:secured!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(reviewJobs(w).length, 1, 'one review: the flow asks for it, and the foreman has no second one');
  assert.equal(w.calls().filter((c) => c.kind === 'secure').length, 1, 'security sees the changed file too');
  assert.ok(after(w, lastOf(w, REVIEW_FILE), lastOf(w, 'app.js')));
  assert.equal(existsSync(`${pd}/01-REVIEW-FIX.md`), false, 'those fixes were of the older review');
  assert.match(r.out, /screens/);
});

it('a review that never catches up with the code: after three the owner is asked, and reads that it is old', async (w) => {
  ready(w);
  byHand(w, 'app.js', 'mended late\n');
  w.does('restless', "put('REVIEW.md','---\\nstatus: clean\\n---\\n');done();fs.appendFileSync('app.js','again\\n');git('commit -qam restless')");
  w.ways({ code: 'run:restless!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(reviewJobs(w).length, 3);
  assert.match(r.out, /code review: old: changed after it[^\n]*app\.js/);
  assert.match(r.out, /2\. Not yet \(recommended\)/);
});

const HANG = (file: string, when = ':'): string => `if ${when} && [ ! -e "$ROOT/${file}" ]; then : > "$ROOT/${file}"; while [ ! -e "$ROOT/go-on" ]; do sleep 0.1; done; fi`;
const onMerge = '! git symbolic-ref -q HEAD > /dev/null';

it('the finish: asked with the proof, the branch and the base; after the yes the program merges and pushes, and no job did', async (w) => {
  const sha = ready(w, `env > "${w.root}/env"`), before = onOrigin(w);
  w.env.GSD_SKIP_GUARD = '1';
  const one = await w.run('1', '--no-wait'), id = FIN.exec(one.out)?.[1] ?? '';
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /ready to finish/);
  assert.match(one.out, /Merge phase-1-x into main[\s\S]*pushed[\s\S]*proof of phase 1: [\s\S]*finding plan F1: no answer/);
  assert.match(one.out, /2\. Not yet \(recommended\)/, 'a proof is open');
  assert.match(readFileSync(/The whole proof: (\S+)/.exec(one.out)?.[1] ?? '', 'utf8'), /Look at these/);
  assert.equal(onOrigin(w), before, 'nothing before the yes');
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /phase 1 is in main/);
  assert.equal(merged(w), 1);
  w.git(w.root, '--git-dir=remote.git', 'merge-base', '--is-ancestor', sha, 'main');
  assert.ok(!existsSync(w.wt));
  assert.deepEqual(kinds(w).filter((k) => k !== 'probe'), []);
  assert.doesNotMatch(readFileSync(`${w.root}/env`, 'utf8'), /^(GSD_SKIP_GUARD|GSDT_JOB)=/m);
  assert.doesNotMatch(readFileSync(`${w.state()}/finish/1/ask.json`, 'utf8'), /must-not-reach-a-job/, 'the environment of the owner is not written to the disk');
  const three = fromMain(w);
  assert.equal(three.rc, 0, three.out + three.err);
  assert.match(three.out, /phase 1 is in main/);
});

/** a stand-in for GSD Core in this test's own folder, with Core's own rule: a skipped check holds the phase, unless its reason begins with "Deferred follow-up" */
function core(w: World): void {
  writeFileSync(`${w.root}/bin/gsd_run`, `#!/usr/bin/env node
const a=process.argv.slice(2),say=o=>console.log(JSON.stringify(o));
if(a[0]==='runtime-identity')say({packageName:'@opengsd/gsd-core'});
else if(a[1]==='verification.resolve-file')console.log('01-VERIFICATION.md');
else if(a[1]==='verification.status')say({status:'passed'});
else if(a[1]==='uat-passed'){const ok=/^reason: ["']?deferred follow-up\\b/im.test(require('node:fs').readFileSync('.planning/phases/01-x/01-UAT.md','utf8'));if(!/result: skipped/.test(require('node:fs').readFileSync('.planning/phases/01-x/01-UAT.md','utf8'))){say({passed:true,blockers:[]});process.exit(0)}say({passed:ok,blockers:ok?[]:['01-UAT.md: test 1 (skipped)']});if(!ok)process.exit(1)}
else process.exit(1);
`);
  chmodSync(`${w.root}/bin/gsd_run`, 0o755);
}
const walkedLater = (reason: string): string => `---\nstatus: complete\n---\n\n## Tests\n\n### 1. A screen reader reads the new name\nresult: skipped\nreason: ${reason}\ndeferred_until: external\n`;
/** only verify-work and the finish are open; its job writes the check it cannot make as open */
function byHandLater(w: World, reason: string): void {
  ready(w);
  const map = `${w.wt}/.planning/ROADMAP.md`;
  writeFileSync(map, readFileSync(map, 'utf8').replace('- [ ] **Phase 1', '- [x] **Phase 1'));
  w.git(w.wt, 'rm', '-q', '.planning/phases/01-x/01-UAT.md');
  w.git(w.wt, 'commit', '-qam', 'no walk yet');
  w.ways({ verify: w.does('later', `put('UAT.md',${JSON.stringify(walkedLater(reason))});done()`) });
}

it('checks by hand are later by themselves: the job is told not to ask, and the finish question names each one as not passed', async (w) => {
  byHandLater(w, 'Deferred follow-up: by hand, later: no screen reader here');
  core(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const told = w.calls().find((c) => c.kind === 'verify')?.ask ?? '';
  assert.match(told, /do not ask whether it is checked now or later/);
  assert.match(told, /reason: Deferred follow-up: by hand, later: /, 'the only words GSD Core lets a skipped check pass with');
  assert.match(told, /deferred_until: external/);
  assert.doesNotMatch(told, /they check now/);
  assert.match(r.out, /Merge [\s\S]*Not checked, so not passed[^\n]*\n\s+- A screen reader reads the new name \(skipped\)/);
  assert.match(r.out, /A screen reader reads the new name \(skipped\): .*no screen reader here/, 'and what to do for it');
  assert.equal(allIds(r.out).length, 1, 'the finish is the only question');
});

it('a check for a person that the job drops or calls passed is named before the merge', async (w) => {
  byHandLater(w, 'Deferred follow-up: by hand, later: no screen reader here');
  core(w);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-VERIFICATION.md`, '---\nstatus: human_needed\nhuman_verification:\n  - test: "A screen reader reads the new name"\n    expected: "Listen to it"\n  - test: "A look in Safari"\n    expected: "Open the page there"\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'two checks for a person');
  w.ways({ verify: w.does('passes', `put('UAT.md','---\\nstatus: complete\\n---\\n\\n## Tests\\n\\n### 1. A screen reader reads the new name\\nresult: pass\\n');done()`) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Merge [\s\S]*A screen reader reads the new name[^\n]*now says passed[^\n]*Listen to it/, r.out + r.err);
  assert.match(r.out, /A look in Safari[^\n]*is gone[^\n]*Open the page there/);
});

it('a check by hand that GSD Core still holds the phase for opens nothing: no finish question', async (w) => {
  byHandLater(w, 'by hand, later: no screen reader here');
  core(w);
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /Merge /, r.out + r.err);
  assert.equal(merged(w), 0);
});

it('the screens: the same pictures keep the yes, the finish says so, and a new point is asked by itself', async (w) => {
  const pd = shown(w);
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /The screens of phase 1 are built and checked/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /Merge /, two.out + two.err);
  assert.doesNotMatch(two.out, /yes to the screens still holds/);
  // a new sheet of the same pictures, as a new check makes it
  writeFileSync(`${pd}/01-SHOTS/index.html`, '<p>later</p><img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n');
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'a mend that changed no picture');
  const three = await w.run('1', '--no-wait');
  assert.match(three.out, /Merge [\s\S]*Your yes to the screens still holds/, three.out + three.err);
  assert.doesNotMatch(three.out, /The screens of phase/);
  byHand(w, AUDIT, audit('no date is shown', 'later', 'outside: from before; to-do: .planning/todos/date.md'));
  const four = await w.run('1', '--no-wait');
  assert.equal(four.rc, 3, four.out + four.err);
  assert.match(four.out, /pictures of phase 1 are the same as at your yes[\s\S]*New on the sheet since then:\n\s+- no date is shown \(UX-1, high\)/);
  assert.doesNotMatch(four.out, /are built and checked|Merge /);
  assert.equal(allIds(four.out).length, 1);
});

/** a yes to the screens that holds, then three mends that change no picture; only the first two were reviewed */
async function thirdMend(w: World): Promise<void> {
  const pd = shown(w);
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  for (const i of [1, 2, 3]) {
    byHand(w, 'app.js', `mend ${i}\n`);
    if (i < 3) for (const [f, t] of [['REVIEW', `status: clean\n---\nmend ${i}`], ['SECURITY', `status: verified\nthreats_open: 0\n---\nmend ${i}`]]) byHand(w, `.planning/phases/01-x/01-${f}.md`, `---\n${t}\n`);
  }
  pictures(w, 'cap1');
  // writes the line of what no picture shows
  const look = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'look', '1'], { cwd: w.wt, env: w.env, encoding: 'utf8' }), f = `${pd}/01-UI-CHANGES.md`;
  assert.ok(existsSync(f), look.stdout + look.stderr);
  writeFileSync(f, readFileSync(f, 'utf8').replace(/ \|  \| $/gm, ' | nothing visible: how the sum is kept | checked by a fresh helper: it keeps the sum anew'));
  w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', 'said in words');
}
it('a yes to the screens that holds: only the files that nobody reviewed are asked about, and "leave them" keeps the yes as it was', async (w) => {
  await thirdMend(w);
  const was = readFileSync(`${w.wt}/${APPROVED}`, 'utf8'), r = await w.run('1', '--no-wait');
  assert.match(r.out, /The screens of phase 1 did not change, and your yes to them holds\. .*nobody reviewed: app\.js\./, r.out + r.err);
  assert.doesNotMatch(r.out, /are built and checked|Merge /);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /Merge [\s\S]*Nobody reviewed these files, and you let them go: app\.js/, two.out + two.err);
  assert.equal(readFileSync(`${w.wt}/${APPROVED}`, 'utf8').replace(/^left(_by)?: .*\n/gm, ''), was);
  assert.match(readFileSync(`${w.wt}/${APPROVED}`, 'utf8'), /^left: \["app\.js@[0-9a-f]{12}"\]\nleft_by: .*Leave them/m);
  assert.equal(reviewJobs(w).length, 0, 'let go: not reviewed again before the merge');
});
it('a file that git does not know, late in the phase: the foreman names it and stops, the old review stays and no new one is paid', async (w) => {
  const pd = shown(w), ui = (...a: string[]): void => { const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  ui('check', '1', '--skip', 'the owner: no browser here');
  ui('approve', '1', '--waive', 'the owner: no need');
  w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', 'waived');
  writeFileSync(`${w.wt}/my notes.js`, 'x\n');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out + r.err, /git does not know: my notes\.js\. Commit it or take it out, then start again/, r.out + r.err);
  assert.ok(existsSync(`${pd}/01-REVIEW.md`));
  assert.equal(reviewJobs(w).length, 0);
  rmSync(`${w.wt}/my notes.js`);
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out + two.err, /git does not know/);
});
it('... the owner did not look at the screens, and the file changes while the question is open: the answer was about another file', async (w) => {
  const pd = shown(w), ui = (...a: string[]): void => { const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  ui('check', '1', '--skip', 'the owner: no browser here');
  ui('approve', '1', '--waive', 'the owner: no need');
  w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', 'waived');
  for (const i of [1, 2, 3]) {
    byHand(w, 'app.js', `mend ${i}\n`);
    if (i < 3) for (const [f, t] of [['REVIEW', `status: clean\n---\nmend ${i}`], ['SECURITY', `status: verified\nthreats_open: 0\n---\nmend ${i}`]]) byHand(w, `.planning/phases/01-x/01-${f}.md`, `---\n${t}\n`);
  }
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /nobody reviewed: app\.js\./, one.out + one.err);
  byHand(w, 'app.js', 'mend 4\n');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '2');
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(readFileSync(`${pd}/01-UI-APPROVAL.md`, 'utf8'), /^left:/m);
  assert.match(two.out, /nobody reviewed: app\.js\./, two.out + two.err);
});
it('... and "one more review" reviews only them, and the phase goes on', async (w) => {
  await thirdMend(w);
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(reviewJobs(w).length, 1, two.out + two.err);
  assert.match(reviewJobs(w)[0] ?? '', /--files=app\.js\b/);
});

it('the finish: "not yet" and own words merge nothing; the next start asks again', async (w) => {
  ready(w);
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), 'yes but first make the title blue');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 1, two.out + two.err);
  assert.match(two.err, /make the title blue/);
  await w.run('answer', await askedFinish(w), '2');
  await askedFinish(w);
  assert.equal(onOrigin(w), before);
});

it('the finish: a yes is for one commit: with a new one the answer is refused, and the owner is asked about that', async (w) => {
  ready(w);
  const id = await askedFinish(w), before = onOrigin(w);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'later');
  assert.equal((await w.run('answer', id, '1')).rc, 1);
  const next = await askedFinish(w);
  assert.notEqual(next, id);
  assert.equal((await w.run('answer', next, '1')).rc, 0);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'after the yes');
  const last = await askedFinish(w);
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('base = main', 'base = other'));
  assert.equal((await w.run('answer', last, '1')).rc, 1, 'another base');
  assert.equal(onOrigin(w), before);
});

it('the finish: it landed but was not tidied, and the base was moved back since: the old yes merges nothing', async (w) => {
  ready(w);
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), '1');
  writeFileSync(`${w.root}/remote.git/hooks/post-receive`, `#!/bin/sh\n: > "${w.root}/pushed"\nsleep 30\n`, { mode: 0o755 });
  await killedAt(w, 'pushed', true);
  rmSync(`${w.root}/remote.git/hooks/post-receive`);
  writeFileSync(`${w.state()}/finish/1/result.json`, '{"landed":true,"code":1,"why":"x"}');
  w.git(w.root, '--git-dir=remote.git', 'update-ref', 'refs/heads/main', before);
  const r = fromMain(w);
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /not in main any more/);
  assert.equal(onOrigin(w), before);
});

it('the finish: it landed, the worktree was kept, and the branch has newer commits: said, and they stay', async (w) => {
  ready(w, `echo x > "${w.wt}/note.txt"`);
  await w.run('answer', await askedFinish(w), '1');
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  assert.match(one.out, /worktree was kept/);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'newer');
  const r = fromMain(w);
  assert.match(r.out, /newer commits[\s\S]*phase 1 is in main/, r.out + r.err);
  assert.ok(existsSync(w.wt));
});

it('the finish: changes that are not committed, or commits that only the local base has: a stop with the reason, no question', async (w) => {
  ready(w);
  writeFileSync(`${w.wt}/app.js`, 'changed\n');
  const a = await w.run('1', '--no-wait');
  assert.equal(a.rc, 1, a.out);
  assert.match(a.err, /not committed[\s\S]*app\.js/);
  w.git(w.wt, 'checkout', '-q', '--', 'app.js');
  w.git(`${w.root}/main`, 'commit', '-q', '--allow-empty', '-m', 'mine');
  const b = await w.run('1', '--no-wait');
  assert.equal(b.rc, 1, b.out);
  assert.match(b.err, /1 commit[\s\S]*origin does not have/);
});

it('the finish: the phase clashes with the base: said with the files, and no yes is asked for that cannot work', async (w) => {
  ready(w);
  const R = `${w.root}/main`;
  writeFileSync(`${R}/app.js`, 'another\n');
  w.git(R, 'add', 'app.js');
  w.git(R, 'commit', '-q', '-m', 'theirs');
  w.git(R, 'push', '-q', 'origin', 'main');
  const before = onOrigin(w), r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /cannot be merged[\s\S]*app\.js[\s\S]*merge/);
  assert.doesNotMatch(r.out, /\? Merge/);
  assert.equal(onOrigin(w), before);
  assert.equal(w.git(w.wt, 'status', '--porcelain').trim(), '');
});

it('the finish: it fails: nothing is merged, the reason is said, the yes is used up and the next question says why', async (w) => {
  ready(w, 'echo "zero is broken"; exit 1');
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 1, two.out + two.err);
  assert.match(two.err, /tests failed/);
  assert.equal(onOrigin(w), before);
  const three = await w.run('1', '--no-wait');
  assert.equal(three.rc, 3, three.out + three.err);
  assert.match(three.out, /The last try did not land[\s\S]*tests failed/);
  assert.equal(readFileSync(`${w.root}/tests-ran`, 'utf8').trim().split('\n').length, 1, 'no second try without a new yes');
});

it('the finish: the foreman is killed while the tests run: the finish goes on, and the next start waits for it', async (w) => {
  ready(w, HANG('in-tests').replaceAll('$ROOT', w.root));
  await w.run('answer', await askedFinish(w), '1');
  await killedAt(w, 'in-tests', false);
  spawn('sh', ['-c', `sleep 1.5; : > '${w.root}/go-on'`], { stdio: 'ignore' }); // fromMain holds this process
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /phase 1 is in main/);
  assert.equal(merged(w), 1);
});

for (const [name, when, file] of [['before the merge', ':', 'in-tests'], ['after the merge and before the push', onMerge, 'on-merge']] as const) {
  it(`the finish: everything is killed ${name}: nothing landed, the worktree is on its branch, the owner is asked again, and it lands once`, async (w) => {
    const sha = ready(w, HANG(file, when).replaceAll('$ROOT', w.root)), before = onOrigin(w);
    await w.run('answer', await askedFinish(w), '1');
    await killedAt(w, file, true);
    const r = fromMain(w);
    assert.equal(r.rc, 3, r.out + r.err);
    assert.match(r.out, /The last try did not land/);
    assert.equal(onOrigin(w), before);
    assert.equal(w.git(w.wt, 'branch', '--show-current'), 'phase-1-x');
    assert.equal(w.git(w.wt, 'rev-parse', 'HEAD'), sha);
    if (file === 'on-merge') assert.match(w.git(w.wt, 'for-each-ref', '--format=%(refname)', 'refs/gsdt/interrupted'), /interrupted\/phase-1-x-/);
    await w.run('answer', FIN.exec(r.out)?.[1] ?? '', '1');
    const two = await w.run('1', '--no-wait');
    assert.equal(two.rc, 0, two.out + two.err);
    assert.equal(merged(w), 1);
  });
}

it('the finish: everything is killed after the push: the next start sees that it landed, tidies up and merges nothing; a silent remote is not guessed about', async (w) => {
  ready(w);
  await w.run('answer', await askedFinish(w), '1');
  writeFileSync(`${w.root}/remote.git/hooks/post-receive`, `#!/bin/sh\n: > "${w.root}/pushed"\nsleep 30\n`, { mode: 0o755 });
  await killedAt(w, 'pushed', true);
  rmSync(`${w.root}/remote.git/hooks/post-receive`);
  const at = onOrigin(w);
  renameSync(`${w.root}/remote.git`, `${w.root}/away.git`);
  const no = fromMain(w);
  assert.equal(no.rc, 1, no.out + no.err);
  assert.match(no.err, /origin does not answer/);
  renameSync(`${w.root}/away.git`, `${w.root}/remote.git`);
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /only the tidying[\s\S]*phase 1 is in main/);
  assert.equal(merged(w), 1);
  assert.equal(onOrigin(w), at);
  assert.ok(!existsSync(w.wt), r.out + r.err);
});

it('the finish: only the outer program is killed: what it started ends too, before the owner is asked again', async (w) => {
  ready(w, `echo $$ > "${w.root}/pid"\n${HANG('in-tests').replaceAll('$ROOT', w.root)}`);
  await w.run('answer', await askedFinish(w), '1');
  const c = w.run('1', '--no-wait');
  await until(() => existsSync(`${w.root}/in-tests`));
  spawnSync('pkill', ['-9', '-f', `launch.mjs finish phase-1-x --repo ${w.root}/main`]);
  const r = await c;
  assert.equal(r.rc, 1, r.out + r.err);
  assert.equal(spawnSync('kill', ['-0', readFileSync(`${w.root}/pid`, 'utf8').trim()]).status, 1, 'its tests still run');
  assert.equal(merged(w), 0);
  await askedFinish(w);
});

it('the finish: killed when all was done and only the result was not written: nothing runs again', async (w) => {
  ready(w);
  await w.run('answer', await askedFinish(w), '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  const at = onOrigin(w), d = w.state();
  rmSync(`${d}/finish/1/result.json`);
  rmSync(`${d}/closed`, { recursive: true, force: true });
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /phase 1 is in main/);
  assert.equal(onOrigin(w), at);
  assert.ok(!existsSync(`${d}/finish/2`));
});

it('the screens: one question with the pictures; after the yes, code writes it down and commits it, and no job did', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /The screens of phase 1 are built and checked[\s\S]*index\.html/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  assert.equal((await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /written down: your yes to the screens/, two.out + two.err);
  assert.match(readFileSync(`${w.wt}/${APPROVED}`, 'utf8'), /status: approved[\s\S]*capture: cap1/);
  assert.match(w.git(w.wt, 'log', '-1', '--format=%s', '--', APPROVED), /the owner's yes to the screens \(gsdt-foreman 1-ui-approve-/);
  assert.equal(kinds(w).filter((k) => k === 'ui-approve').length, 0);
});

it('the screens: "no" in words goes to a job that mends; then they are checked again, and the old answer counts no more', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  await w.run('answer', id, 'the button is too small');
  await w.run('1', '--no-wait');
  const mend = w.calls().find((c) => c.kind === 'mend')?.ask ?? '';
  assert.match(mend, /What the owner said is wrong with them: the button is too small/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: an answer to other pictures is refused, and the owner is asked about the new ones', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  pictures(w, 'cap2');
  const a = await w.run('answer', id, '1');
  assert.equal(a.rc, 1);
  assert.match(a.err, /what it showed changed/);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.notEqual(ID.exec(two.out)?.[1], id);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a crash after the command and before its commit: the next start commits the yes, once', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const c = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'approve', '1'], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
  assert.match(w.git(w.wt, 'status', '--porcelain'), /01-UI-APPROVAL\.md/);
  await w.run('1', '--no-wait');
  await w.run('1', '--no-wait');
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--', APPROVED).split('\n').length, 1);
  assert.doesNotMatch(w.git(w.wt, 'status', '--porcelain'), /UI-APPROVAL/);
});

it('the screens: a crash after the commit of the yes writes it down no second time', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1);
  rmSync(`${w.state()}/closed/${id}.json`); // killed before this one was written
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1);
  assert.ok(existsSync(`${w.state()}/closed/${id}.json`));
});

it('the screens: after repairs the yes ends the count, and that line is committed too', async (w) => {
  shown(w);
  const rounds = '.planning/phases/01-x/01-UI-ROUNDS.md';
  writeFileSync(`${w.wt}/${rounds}`, '# Repair rounds of the screens\n\nrepair: 1 | 2026-01-01 | cap0 | x | - | R1\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'round');
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${w.wt}/${rounds}`, 'utf8'), /^yes: /m);
  assert.doesNotMatch(w.git(w.wt, 'status', '--porcelain'), /UI-ROUNDS|UI-APPROVAL/);
});

it('the screens: "stop here" ends this foreman, and the next one asks again', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '2');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.notEqual(ID.exec(r.out)?.[1], id);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
});

it('the screens: a yes counts only for the sheet that was shown, not for one made after it', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  const mark = path.join(w.git(w.wt, 'rev-parse', '--absolute-git-dir'), 'gsdt-shown-gallery-01');
  writeFileSync(mark, `${readFileSync(mark, 'utf8')}\nother`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.notEqual(ID.exec(r.out)?.[1], id);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  // the review of the pictures is part of what the owner saw
  const two = ID.exec(r.out)?.[1] ?? '', f = `${w.wt}/.planning/phases/01-x/01-UI-REVIEW.md`;
  writeFileSync(f, `${readFileSync(f, 'utf8')}\nit is worse than it looks\n`);
  assert.match((await w.run('answer', two, '1')).err, /what it showed changed/);
});

it('the screens: a yes that cannot be written down stops the run, says why, and asks nothing again', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  mkdirSync(`${w.wt}/${APPROVED}`);
  for (let i = 0; i < 2; i++) {
    const r = await w.run('1', '--no-wait');
    assert.equal(r.rc, 1, r.out + r.err);
    assert.match(r.err, /your yes to the screens could not be written down/);
    assert.doesNotMatch(r.out, ID);
  }
  rmSync(`${w.wt}/${APPROVED}`, { recursive: true });
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1, 'mended: the same yes counts');
});

it('a late job asks for one more round: the owner sees what the choice writes down, code writes it, the other question stands alone', async (w) => {
  const pd = shown(w);
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'round' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  const first = ID.exec(one.out)?.[1] ?? '';
  assert.match(one.out, /Who tries the phone/);
  assert.doesNotMatch(one.out, /goes into the plan/, 'only the questions about the review sort findings');
  await w.run('answer', first, 'I do');
  const two = await w.run('1', '--no-wait'), second = ID.exec(two.out)?.[1] ?? '';
  assert.match(two.out, /Keep editing[^\n]*\n\s+this choice writes down: your word for one more round/);
  await w.run('answer', second, '1');
  w.ways({ ui: 'question' });
  await w.run('1', '--no-wait');
  const rounds = '.planning/phases/01-x/01-UI-ROUNDS.md';
  assert.match(readFileSync(`${w.wt}/${rounds}`, 'utf8'), new RegExp(`^repair: 1 .*${second}`, 'm'));
  assert.equal(commitsOf(w, rounds), 1);
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /Who tries the phone\?[\s\S]*I do/);
  // the look changed: the word for that round is no word for the next
  uiFixLook(pd, '01', 'cap1', 'bad', 'R1 R2 R3 R4 R5 R6 R7 R8 R9');
  w.git(w.wt, 'commit', '-qam', 'another look');
  const open = /answer (\S+)/.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', open, 'red');
  await w.run('1', '--no-wait');
  assert.doesNotMatch(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /One more round\?/);
});

it('a review that was complete when an earlier foreman died is taken over: committed, and Codex is not paid again', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  const run = reviewRunDirectory(w.wt, pd, '01', 'codex');
  writeFileSync(`${run}/gsd-review-prompt.md`, reviewPrompt(w.wt, pd, '1', '01'));
  saveReview(run, '## 01-01\n\nHIGH: no test for zero, and that is long enough to be a review of its own\n', 'm');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), /no test for zero/);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', pd), '');
  assert.deepEqual(kinds(w), ['prepare']);
});

it('a yes is never written through a link, and one that fails does not hold up the next', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  const other = `${w.root}/other.md`;
  writeFileSync(other, 'of somebody else\n');
  symlinkSync(other, `${w.wt}/${APPROVED}`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /01-UI-APPROVAL\.md is a link/);
  assert.equal(readFileSync(other, 'utf8'), 'of somebody else\n');
  rmSync(`${w.wt}/${APPROVED}`);
  // two answered questions of a job: the first cannot be written down (no owner test here), the second is
  const pd = `${w.wt}/.planning/phases/01-x`;
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  const ask = (step: string, records: string, over: string[]) => saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step, commit: '', over, ask: [{ text: step, options: [{ label: 'Yes', effect: 'e', records }, { label: 'No', effect: 'e' }], recommended: 1 }] }).id;
  const [a, b] = [ask('job-008-acceptance-yes1', 'accept_fail:A1', ['01-UI-CHECK.md']), ask('job-008-acceptance-yes2', 'repair_round', ['01-UI-LOOK.md', '01-UX-AUDIT.md'])];
  for (const x of [a, b]) assert.equal((await w.run('answer', x, '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  const why = (x: string): string => (JSON.parse(readFileSync(`${w.state()}/closed/${x}.json`, 'utf8')) as { why: string }).why;
  assert.match(why(a), /could not be written down/, two.out + two.err);
  assert.equal(why(b), 'used');
});

it('a job that went too far and asked: once the owner has looked, its question is asked, and the job is not paid again', async (w) => {
  const pd = shown(w);
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'toofar' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 1, one.out + one.err);
  assert.doesNotMatch(one.out, /Which colour/);
  rmSync(`${pd}/01-UI-AGREED.md`);
  const two = await w.run('1', '--no-wait', '--seen', '002-ui-look'.replace('002', /job (\d+)-/.exec(one.err)?.[1] ?? ''));
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /Which colour/);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1);
});
});
