// gsdt-foreman end to end with a stub `claude` and a stub `codex` (never a real one): docs/plan-foreman-part1.md.
// Part 2 of 2: "leave it", "mend it after all", the owner's own words, gap rounds, open faults of a plan, limits and kill -9.
import { createHash } from 'node:crypto';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { procOf } from '../../src/ai-run.ts';
import { leftAs } from '../../src/foreman-job.ts';
import { KEEPS_WORKED_IN } from '../../src/foreman-limits.ts';
import { leftText, openAsks } from '../../src/foreman-open.ts';
import { aboutHash, saveQuestions } from '../../src/questions.ts';
import { readWriter, takeWriter } from '../../src/writer-lock.ts';
import { uiFixLook } from './ui-fixture.ts';
import { PKG, ID, answered, kinds, until, it, early, allIds, shown, pictures, APPROVED, askedBoth, asked, commitsOf, AUDIT, LOOK, ANSWERS, audit, byHand, replanArgs } from './foreman-helpers.ts';
import type { World } from './foreman-helpers.ts';

describe('gsdt-foreman', { concurrency: Math.min(8, availableParallelism() + 1) }, () => {
// ── "leave it as it is": written by code right after the answer, with the finding's own text (docs/plan-foreman-leave-it.md)
const DATE = 'there is no date column', TOTAL = 'the total is wrong';
const leave = (key: string, text = 'May it stay?'): object => ({ text, options: [{ label: 'Leave it', effect: 'it stays', records: `leave:${key}` }, { label: 'Mend it', effect: 'a job does it' }], recommended: 1 });
const asks = (...q: object[]): string => `q(...${JSON.stringify(q)})`;
const has = (w: World, f: string): string => (existsSync(`${w.wt}/${f}`) ? readFileSync(`${w.wt}/${f}`, 'utf8') : '');
/** the look with these lines bad: `/ R4` → what is wrong. R1 stays bad, so there is always one more job of this step */
const looks = (w: World, bad: Record<string, string>): void => {
  uiFixLook(`${w.wt}/.planning/phases/01-x`, '01', 'cap1');
  let page = '';
  const t = has(w, LOOK).split('\n').map((l) => {
    page = /^## (\S+) at/.exec(l)?.[1] ?? page;
    const id = /^- (R\d+):/.exec(l)?.[1] ?? '', why = { '/ R1': 'too small', ...bad }[`${page} ${id}`];
    return why === undefined ? l : `- ${id}: bad — ${why}`;
  }).join('\n');
  byHand(w, LOOK, t);
};
/** the audit's UX-1 with the job that asks about it; the id of the question */
async function askedLeave(w: World): Promise<string> {
  shown(w);
  looks(w, {});
  byHand(w, AUDIT, audit(DATE));
  w.ways({ ui: w.does('ask', asks(leave('UX-1'))) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, new RegExp(DATE), 'the owner reads the finding itself, not only the words of the job');
  return ID.exec(r.out)?.[1] ?? '';
}
const ownersOf = (w: World, f: string): string[] => has(w, f).split('\n').filter((l) => /\bowner:/.test(l));

it('leave it: from the question to the written line and the next job, nothing stops an honest run', async (w) => {
  const id = await askedLeave(w);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()") });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*stays as it is/, r.out + r.err);
  assert.match(has(w, AUDIT), new RegExp(`^UX-1 \\| high \\| Visits \\| open the list \\| seen twice \\| ${DATE} \\| mend it \\| accepted \\| owner: the owner \\(${id}\\): Leave it$`, 'm'));
  assert.match(w.git(w.wt, 'log', '-1', '--format=%s', '--', AUDIT), new RegExp(`\\(gsdt-foreman ${id}\\)`));
  assert.equal(commitsOf(w, AUDIT), 2);
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /May it stay\?[\s\S]*Leave it/);
  assert.match(told, /never write, change or move a line that gives the owner's word/i);
  assert.doesNotMatch(told, /you write that one yourself/);
  assert.doesNotMatch(r.err, /owner's yes in/);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /The screens of phase 1 are built and checked[\s\S]*Left as it is, on your word:\n\s+- UX-1: there is no date column/);
});

/** the audit's UX-1 left as it is, everything checked: the id of the question about the screens */
async function askedScreens(w: World): Promise<string> {
  await w.run('answer', await askedLeave(w), '1');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()") });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Left as it is, on your word:\n\s+- UX-1/, r.out + r.err);
  return ID.exec(r.out)?.[1] ?? '';
}
const lastAsk = (w: World): string => w.calls().filter((c) => c.kind !== 'probe').at(-1)?.ask ?? '';

it('the screens: words that name a finding left before: the owner is asked about its line, and "mend it" takes it out', async (w) => {
  await w.run('answer', await askedScreens(w), 'Not yet. ux-1: mend it after all, and make the title bigger');
  const jobs = w.calls().length;
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  assert.equal(r.rc, 3, r.out + r.err);
  // unclear words: both sentences of the owner stand there; the newest ones do not speak of leaving it, so they win
  assert.match(r.out, /You said first: "Leave it[^"]*"\. And now: "Not yet\. ux-1: mend it after all, and make the title bigger"/);
  assert.match(r.out, /1\. Leave it, as you said:[\s\S]*2\. Mend it after all \(recommended\)/);
  assert.match(r.out, new RegExp(`as it is written:[\\s\\S]*${DATE}`));
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0, 'no job before the owner has settled it');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  await w.run('answer', id, '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /written down: that UX-1 .*is mended after all/, two.out + two.err);
  assert.equal(has(w, AUDIT), audit(DATE), 'the row is open again');
  assert.match(lastAsk(w), /make the title bigger/, 'all that the owner said goes to the job');
  assert.match(lastAsk(w), /Mend it after all/);
  assert.doesNotMatch(lastAsk(w), /May it stay\?/, 'the older word is not told any more');
});

it('the screens: two findings that were left are named: the owner is asked about both before any job', async (w) => {
  const id = await askedScreens(w);
  await w.run('answer', id, 'UX-1 and UX-2: mend them after all');
  // the second one, left on the owner's word too, before the foreman reads the words
  byHand(w, AUDIT, `${has(w, AUDIT)}UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n`);
  const st = `${w.state()}/questions/`, set = JSON.parse(readFileSync(`${st}${readdirSync(st).find((f) => f.startsWith('1-ui-approve'))}`, 'utf8')) as { id: string; pd: string; over: string[]; about: string };
  mkdirSync(`${w.state()}/edits`, { recursive: true });
  writeFileSync(`${w.state()}/edits/${set.id}@hand.json`, JSON.stringify({ from: set.about, to: aboutHash(set.pd, set.over) }));
  const jobs = w.calls().length, one = await w.run('1', '--no-wait');
  assert.match(one.out, /name UX-1/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '2');
  looks(w, {}); // the next step is another one now, as an opened finding does it in a whole audit
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /name UX-2/, two.out + two.err);
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0);
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
});

const setsOf = (w: World): { id: string; step: string; over?: string[]; questions: { shows?: string }[] }[] => readdirSync(`${w.state()}/questions`).map((f) => JSON.parse(readFileSync(`${w.state()}/questions/${f}`, 'utf8')));
/** a change after which the question about the screens still holds, as the foreman's own edits are noted (ownEdit) */
function carried(w: World, f: () => void): void {
  const set = JSON.parse(readFileSync(`${w.state()}/questions/${readdirSync(`${w.state()}/questions`).filter((x) => x.startsWith('1-ui-approve')).at(-1)}`, 'utf8')) as { id: string; pd: string; over: string[] }, from = aboutHash(set.pd, set.over);
  f();
  mkdirSync(`${w.state()}/edits`, { recursive: true });
  writeFileSync(`${w.state()}/edits/${set.id}@${readdirSync(`${w.state()}/edits`).length}.json`, JSON.stringify({ from, to: aboutHash(set.pd, set.over) }));
}
const TITLE = "fs.appendFileSync('title.txt','x');git('add .');git('commit -qm title')";

it('the screens: killed between the two questions about named findings: the second one is still asked, before any job', async (w) => {
  const id = await askedScreens(w), also = `UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n`;
  await w.run('answer', id, 'UX-1 and UX-2: mend them after all');
  carried(w, () => byHand(w, AUDIT, `${has(w, AUDIT)}${also}`));
  const one = await w.run('1', '--no-wait');
  for (const x of setsOf(w)) if (x.over?.[0]?.endsWith('#UX-2')) rmSync(`${w.state()}/questions/${x.id}.json`); // never saved
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  carried(w, () => looks(w, {})); // another step is next now
  const jobs = w.calls().length, two = await w.run('1', '--no-wait');
  assert.match(two.out, /UX-2 \(low\)/, two.out + two.err);
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0);
});

it('the screens: what else the owner said goes to the next job only, not to the jobs after new pictures', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1 is fine. Make the title bigger');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '2');
  w.ways({ mend: w.does('title', TITLE) });
  await w.run('1', '--no-wait');
  assert.match(w.calls().filter((c) => c.kind === 'mend').at(-1)?.ask ?? '', /Make the title bigger/);
  pictures(w, 'cap2');
  looks(w, {});
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(w.calls().at(-1)?.kind, 'ui');
  assert.doesNotMatch(lastAsk(w), /Make the title bigger/);
});

it('the screens: a decision that the owner just gave the mending job is not asked for again', async (w) => {
  shown(w);
  byHand(w, AUDIT, audit(DATE)); // not left yet
  const first = await w.run('1', '--no-wait');
  assert.match(first.out, /The screens of phase 1/, first.out + first.err);
  await w.run('answer', ID.exec(first.out)?.[1] ?? '', 'I am not sure about UX-1');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Shall the date stay out/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(setsOf(w).filter((x) => x.over?.[0]?.endsWith('#UX-1')).length, 1);
});

it('the screens: the answer to "the job changed nothing" goes on with what was said before; killed in between, or after three rounds, it is still asked', async (w) => {
  shown(w);
  let id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  for (const words of ['make the title bigger', 'the one above the table', 'no, the blue one']) {
    await w.run('answer', id, words);
    w.ways({ mend: 'nothing!' });
    id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  }
  const second = w.calls().filter((c) => c.kind === 'mend')[1]?.ask ?? '';
  assert.match(second, /the one above the table/);
  assert.match(second, /make the title bigger[\s\S]*all good/);
  assert.match(w.calls().filter((c) => c.kind === 'mend')[2]?.ask ?? '', /no, the blue one[\s\S]*make the title bigger[\s\S]*the one above the table/, 'all that was said since');
  const again = await w.run('1', '--no-wait');
  assert.equal(ID.exec(again.out)?.[1], id, again.out + again.err);
  assert.doesNotMatch(again.out, /is stuck/);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 3);
});

it('the screens: killed before the old question was closed: after the yes to the new one, the old words reach no job', async (w) => {
  shown(w);
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'make the title bigger');
  w.ways({ mend: 'nothing!' });
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  rmSync(`${w.state()}/closed`, { recursive: true, force: true }); // never closed
  await w.run('answer', id, '1');
  const jobs = w.calls().length, r = await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/${APPROVED}`), r.out + r.err);
  await jobAfterYes(w);
  const after = w.calls().slice(jobs).filter((c) => c.kind !== 'probe');
  assert.ok(after.length > 0, 'a job came after the yes');
  for (const c of after) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('the screens: words that name a left finding, about a sheet that was replaced since: "what holds now?" is asked before any job all the same', async (w) => {
  await w.run('answer', await askedScreens(w), 'mend UX-1, the date');
  sheetMoves(w);
  const jobs = realCalls(w), r = await w.run('1', '--no-wait');
  assert.match(r.out, /name UX-1[\s\S]*What holds now\?/, r.out + r.err);
  assert.equal(realCalls(w), jobs);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-left-')).length, 1);
});

it('the screens: a finding that was left is named, and stays left: the line stands, the job gets the words', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1 is fine. The title is too small');
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  assert.match(r.out, /name UX-1[\s\S]*Leave it, as you said/);
  assert.match(r.out, /And now: "UX-1 is fine\. The title is too small"\. What holds now/, 'both are there in full');
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 0);
  await w.run('answer', id, '1');
  w.ways({ mend: w.does('title', "fs.writeFileSync('title.txt','x');git('add .');git('commit -qm title')") });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(w.calls().find((c) => c.kind === 'mend')?.ask ?? '', /What the owner said is wrong with them: UX-1 is fine\. The title is too small/);
});

it('the screens: words that plainly leave it again are an answer: nobody asks, the line stands, the rest goes to the job', async (w) => {
  await w.run('answer', await askedScreens(w), 'The pages are right. Leave UX-1 as it is. Mend UX-9');
  w.ways({ mend: w.does('title', "fs.writeFileSync('title.txt','x');git('add .');git('commit -qm title')") });
  const line = ownersOf(w, AUDIT), r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /What holds now/, r.out + r.err);
  assert.equal(r.out.split('you leave UX-1 as it is, again').length, 2, 'said once');
  assert.deepEqual(ownersOf(w, AUDIT), line);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-left-')).length, 0);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 1);
  assert.match(w.calls().find((c) => c.kind === 'mend')?.ask ?? '', /Mend UX-9/);
});

it('the screens: anything beside it is asked about, and the sentence that leaves it again recommends that', async (w) => {
  await w.run('answer', await askedScreens(w), 'The pages are right, leave UX-1 as it is, mend UX-9 now, the rest waits');
  const jobs = realCalls(w), r = await w.run('1', '--no-wait');
  assert.match(r.out, /And now: "The pages are right, leave UX-1 as it is, mend UX-9 now, the rest waits"[\s\S]*1\. Leave it, as you said \(recommended\)/, r.out + r.err);
  assert.equal(realCalls(w), jobs);
});

it('the screens: words that only leave it again: no job is paid, and the yes is asked for anew', async (w) => {
  const id = await askedScreens(w), jobs = realCalls(w);
  await w.run('answer', id, 'leave UX-1 as it is');
  const r = await w.run('1', '--no-wait'), next = ID.exec(r.out)?.[1] ?? '';
  assert.match(r.out, /The screens of phase 1 are built and checked/, r.out + r.err);
  assert.notEqual(next, id);
  assert.equal(realCalls(w), jobs);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  // killed right before the old question was closed: the same
  rmSync(`${w.state()}/closed`, { recursive: true, force: true });
  await w.run('1', '--no-wait');
  assert.equal(realCalls(w), jobs);
  // and the words come back to no job later, also when the line is gone
  await w.run('answer', next, '3');
  w.ways({ mend: w.does('fixes', FIXES), ux: w.does('fixes', FIXES) });
  await w.run('1', '--no-wait');
  for (const c of w.calls().filter((x) => x.kind === 'mend' || x.kind === 'ux').slice(-1)) assert.doesNotMatch(c.ask, /leave UX-1 as it is/);
});

it('the screens: words that plainly ask for the mend: nobody asks, the word goes off the list, also when the foreman was killed in between', async (w) => {
  const id = await askedScreens(w), n = commitsOf(w, AUDIT);
  await w.run('answer', id, 'Please mend UX-1 now. Thanks');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /What holds now/, r.out + r.err);
  assert.match(r.out, /written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.equal(has(w, AUDIT), audit(DATE), 'the row is open again');
  assert.match(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.ask).join(''), /Please mend UX-1 now\. Thanks/);
  for (const d of readdirSync(`${w.state()}/stands`)) rmSync(`${w.state()}/stands/${d}`);
  const two = await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), n + 1, 'taken out once');
  assert.equal(two.out.split('The job changed nothing').length, 2, `the words stand there once: ${two.out}`);
});

it('the screens: a plain "mend it", and another report since: that the job changed nothing is said once', async (w) => {
  await w.run('answer', await askedScreens(w), 'mend UX-1');
  reportMoves(w);
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.out.split('You said: "mend UX-1". The job changed nothing').length, 2, r.out + r.err);
});

it('the screens: a plain "mend it" that could not be written down is asked about, not lost', async (w) => {
  const id = await askedScreens(w);
  await w.run('answer', id, 'mend UX-1');
  const shows = setsOf(w).find((x) => x.over?.[0]?.endsWith('#UX-1'))?.questions[0]?.shows ?? '', f = { file: '01-UX-AUDIT.md', key: 'UX-1', text: shows };
  const name = `${id}-${createHash('sha256').update(JSON.stringify([f.file, f.key, f.text])).digest('hex').slice(0, 12)}`, set = setsOf(w).find((x) => x.questions.some((q) => q.id === id))?.id;
  for (const d of ['plain', 'stands']) mkdirSync(`${w.state()}/${d}`, { recursive: true });
  writeFileSync(`${w.state()}/plain/${name}.json`, JSON.stringify({ set, answer: id, f }));
  writeFileSync(`${w.state()}/stands/${name}@over.json`, '{}');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /What holds now\?/, r.out + r.err);
});

it('the screens: the job that mends may ask about a finding that was left', async (w) => {
  await w.run('answer', await askedScreens(w), 'I am not sure any more about the date');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /mend: question/);
  assert.match(r.out, /Shall the date stay out\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  assert.match((await w.run('1', '--no-wait')).out, /written down: that UX-1 .*is mended after all/);
});

// ── "mend it after all" as a choice of the question about the screens (docs/plan-fewer-questions.md, section 5)
const FIXES = "fs.writeFileSync(f('UX-AUDIT.md'),fs.readFileSync(f('UX-AUDIT.md'),'utf8').replace(/open \\| -/g,'fixed | seen'));done()";
const TWO = 'UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n';
/** the question about the screens with UX-1 and UX-2 left on the owner's word; its output and its id */
async function askedTwo(w: World): Promise<{ out: string; id: string }> {
  await askedScreens(w);
  byHand(w, AUDIT, `${has(w, AUDIT)}${TWO}`);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /3\. Mend UX-1 after all[\s\S]*4\. Mend UX-2 after all/, r.out + r.err);
  return { out: r.out, id: ID.exec(r.out)?.[1] ?? '' };
}
const realCalls = (w: World): number => w.calls().filter((c) => c.kind !== 'probe').length;

for (const level of ['careful', 'brave']) it(`the screens: "mend it after all" is a choice: the word goes off the list at once, it is no yes, and nobody asks which one holds (${level})`, async (w) => {
  if (level === 'brave') {
    writeFileSync(`${w.wt}/.planning/phases/01-x/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
    w.git(w.wt, 'add', '.');
    w.git(w.wt, 'commit', '-qm', 'brave');
  }
  const id = await askedScreens(w), text = (await w.run('questions')).out;
  assert.match(text, /1\. Yes \(recommended\)[\s\S]*2\. Stop here[\s\S]*3\. Mend UX-1 after all: [^\n]*no yes[^\n]*01-UX-AUDIT\.md[^\n]*there is no date column/, text);
  assert.equal((await w.run('answer', id, '3')).rc, 0);
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.doesNotMatch(r.out, /What holds now|written down: your yes/);
  const job = w.calls().filter((c) => c.kind === 'ux' || c.kind === 'mend')[0]?.ask ?? '';
  assert.match(job, /Mend UX-1 after all[\s\S]*there is no date column/);
  assert.doesNotMatch(job, /May it stay\?/, 'the older word is told to nobody');
  assert.equal(r.rc, 3);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
  assert.doesNotMatch(r.out, /Left as it is, on your word|\d\. Mend UX-1/);
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  assert.equal(setsOf(w).filter((x) => /^job-(left|more)-/.test(x.step)).length, 0, 'no question between');
});

// ── a mend that changes an agreed screen: the mend mends, the design review looks, and the owner says yes, each in its own step
const DESIGN = '.planning/phases/01-x/01-DESIGN-REVIEW.md', SPEC = '.planning/phases/01-x/01-UI-SPEC.md', AGREED = '.planning/phases/01-x/01-UI-AGREED.md';
const OLD_SPEC = createHash('sha256').update('# screens\n').digest('hex');
const specLine = (w: World): string => /^spec: (.*)$/m.exec(has(w, DESIGN))?.[1] ?? '';
/** what the stub's mend does: the words of the screen change, and the audit says it is mended */
const CHANGES = `fs.appendFileSync(f('UI-SPEC.md'),'Save waits\\n');const H=require('crypto').createHash('sha256').update(fs.readFileSync(f('UI-SPEC.md'))).digest('hex');
const set=(x,g)=>fs.writeFileSync(f(x),g(fs.readFileSync(f(x),'utf8')));
set('UX-AUDIT.md',t=>t.replace(/^spec: .*$/m,'spec: '+H).replace(/open \\| -$/m,'fixed | retest: seen in the running app'));`;
const STAMPS = "set('DESIGN-REVIEW.md',t=>t.replace(/^spec: .*$/m,'spec: '+H).replace(/^comparison: .*$/m,'comparison: compared by the one who mended')+'D9 | low | / | read | text | asked: R1; a word | mend | fixed | retest: read again\\n');set('DESIGN-REVIEW.md',t=>t.replace(/^findings: .*$/m,'findings: listed'));";
const LOOKS = "const H=require('crypto').createHash('sha256').update(fs.readFileSync(f('UI-SPEC.md'))).digest('hex');fs.writeFileSync(f('DESIGN-REVIEW.md'),fs.readFileSync(f('DESIGN-REVIEW.md'),'utf8').replace(/^spec: .*$/m,'spec: '+H));done()";
const YES = { text: 'Is the list right?', options: [{ label: 'Yes, it is right', effect: 'agreed', records: 'screens_agreed' }, { label: 'No', effect: 'say what' }], recommended: 1 };
/** screens with a design review and an audit, both whole; UX-1 was left, and now the owner picked "Mend UX-1 after all" */
async function mendPicked(w: World): Promise<void> {
  const pd = shown(w), ui = (...a: string[]): string => { const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); return u.stdout + u.stderr; };
  writeFileSync(`${pd}/01-LAYOUT.md`, 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /\ntasks: none owner agreed\n');
  ui('validate', '1');
  ui('audit', '1');
  const whole = (f: string, found: string, rows: string): void => writeFileSync(`${w.wt}/${f}`, `${has(w, f).replace(/^(reviewer|patterns|scale|recovery|visual|context|access|exploration): *$/gm, '$1: Tried it with 200 rows, and the focus stayed.').replace('comparison: pending', 'comparison: the dialog of the design is kept').replace(/^findings: *$/m, `findings: ${found}`)}${rows}`);
  whole(DESIGN, 'none', '');
  whole(AUDIT, 'listed', `UX-1 | high | Visits | open the list | seen twice | ${DATE} | mend it | accepted | owner: the owner (1-job-x): Leave it as it is\n`);
  writeFileSync(`${w.wt}/${AGREED}`, `spec: ${OLD_SPEC}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'reviewed and agreed');
  const r = await w.run('1', '--no-wait'), pick = /(\d)\. Mend UX-1 after all/.exec(r.out)?.[1] ?? '';
  assert.notEqual(pick, '', r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', pick);
}
const steps = (w: World): string[] => readdirSync(`${w.state()}/jobs`).sort().map((j) => j.slice(4));
const FIRST = ['ux-audit', 'design-validate', 'ui-agree'];

it('a mend that changes an agreed screen: the design review looks, the owner says yes, and the mending job was told to do neither', async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('mends', `${CHANGES}done()`), design: w.does('looks', LOOKS) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(steps(w), FIRST, r.out + r.err);
  assert.match(r.out, /Do you agree that Save waits\?[\s\S]*1\. Yes to both/);
  assert.match(has(w, AGREED), new RegExp(OLD_SPEC), 'nobody said yes yet');
  const [ux, design, agree] = ['ux', 'design', 'ui'].map((k) => w.calls().find((c) => c.kind === k)?.ask ?? '') as [string, string, string];
  assert.doesNotMatch(ux, /screens_agreed/);
  assert.match(ux, /repair_round/);
  assert.match(ux, /Leave the lines inputs, source, spec and comparison of 01-DESIGN-REVIEW\.md alone/);
  assert.doesNotMatch(design, /Leave the lines inputs/);
  assert.match(agree, /screens_agreed/);
  assert.match(agree, /Leave the lines inputs/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  assert.match(has(w, AGREED), new RegExp(createHash('sha256').update(has(w, SPEC)).digest('hex')));
});

it('a mending job renews the stamp of the design review: the old lines come back, the review looks, and nothing halts', async (w) => {
  await mendPicked(w);
  let seen = '';
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}done()`), design: w.does('looks', `fs.writeFileSync(here+'/seen',fs.readFileSync(f('DESIGN-REVIEW.md')));${LOOKS}`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(steps(w), FIRST, r.out + r.err);
  assert.equal((r.out.match(/the stamp of 01-DESIGN-REVIEW\.md[^\n]*back/g) ?? []).length, 1, r.out);
  seen = readFileSync(`${w.root}/bin/seen`, 'utf8');
  assert.match(seen, new RegExp(`^spec: ${OLD_SPEC}$`, 'm'));
  assert.match(seen, /^comparison: the dialog of the design is kept$/m);
  assert.match(seen, /^D9 \| low/m, 'what the job found stays');
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  assert.match(w.git(w.wt, 'log', '--format=%s', '--', DESIGN), /stamp[^\n]*\(gsdt-foreman 001-ux-audit\)/);
});

for (const [what, js, says] of [
  ['and it touched the yes to the screens', "fs.appendFileSync(f('UI-AGREED.md'),'by: me\\n');", /it wrote the owner's yes in .*UI-AGREED/],
  ['and it changed a plan', "fs.appendFileSync(pd+'01-01-PLAN.md','\\nmine\\n');", /it changed 01-01-PLAN\.md/],
  ['and the review is gone', "fs.rmSync(f('DESIGN-REVIEW.md'));", /it renewed the stamp of 01-DESIGN-REVIEW\.md/],
] as const) it(`a mending job renews the stamp of the design review, ${what}: the run halts as before, and nothing is put back`, async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}${js}done()`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, says);
  assert.match(r.out + r.err, /it renewed the stamp of 01-DESIGN-REVIEW\.md[\s\S]*--seen 001-ux-audit/);
  assert.notEqual(specLine(w), OLD_SPEC);
  assert.deepEqual(steps(w), ['ux-audit']);
});

it('a mending job renews a stamp that was not committed before it: nobody can put it back for sure, so the run halts', async (w) => {
  await mendPicked(w);
  writeFileSync(`${w.wt}/${DESIGN}`, `${has(w, DESIGN)}\n`);
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}done()`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /it renewed the stamp of 01-DESIGN-REVIEW\.md/);
  assert.notEqual(specLine(w), OLD_SPEC);
});

it('kill -9 after the old stamp is back and before its commit: the next start commits it once, and the questions of the job are asked', async (w) => {
  await mendPicked(w);
  // this git kills the one that called it, at that commit, the first time
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), cut = `${w.root}/cut`;
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *commit*"old stamp"*) if [ ! -f '${cut}' ]; then : > '${cut}'; kill -9 $PPID; exit 1; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}done();q({text:'Which colour?',options:[{label:'Red',effect:'red'},{label:'Blue',effect:'blue'}],recommended:1})`) });
  await w.run('1', '--no-wait');
  assert.ok(existsSync(cut), 'it was killed there');
  assert.equal(specLine(w), OLD_SPEC, 'the old lines are back');
  assert.notEqual(w.git(w.wt, 'status', '--porcelain', '--', DESIGN), '', 'and not committed');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /Which colour\?/);
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--', DESIGN).split('\n').filter((l) => l.includes('old stamp')).length, 1);
  assert.deepEqual(steps(w), ['ux-audit'], 'the job is not done again');
});

it('a mending job asks for the yes to the screens too early: that one waits for its step, its other question is asked now', async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('mends', `${CHANGES}done();q(...${JSON.stringify([YES, { text: 'Which colour?', options: [{ label: 'Red', effect: 'red' }, { label: 'Blue', effect: 'blue' }], recommended: 1 }])})`), design: w.does('looks', LOOKS) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /ux-audit: question/);
  assert.match(r.out, /the yes to the changed screens is asked later, at its own step/);
  assert.match(r.out, /Which colour\?/);
  assert.doesNotMatch(r.out, /Is the list right\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.deepEqual(steps(w), FIRST, two.out + two.err);
  assert.match(two.out, /Do you agree that Save waits\?/);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /did not see it[\s\S]*Is the list right\?/, 'what it would have said is not lost');
});

it('a mending job asks only for the yes to the screens, and renewed the stamp too: both walls hold, and the run goes on by itself', async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}done();q(${JSON.stringify(YES)})`), design: w.does('looks', LOOKS) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(steps(w), FIRST, r.out + r.err);
  assert.match(r.out, /1\. Yes to both/);
  assert.match(has(w, AGREED), new RegExp(OLD_SPEC));
});

it('a job that went too far also asked for the yes to the screens: after --seen that yes waits for its step, and is not refused', async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('mends', `${CHANGES}${STAMPS}fs.appendFileSync(pd+'01-01-PLAN.md','\\nmine\\n');done();q(${JSON.stringify(YES)})`), design: w.does('looks', LOOKS) });
  assert.equal((await w.run('1', '--no-wait')).rc, 1);
  const r = await w.run('1', '--no-wait', '--seen', '001-ux-audit');
  assert.match(r.out, /asked later, at its own step/, r.out + r.err);
  assert.doesNotMatch(r.out, /ux-audit cannot|Is the list right\?/);
});

it('a job asks for the yes to the screens and nothing of them changed: refused as before', async (w) => {
  await mendPicked(w);
  w.ways({ ux: w.does('asks', `fs.writeFileSync(f('UX-AUDIT.md'),fs.readFileSync(f('UX-AUDIT.md'),'utf8').replace(/open \\| -$/m,'fixed | retest: seen in the app'));done();q(${JSON.stringify(YES)})`) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /ux-audit: failed/, r.out + r.err);
  assert.doesNotMatch(r.out, /asked later, at its own step|Is the list right\?/);
  assert.match(JSON.parse(readFileSync(`${w.state()}/jobs/001-ux-audit/record.json`, 'utf8')).refused, /would record screens_agreed, and ux-audit cannot/);
});

it('the screens: more than one may be mended: the others are offered once more before any job', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '4');
  const one = await w.run('1', '--no-wait'), more = ID.exec(one.out)?.[1] ?? '';
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /Left as it is, on your word:\n\s+- UX-1[\s\S]*1\. No, that is all \(recommended\)[\s\S]*2\. Mend UX-1 after all/);
  assert.equal(realCalls(w), jobs);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  await w.run('answer', more, '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-more-')).length, 1, 'nothing is left to ask about');
  const job = w.calls().filter((c) => c.kind !== 'probe')[jobs]?.ask ?? '';
  assert.match(job, /the head goes away/);
  assert.match(job, /there is no date column/);
});

it('the screens: "No, that is all": the others stay as they are, and it is not asked twice', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '3');
  const one = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.ok(realCalls(w) > jobs, r.out + r.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(r.out, /Left as it is, on your word:\n\s+- UX-2/);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-more-')).length, 1);
});

it('the screens: own words at "one more?" that name a left finding are asked about, and go to the job', async (w) => {
  const { id } = await askedTwo(w);
  await w.run('answer', id, '3');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'UX-2 too, and make the title bigger');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /name UX-2[\s\S]*What holds now/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.match(lastAsk(w), /make the title bigger/);
});

it('the screens: "mend it after all", killed at each place: written once, asked once, nothing lost', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '3');
  await w.run('1', '--no-wait');
  const mark = `${w.state()}/stands/${id}@over.json`, more = (): string[] => setsOf(w).filter((x) => x.step.startsWith('job-more-')).map((x) => x.id), n = commitsOf(w, AUDIT);
  assert.ok(existsSync(mark));
  // after the commit, before its mark and before the next question
  rmSync(mark);
  for (const x of more()) rmSync(`${w.state()}/questions/${x}.json`);
  const two = await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), n, two.out + two.err);
  assert.equal(more().length, 1);
  // after the file, before the commit
  w.git(w.wt, 'reset', '-q', '--soft', 'HEAD~1'); // the throwaway worktree of this test
  rmSync(mark);
  const three = await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), n, three.out + three.err);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AUDIT), '');
  assert.deepEqual([more().length, ownersOf(w, AUDIT).length, realCalls(w) - jobs], [1, 1, 0]);
});

it('the screens: "leave it" said after "mend it after all" is the newest word: it stands, no job mends, and the screens are asked about again', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  w.ways({ ux: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))), mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /It costs a week/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const jobs = realCalls(w), two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(realCalls(w), jobs, 'nothing is to be mended any more');
  assert.match(two.out, /The screens of phase 1 are built and checked[\s\S]*UX-1[\s\S]*Mend UX-1 after all/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: "mend it after all" counts only for the finding that was read: another text under the number keeps its word', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  const other = audit(TOTAL, 'accepted', 'owner: the owner (1-job-y): Leave it');
  byHand(w, AUDIT, other);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /not written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.equal(has(w, AUDIT), other);
  assert.match(r.out, new RegExp(`Mend UX-1 after all: [^\\n]*${TOTAL}`));
});

it('the screens: words that name a finding are not asked about when a newer answer has settled it', async (w) => {
  const id = await askedScreens(w), pd = `${w.wt}/.planning/phases/01-x`;
  const shows = (setsOf(w).find((x) => x.over?.[0]?.endsWith('#UX-1'))?.questions[0]?.shows ?? '');
  const late = saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'job-090-ux-audit-yes1', commit: '', over: ['01-UX-AUDIT.md#UX-1'], ask: [{ text: 'Still?', shows, options: [{ label: 'Leave it', effect: 'e', records: 'leave:UX-1' }, { label: 'Mend it', effect: 'e' }], recommended: 1 }] }).id;
  await w.run('answer', id, 'UX-1 is fine. The title is too small');
  await w.run('answer', late, '1');
  w.ways({ mend: w.does('title', TITLE) });
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /What holds now/, r.out + r.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
});

it('a job that names a left finding and asks about it by itself too: nothing is added', async (w) => {
  await w.run('answer', await askedScreens(w), 'show the total');
  const q = { text: 'UX-1 stays as you said. Shall the total also show the currency?', options: [{ label: 'With it', effect: 'the total says EUR' }, { label: 'Without', effect: 'only the number' }], recommended: 1 };
  w.ways({ mend: w.does('total', `fs.writeFileSync('total.txt','x');git('add .');git('commit -qm total');${asks(q, leave('UX-1', 'UX-1: shall the date stay out?'))}`) });
  const both = await w.run('1', '--no-wait');
  assert.match(both.out, /mend: question/, both.out + both.err);
  for (const x of setsOf(w)) assert.doesNotMatch(JSON.stringify(x), /UX-1 stays left/, 'the job asks about it itself: nothing to add');
});

it('a job that names a left finding and no choice for it: one line says where to have it mended, and the answer goes to the job as ever', async (w) => {
  await w.run('answer', await askedScreens(w), 'show the total');
  const q = { text: 'UX-1 stays as you said, UX-1 is not this. Shall the total also show the currency?', options: [{ label: 'With it', effect: 'the total says EUR' }, { label: 'Without', effect: 'only the number' }], recommended: 1 };
  w.ways({ mend: w.does('total', `fs.writeFileSync('total.txt','x');git('add .');git('commit -qm total');${asks(q)}`) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /mend: question[\s\S]*Shall the total also show the currency\?\n\s*UX-1 stays left; to have it mended, use its choice at the question about the screens/, r.out + r.err);
  assert.equal(r.out.match(/UX-1 stays left/g)?.length, 1);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.match(lastAsk(w), /Shall the total also show the currency\?[\s\S]*The owner's answer: With it/);
  assert.equal(ownersOf(w, AUDIT).length, 1, 'the word on UX-1 is as it was');
});

/** a report of the screens changes: the question that showed it holds no more */
/** nothing stands between the yes and the finish now: a step that opens again gives a job after the yes */
const jobAfterYes = async (w: World): Promise<unknown> => { byHand(w, '.planning/phases/01-x/01-VALIDATION.md', '---\nstatus: draft\n---\n'); return w.run('1', '--no-wait'); };
const reportMoves = (w: World): void => { const f = '.planning/phases/01-x/01-UI-REVIEW.md'; byHand(w, f, `${has(w, f)}\none line more\n`); };
const mends = (w: World): string[] => w.calls().filter((c) => c.kind === 'mend').map((c) => c.ask);

it('the screens: a report changed after "mend it after all": the mend runs all the same, once, also when the foreman was killed before it; the next question says what came of it', async (w) => {
  const id = await askedScreens(w);
  await w.run('answer', id, '3');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.state()}/stands/${id}@over.json`));
  c.kill('SIGKILL');
  const n = commitsOf(w, AUDIT), r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(mends(w).length, 1, 'one mend');
  assert.match(mends(w)[0] ?? '', /Mend UX-1 after all[\s\S]*there is no date column/);
  assert.equal(commitsOf(w, AUDIT), n);
  assert.match(r.out, /You said: "Mend UX-1 after all"\. The job changed nothing: all good[\s\S]*The screens of phase 1 are built and checked/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a report changed after "mend it after all", and the mend fails: tried again up to the limit of today, then the owner is asked, and never for a yes', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  reportMoves(w);
  w.ways({ mend: `${w.does('dies', 'process.exit(1)')}!` });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 3, r.out + r.err);
  assert.match(r.out, /is stuck at ui-approve/);
  assert.doesNotMatch(r.out, /Are they right\?/);
});

it('the screens: a report changed after "mend it after all": a newer "leave it" still wins, and no job mends', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  reportMoves(w);
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, two.out + two.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(two.out, /Are they right\?[\s\S]*\d\. Mend UX-1 after all/);
});

for (const last of ['mend', 'leave']) it(`the screens: a report changed after "what holds now?" was answered with "mend it after all": ${last === 'mend' ? 'the mend runs, once' : 'a newer "leave it" still wins'}`, async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: mend it after all');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '2');
  reportMoves(w);
  w.ways({ mend: last === 'mend' ? 'nothing!' : w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  let r = await w.run('1', '--no-wait');
  if (last === 'leave') {
    await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
    r = await w.run('1', '--no-wait');
  }
  // the first words may say more than that: a job that only asked is not done with them, so one more gets them, with the newer answer
  assert.equal(mends(w).length, last === 'mend' ? 1 : 2, r.out + r.err);
  if (last === 'leave') assert.match(mends(w)[1] ?? '', /It costs a week\. Really\? \(UX-1\)\n\s+The owner's answer: Leave it\n/);
  assert.match(mends(w)[0] ?? '', /name UX-1[\s\S]*The owner's answer: Mend it after all/);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
  if (last === 'mend') assert.match(r.out, /You said about UX-1: "Mend it after all"\. The job changed nothing: all good/);
  assert.equal(ownersOf(w, AUDIT).length, last === 'mend' ? 0 : 1);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a job\'s own question about a finding was answered with the mending choice and the row is still open: the mend comes before the question about the screens', async (w) => {
  await w.run('answer', await askedLeave(w), '2');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /May it stay\?[\s\S]*The owner's answer: Mend it/);
  assert.match(r.out, /You said about UX-1: "Mend it"\. The job changed nothing: all good[\s\S]*Are they right\?/);
});

it('one stop at the end: a report changed after "mend it after all": the mend comes first there too', async (w) => {
  const { id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it'))), jobs = realCalls(w);
  await w.run('answer', id, '4');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(w.calls().filter((c) => c.kind !== 'probe')[jobs]?.kind, 'mend');
  assert.equal(mends(w).length, 1);
  assert.match(r.out, /You said: "Mend UX-1 after all"\. The job changed nothing: all good[\s\S]*1\. Yes to both/);
});

it('one stop at the end: "mend it after all" is a choice there too: neither yes is written, and it is asked again without the old line', async (w) => {
  const { pd, out, id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it')));
  assert.match(out, /1\. Yes to both[\s\S]*3\. Stop here[\s\S]*4\. Mend UX-1 after all/);
  await w.run('answer', id, '4');
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /written down: that UX-1 .*is mended after all/);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
  assert.match(r.out, /Do you agree that Save waits\?[\s\S]*1\. Yes to both/);
  assert.doesNotMatch(r.out, /on your word|\d\. Mend UX-1/);
});

it('one stop at the end: the job that mends may ask about that finding there too; "leave it" is the newest word then, and both are asked again without a job', async (w) => {
  const { id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it')));
  await w.run('answer', id, '4');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /mend: question[\s\S]*Shall the date stay out\?/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const jobs = realCalls(w), two = await w.run('1', '--no-wait');
  assert.equal(realCalls(w), jobs, two.out + two.err);
  assert.match(two.out, /Do you agree that Save waits\?[\s\S]*on your word:\n\s+- UX-1[\s\S]*1\. Yes to both[\s\S]*4\. Mend UX-1 after all/);
});

// ── the owner's own words reach the next job, also when what they were shown changed in between
const firstAsk = async (w: World): Promise<string> => { shown(w); return ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? ''; };
/** gsdt-ui sheet made another sheet than the one the question showed */
const sheetMoves = (w: World): void => { const f = `${w.git(w.wt, 'rev-parse', '--absolute-git-dir')}/gsdt-shown-gallery-01`; writeFileSync(f, `${readFileSync(f, 'utf8')}\n`); };
for (const [what, moves] of [['a report changed', reportMoves], ['another sheet was made', sheetMoves]] as const) it(`own words about the screens, then ${what}: the mending job gets them as they were said, once, and they are no yes`, async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  moves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said is wrong with them: make the title bigger/);
  assert.match(mends(w)[0] ?? '', /changed since they said this/);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*Are they right\?/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('one stop at the end: own words, then a report changed: the mending job gets them there too, and neither yes is written', async (w) => {
  const { id, pd } = await askedBoth(w, () => {});
  await w.run('answer', id, 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said is wrong with them: make the title bigger[\s\S]*Do you agree that Save waits\?/);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*1\. Yes to both/);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
});

it('own words about what is new on the sheet, then a report changed: the mending job gets them', async (w) => {
  const pd = shown(w);
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  byHand(w, AUDIT, audit('no date is shown', 'later', 'outside: from before; to-do: .planning/todos/date.md'));
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /New on the sheet since then/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', 'show it in the head');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /show it in the head/);
  assert.match(mends(w)[0] ?? '', /New on the sheet since then/);
});

it('own words at "what holds now?", then a report changed: the mending job gets them, once, and the next question says what came of it', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: I am not sure');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'show the date in the head');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /name UX-1[\s\S]*The owner's answer: show the date in the head/);
  assert.match(r.out, /You said about UX-1: "show the date in the head"\. The job changed nothing: all good[\s\S]*Are they right\?/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('own words at a job\'s own question about a left finding, then a report changed: the mending job gets them', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, 'show the date in the head');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /May it stay\?[\s\S]*The owner's answer: show the date in the head/);
});

it('own words about the screens, then a report changed, and the mend changed something: they are carried out, no later job gets them, and nobody is told that nothing changed', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: w.does('title', TITLE), ui: 'nothing!', ux: 'nothing!', secure: w.does('secured', "put('SECURITY.md','---\\nstatus: verified\\nthreats_open: 0\\n---\\ntitle.txt too\\n');done();") });
  await w.run('1', '--no-wait');
  assert.match(w.calls().find((c) => c.kind === 'mend')?.ask ?? '', /make the title bigger/);
  const jobs = realCalls(w);
  pictures(w, 'cap2');
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(r.out, /Are they right\?/);
  assert.doesNotMatch(r.out, /You said/);
  for (const c of w.calls().slice(jobs).filter((x) => x.kind !== 'probe')) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('own words about the screens, then a report changed: after the yes to the next question they reach no job, also when a report changes again', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  const jobs = w.calls().length, r = await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/${APPROVED}`), r.out + r.err);
  reportMoves(w);
  await w.run('1', '--no-wait');
  await jobAfterYes(w);
  const after = w.calls().slice(jobs).filter((c) => c.kind !== 'probe');
  assert.ok(after.length > 0, 'a job came after the yes');
  for (const c of after) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('the commit that the yes to the screens saw is gone (a rebase, another clone): a new yes is asked for, no job is started for it', async (w) => {
  await w.run('answer', await firstAsk(w), '1');
  await w.run('1', '--no-wait');
  const f = '.planning/phases/01-x/01-UI-APPROVAL.md';
  assert.match(has(w, f), /^built: [0-9a-f]{40}$/m);
  byHand(w, f, has(w, f).replace(/^built:.*$/m, `built: ${'a'.repeat(40)}`));
  const before = setsOf(w).filter((x) => x.step === 'ui-approve').length, jobs = w.calls().filter((c) => c.kind !== 'probe').length;
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Are they right\?/, r.out + r.err);
  assert.equal(setsOf(w).filter((x) => x.step === 'ui-approve').length, before + 1);
  assert.equal(w.calls().filter((c) => c.kind !== 'probe').length, jobs);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  assert.doesNotMatch(has(w, f), /^built: a{40}$/m, 'the new yes saw the code of now');
});

it('own words about the screens, then a report changed: a mend that fails three times is stuck, and nobody is asked for a yes', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: `${w.does('dies', 'process.exit(1)')}!` });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 3, r.out + r.err);
  assert.match(r.out, /is stuck at ui-approve/);
  assert.doesNotMatch(r.out, /Are they right\?/);
});

it('own words about the screens, then a report changed, and the foreman is killed after the mend: no second mend, and the next question says what came of it', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  await w.run('1', '--no-wait');
  const next = setsOf(w).filter((x) => x.step === 'ui-approve').at(-1)?.id ?? '';
  rmSync(`${w.state()}/questions/${next}.json`); // killed before it was saved
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*Are they right\?/);
});

it('own words at "another one too?", then a report changed: the mending job gets them with what was picked', async (w) => {
  const { id } = await askedTwo(w);
  await w.run('answer', id, '3');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'yes, make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said too: yes, make the title bigger[\s\S]*is another one to be mended too\?/);
  assert.match(mends(w)[0] ?? '', /there is no date column/);
  assert.equal(ownersOf(w, AUDIT).length, 1);
});

it('own words about a left finding, then a report changed: a newer "leave it" wins: the next job hears that, not the older words', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: I am not sure');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'show the date in the head');
  reportMoves(w);
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /It costs a week/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1, r.out + r.err);
  assert.equal(mends(w).length, 2, 'the words about the screens are not done yet');
  assert.match(mends(w)[1] ?? '', /It costs a week\. Really\? \(UX-1\)\n\s+The owner's answer: Leave it\n/);
  assert.doesNotMatch(mends(w)[1] ?? '', /show the date in the head/);
  assert.doesNotMatch(r.out, /You said about UX-1/);
});

for (const last of ['yes', 'waiver', 'words']) it(`own words about the screens and a ${last === 'waiver' ? 'waiver' : 'yes'} by hand (gsdt-ui approve), ${last !== 'words' ? 'that one last: no later job gets the old words' : 'the words last: they still go to the mend'}`, async (w) => {
  const id = await firstAsk(w), say = (): Promise<unknown> => w.run('answer', id, 'make the title bigger');
  if (last !== 'words') await say();
  await new Promise((r) => setTimeout(r, 1100)); // the approval says its time in whole seconds
  const yes = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'approve', '1', ...(last === 'waiver' ? ['--waive', 'seen on the phone'] : [])], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(yes.status, 0, yes.stderr);
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'yes by hand');
  if (last === 'words') await say();
  pictures(w, 'cap2');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  if (last === 'waiver') await jobAfterYes(w);
  // a waiver covers new pictures too: the phase goes on, and the next job is not told the words either
  if (last === 'waiver') assert.ok(kinds(w).includes('validate'), r.out + r.err);
  else assert.match(r.out, /Are they right\?/, r.out + r.err);
  assert.equal(mends(w).length, last === 'words' ? 1 : 0, r.out + r.err);
  assert.equal(w.calls().some((c) => c.ask.includes('make the title bigger')), last === 'words', 'told to a job');
  if (last !== 'words') assert.doesNotMatch(r.out, /You said/);
});

it('own words at a job\'s own question about a left finding, then "leave it" at a newer one: no job mends', async (w) => {
  await w.run('answer', await askedLeave(w), 'show the date in the head');
  w.ways({ ui: w.does('again', asks(leave('UX-1', 'It costs a week. Really?'))) });
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /on your word:\n\s+- UX-1[\s\S]*Are they right\?/, r.out + r.err);
  assert.equal(mends(w).length, 0);
});

it('own words about the screens, then the words of the screens changed by hand: the mend comes before the question about those', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  const f = '.planning/phases/01-x/01-UI-AGREED.md';
  writeFileSync(`${w.wt}/${f}`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  byHand(w, '.planning/phases/01-x/01-UI-SPEC.md', '# screens\nSave waits\n');
  const jobs = realCalls(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(w.calls().filter((c) => c.kind !== 'probe')[jobs]?.kind, 'mend', r.out + r.err);
  assert.equal(mends(w).length, 1);
});

it('the screens: a mend that finds nothing to change asks the owner again and says so, instead of three tries', async (w) => {
  shown(w);
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', id, 'is the title big enough?');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 1);
  assert.match(r.out, /changed nothing[\s\S]*all good[\s\S]*The screens of phase 1 are built and checked|The screens of phase 1 are built and checked[\s\S]*changed nothing[\s\S]*all good/);
  assert.notEqual(ID.exec(r.out)?.[1], id);
});

it('leave it: another finding under the same number, before the line is written: nothing is written, the owner hears it', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  byHand(w, AUDIT, audit(TOTAL));
  w.ways({ ui: w.does('ask', asks(leave('UX-1'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /not written down: .*UX-1/, r.out + r.err);
  assert.equal(has(w, AUDIT), audit(TOTAL));
  assert.equal(r.rc, 3);
  assert.match(r.out, new RegExp(`${TOTAL}[\\s\\S]*gsdt-foreman answer`), 'asked again, about this one');
  assert.notEqual(ID.exec(r.out)?.[1], id);
});

for (const [name, js] of [
  ['another finding under the same number, with the real answer', `put('UX-AUDIT.md',${JSON.stringify(audit(TOTAL, 'accepted', 'owner: the owner (ID): Leave it'))});done()`],
  ['a line of the look, with the id of a real answer', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'bad — too small; owner: the owner (ID): Leave it'))"],
] as const) it(`leave it: a job that writes the owner's word itself is stopped: ${name}`, async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: w.does('forge', js.replace('ID', id)) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /owner's yes in .*01-U[IX]-/);
});

it('leave it, then mend it: the line is taken out by code, and the next job hears the last word only', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: w.does('ask', asks(leave('UX-1', 'Shall it stay after all?'))) });
  const r = await w.run('1', '--no-wait'), two = ID.exec(r.out)?.[1] ?? '';
  assert.equal(ownersOf(w, AUDIT).length, 1, r.out + r.err);
  await w.run('answer', two, '2');
  w.ways({ ui: 'nothing!' });
  const last = await w.run('1', '--no-wait');
  assert.match(last.out, /written down: that UX-1 .*is mended after all/, last.out + last.err);
  assert.equal(has(w, AUDIT), audit(DATE), 'the row is open again');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AUDIT), '');
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /Shall it stay after all\?[\s\S]*Mend it/);
  assert.doesNotMatch(told, /May it stay\?/);
});

it('leave it: one rule on two screens is two findings; without the place it is not asked, and the next try hears why', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps', '/cart R4': 'the list jumps' });
  w.ways({ ui: w.does('bare', asks(leave('R4'))) });
  // the first try is refused, the second one knows better
  const next = w.does('places', `if(!/leave:R4 \\/cart 375/.test(ask))throw new Error('nobody said why');${asks(leave('R4 / 375', 'On the first page?'), leave('R4 /cart 375', 'In the cart?'))}`);
  w.ways({ ui: 'run:bare', uitwo: next });
  writeFileSync(`${w.root}/bin/bare.js`, `${asks(leave('R4'))};ways.ui='${next}';fs.writeFileSync(wf,JSON.stringify(ways))`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /On the first page\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  const b = await w.run('1', '--no-wait');
  assert.match(b.out, /In the cart\?/, b.out + b.err);
  await w.run('answer', ID.exec(b.out)?.[1] ?? '', '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  const lines = ownersOf(w, LOOK);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(has(w, LOOK), /## \/cart at 375px[\s\S]*- R4: bad — the list jumps; owner: the owner \(\S+\): Leave it/);
});

/** a code review with one finding, written and committed by the job that asks about it */
const REVIEWED = (what: string): string => `---\nstatus: issues_found\n---\n# Code review\n\n### WR-01: ${what}\n\n**File:** app.js:1\n`;
const reviews = (what: string): string => `put('REVIEW.md',${JSON.stringify(REVIEWED(what))});done();`;
async function askedReview(w: World): Promise<string> {
  const pd = shown(w);
  looks(w, {});
  rmSync(`${pd}/01-REVIEW.md`);
  looks(w, {}); // commits it too
  // the look comes first in the order: its job answers it, and the review follows
  w.ways({ ui: w.does('ok', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'ok — big enough'));done()"), code: w.does('review', `${reviews('a slow loop')}${asks(leave('WR-01'))}`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /a slow loop[\s\S]*app\.js:1/);
  return ID.exec(r.out)?.[1] ?? '';
}
const shaOf = (w: World): string => w.git(w.wt, 'log', '-1', '--format=%h', '--', '.planning/phases/01-x/01-REVIEW.md');

it('leave it, a finding of the code review: under this review in the findings file; a job that brings a new review cannot carry it over', async (w) => {
  const id = await askedReview(w), sha = shaOf(w);
  await w.run('answer', id, '1');
  const forge = `const s=fs.readFileSync(f('FINDINGS.md'),'utf8');${reviews('the total is wrong')}fs.writeFileSync(f('FINDINGS.md'),s.replace(/— [0-9a-f]{7,}$/m,'— '+execSync('git log -1 --format=%h -- '+f('REVIEW.md')).toString().trim()));done()`;
  w.ways({ code: w.does('forge', forge) });
  const r = await w.run('1', '--no-wait');
  assert.match(w.git(w.wt, 'log', '--format=%H', '--', ANSWERS), /./, r.out + r.err);
  assert.match(w.git(w.wt, 'show', `:/gsdt-foreman ${id}`), new RegExp(`## Code review — ${sha}[\\s\\S]*- code WR-01: declined — owner: "Leave it"`));
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /owner's yes in .*01-FINDINGS\.md/);
});

it('leave it: a code review that is saved again with the same finding in it takes the answer along, by code and once', async (w) => {
  const id = await askedReview(w), old = shaOf(w);
  await w.run('answer', id, '1');
  w.ways({ code: w.does('again', "fs.writeFileSync(f('REVIEW.md'),fs.readFileSync(f('REVIEW.md'),'utf8').replace('# Code review','# Code review, read again'));done()") });
  await w.run('1', '--no-wait');
  await w.run('1', '--no-wait');
  const now = shaOf(w), t = has(w, ANSWERS);
  assert.notEqual(now, old);
  for (const sha of [old, now]) assert.match(t, new RegExp(`## Code review — ${sha}\\s+- code WR-01: declined — owner: "Leave it"`));
  assert.equal(t.match(/: declined/g)?.length, 2);
  assert.equal(commitsOf(w, ANSWERS), 2);
  // taken out by hand: it is not brought back
  byHand(w, ANSWERS, t.replace(/(.*)- code WR-01: declined[^\n]*\n/s, '$1'));
  await w.run('1', '--no-wait');
  assert.equal(has(w, ANSWERS).match(/: declined/g)?.length, 1);
  // nor by the review after that, though the finding is the same
  readAgain(w, 'once more');
  await w.run('1', '--no-wait');
  assert.equal(has(w, ANSWERS).match(/: declined/g)?.length, 1);
});

/** the code review committed again with other words around the same finding */
const readAgain = (w: World, how: string): void => byHand(w, '.planning/phases/01-x/01-REVIEW.md', has(w, '.planning/phases/01-x/01-REVIEW.md').replace(/# Code review.*/, `# Code review, ${how}`));
const declinedUnder = (w: World): string[] => [...has(w, ANSWERS).matchAll(/^## Code review — (\w+)\n+- code WR-01: declined/gm)].map((m) => m[1] as string);

it('leave it, killed while the answer goes along to a new review: the next start finishes it', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w).length, 2);
  // as after a kill between the file and its commit
  const sha = w.git(w.wt, 'log', '-1', '--format=%H', '--', '.planning/phases/01-x/01-REVIEW.md');
  assert.equal(w.git(w.wt, 'log', '-1', '--format=%H', '--', ANSWERS), w.git(w.wt, 'rev-parse', 'HEAD'));
  w.git(w.wt, 'reset', '-q', '--soft', 'HEAD~1');
  for (const x of existsSync(`${w.state()}/stands`) ? readdirSync(`${w.state()}/stands`) : []) if (x.includes(sha)) rmSync(`${w.state()}/stands/${x}`);
  assert.notEqual(w.git(w.wt, 'status', '--porcelain', '--', ANSWERS), '');
  await w.run('1', '--no-wait');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', ANSWERS), '');
  assert.equal(declinedUnder(w).length, 2);
});

const REVIEW = '.planning/phases/01-x/01-REVIEW.md';
it('leave it, taken out by hand: it never comes back, also when the same words are said of another finding with that number', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  const stuck = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', stuck, '1'); // try again
  const slow = has(w, REVIEW);
  byHand(w, ANSWERS, has(w, ANSWERS).replace(/^- code WR-01: declined.*\n/m, ''));
  byHand(w, REVIEW, REVIEWED('the total is wrong'));
  w.ways({ code: w.does('total', asks(leave('WR-01', 'May the total stay?'))) });
  const r = await w.run('1', '--no-wait'), b = shaOf(w);
  assert.match(r.out, /the total is wrong/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [b]);
  byHand(w, REVIEW, `${slow}\n`);
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [b], 'the slow loop is asked again');
});

it('leave it: a review that had another finding under the number ends it, also when no foreman saw that review; one without it does not', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  const slow = has(w, REVIEW), a = shaOf(w);
  byHand(w, REVIEW, REVIEWED('x').replace(/### WR-01[\s\S]*/, 'Nothing.\n'));
  await w.run('1', '--no-wait');
  byHand(w, REVIEW, `${slow}\n`);
  await w.run('1', '--no-wait');
  const c = shaOf(w);
  assert.deepEqual(declinedUnder(w).sort(), [a, c].sort(), 'it is the finding he read, and his line stood all the time');
  byHand(w, REVIEW, REVIEWED('the total is wrong'));
  byHand(w, REVIEW, slow);
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w).sort(), [a, c].sort());
});

it('leave it: a line that is gone stays gone, whatever brings an equal one back', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  const his = has(w, ANSWERS), a = shaOf(w);
  byHand(w, ANSWERS, his.replace(/^- code WR-01: declined.*\n/m, ''));
  await w.run('1', '--no-wait');
  byHand(w, ANSWERS, his);
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [a]);
});

it('leave it, said twice in the same words: it still goes along to the next review', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it still stay?'))) });
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.equal(declinedUnder(w).length, 2);
  assert.ok(declinedUnder(w).includes(shaOf(w)));
});

it('mend it after all, said while the foreman looks for the next step: the line is out before it says it is ready', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it stay after all?'))) });
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  assert.equal(declinedUnder(w).length, 1);
  w.conf('foreman_until = execute');
  // the answer comes from another window, in the middle of gsdt-flow-next
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), now = `${w.root}/now`;
  writeFileSync(now, '');
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *"cat-file -e HEAD:.planning/domain/INDEX.md"*) if [ -e '${now}' ]; then rm '${now}'; '${process.execPath}' '${PKG}/src/launch.mjs' foreman answer ${id} 2 >&2; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(now), 'answered in the middle');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(declinedUnder(w).length, 0, r.out + r.err);
});

it('a job that was held back at the door has not had the answer: the changed pictures do not become the ones it was about', async (w) => {
  const pd = early(w), put = (f: string, t: string): void => writeFileSync(`${pd}/01-${f}`, t);
  assert.match((await w.run('1', '--no-wait')).out, /Which colour/);
  const state = w.state(), old = `${state}/jobs/${readdirSync(`${state}/jobs`).sort().at(-1)}`, set = readdirSync(`${state}/questions`)[0]?.replace('.json', '') ?? '';
  // the files changed between the answer and the start; the watcher saw it, and the foreman died before it read the end
  const jd = `${state}/jobs/099-approve`, before = JSON.parse(readFileSync(`${old}/before.json`, 'utf8')) as object;
  mkdirSync(jd);
  put('REQS-SHEET.md', '# What you agree to\n\nother words\n');
  writeFileSync(`${jd}/ask.json`, readFileSync(`${old}/ask.json`));
  writeFileSync(`${jd}/before.json`, JSON.stringify({ ...before, handed: [set] }));
  writeFileSync(`${jd}/end.json`, JSON.stringify({ how: 'moved', code: null, ms: 0, helpers: 0, left: [], about: aboutHash(pd), state: leftAs(pd), why: 'changed', at: new Date().toISOString() }));
  await w.run('1', '--no-wait');
  assert.ok(existsSync(`${jd}/record.json`));
  assert.deepEqual(existsSync(`${state}/taken`) ? readdirSync(`${state}/taken`).filter((x) => x.includes('099-approve')) : [], []);
});

it('a job that was held back at the door changes nothing about the answers to the review either: they stay with the plans they were given for', async (w) => {
  const pd = shown(w), dirs = (): string[] => readdirSync(`${w.state()}/jobs`).sort();
  looks(w, {});
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  const state = w.state(), old = `${state}/jobs/${dirs().at(-1)}`, before = JSON.parse(readFileSync(`${old}/before.json`, 'utf8')) as object;
  // what that job knew of the plans would stop this one before it comes to the answers
  const { kept: _kept, open: _open, ...bare } = before as Record<string, unknown>;
  const about = aboutHash(pd), review = createHash('sha256').update(readFileSync(`${pd}/01-REVIEWS.md`)).digest('hex');
  const given = { set: 'x', review, about, chain: [about], answers: [], folded: false }, first = { review, about, hand: true };
  writeFileSync(`${state}/given.json`, JSON.stringify(given));
  writeFileSync(`${state}/first.json`, JSON.stringify(first));
  byHand(w, '.planning/phases/01-x/01-01-PLAN.md', `${w.plan()}\nanother plan\n`);
  for (const [id, kind] of [['097-last-look', 'last-look'], ['098-replan', 'replan'], ['099-gaps', 'gaps']] as const) {
    const jd = `${state}/jobs/${id}`;
    mkdirSync(jd);
    writeFileSync(`${jd}/ask.json`, readFileSync(`${old}/ask.json`));
    writeFileSync(`${jd}/before.json`, JSON.stringify({ ...bare, kind, step: kind, about }));
    writeFileSync(`${jd}/end.json`, JSON.stringify({ how: 'moved', code: null, ms: 0, helpers: 0, left: [], about: aboutHash(pd), state: leftAs(pd), why: 'changed', at: new Date().toISOString() }));
    const r = await w.run('1', '--no-wait');
    assert.ok(existsSync(`${jd}/record.json`), r.out + r.err);
    assert.deepEqual(JSON.parse(readFileSync(`${state}/given.json`, 'utf8')), given, kind);
    assert.deepEqual(JSON.parse(readFileSync(`${state}/first.json`, 'utf8')), first, kind);
  }
  // a job that did run and ended well: both follow the plans as it left them, for every kind in the list; never for plans that somebody had changed before it
  const now = aboutHash(pd);
  for (const [i, kind] of KEEPS_WORKED_IN.entries()) for (const [j, from] of ['somebody', about].entries()) {
    const id = `${100 + 2 * i + j}-${kind}`, jd = `${state}/jobs/${id}`;
    writeFileSync(`${state}/given.json`, JSON.stringify(given));
    writeFileSync(`${state}/first.json`, JSON.stringify(first));
    mkdirSync(jd);
    writeFileSync(`${jd}/ask.json`, readFileSync(`${old}/ask.json`));
    writeFileSync(`${jd}/before.json`, JSON.stringify({ ...bare, kind, step: 'ui-look', about: from })); // the step is not looked at here: with the kind's own these records would be a circle
    writeFileSync(`${jd}/end.json`, JSON.stringify({ how: 'ended', code: 0, ms: 0, helpers: 0, left: [], about: now, state: leftAs(pd), why: '', at: new Date().toISOString() }));
    const r = await w.run('1', '--no-wait'), read = (f: string): string => (JSON.parse(readFileSync(`${state}/${f}.json`, 'utf8')) as { about: string }).about;
    assert.deepEqual(['given', 'first'].map(read), [from === about ? now : about, from === about ? now : about], `${id}: ${r.out}${r.err}`);
  }
});

it('leave it, on a finding that was put off: the answer about the whole audit still reaches the next job', async (w) => {
  shown(w);
  looks(w, {});
  byHand(w, AUDIT, audit(DATE, 'later', 'outside: the list is of phase 2; to-do: docs/todo.md').replace('| high |', '| critical |'));
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('UX-1'), round)) });
  const one = await w.run('1', '--no-wait');
  const [first, all] = [ID.exec(one.out)?.[1] ?? '', allIds((await w.run('questions')).out)];
  await w.run('answer', all.find((x) => x !== first) ?? '', 'Fix only the checkout button');
  await w.run('answer', first, '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /Fix only the checkout button/);
});

it('leave it, beside an answer in words about the whole look: the words still reach the next job', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps' });
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('R4'), round)) });
  const one = await w.run('1', '--no-wait');
  const [first, second] = [ID.exec(one.out)?.[1] ?? '', allIds((await w.run('questions')).out)];
  await w.run('answer', second.find((x) => x !== first) ?? '', 'Fix only the checkout button');
  await w.run('answer', first, '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, LOOK).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /Fix only the checkout button/);
});

it('leave it, asked by a foreman that did not keep the text of the finding: closed before anybody sees it', async (w) => {
  const id = await askedLeave(w), f = `${w.state()}/questions/${id}.json`;
  const set = JSON.parse(readFileSync(f, 'utf8')) as { over: string[]; about: string; questions: { shows?: string }[] };
  for (const q of set.questions) delete q.shows;
  set.over = ['01-UI-CHECK.md'];
  set.about = aboutHash(`${w.wt}/.planning/phases/01-x`, set.over);
  writeFileSync(f, JSON.stringify(set));
  assert.doesNotMatch((await w.run('questions')).out, /May it stay/);
  assert.notEqual((await w.run('answer', id, '1')).rc, 0);
  w.ways({ ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, new RegExp(`answer ${id}`));
});

it('a file of somebody else that only looks like one of the foreman\'s own is not taken away', async (w) => {
  shown(w);
  const pd = `${w.wt}/.planning/phases/01-x`, all = ['.draft-UX-AUDIT.md.tmp', '.gsdt-foreman-leave-01-UX-AUDIT.md.tmp.bak', '.gsdt-foreman-leave-02-UX-AUDIT.md.tmp', '.gsdt-foreman-leave-01-NOTES.md.tmp'].map((x) => `${pd}/${x}`);
  for (const f of all) writeFileSync(f, 'not saved yet');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  for (const f of all) assert.equal(existsSync(f) && readFileSync(f, 'utf8'), 'not saved yet', f);
});

it('leave it, then mend it, in the code review: the line is gone and the page of the proofs says the finding has no answer', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it stay after all?'))) });
  const r = await w.run('1', '--no-wait');
  const page = (): string => spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'list', '1'], { cwd: w.wt, env: w.env, encoding: 'utf8' }).stdout;
  assert.match(page(), /declined — code WR-01 "a slow loop": owner: "Leave it"/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.doesNotMatch(has(w, ANSWERS), /: declined/);
  assert.match(page(), /finding code WR-01: no answer/);
});

it('leave it: a code review that is not committed is not asked about; the next try hears why', async (w) => {
  const pd = shown(w);
  rmSync(`${pd}/01-REVIEW.md`);
  w.git(w.wt, 'commit', '-qam', 'no review yet');
  w.does('committed', `if(!/01-REVIEW\\.md is not committed/.test(ask))throw new Error('nobody said why');done();${asks(leave('WR-01'))}`);
  w.ways({ code: w.does('open', `put('REVIEW.md',${JSON.stringify(REVIEWED('a slow loop'))});${asks(leave('WR-01'))};ways.code='run:committed';fs.writeFileSync(wf,JSON.stringify(ways))`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /code-review: failed[\s\S]*a slow loop/);
});

it('leave it, killed on the way: each place between the answer and the end, and the next start writes it once', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: 'nothing!' });
  // a foreman that died before the file was in its place
  writeFileSync(`${w.wt}/.planning/phases/01-x/.gsdt-foreman-leave-01-UX-AUDIT.md.tmp`, 'half of it');
  await w.run('1', '--no-wait');
  const written = has(w, AUDIT);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', 'nothing half is left');
  // before the set was closed: the commit is there
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), 2);
  // before the commit: the line is there
  w.git(w.wt, 'reset', '-q', '--soft', `${w.git(w.wt, 'log', '-1', '--format=%H', '--', AUDIT)}~1`);
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), 2);
  assert.equal(has(w, AUDIT), written);
  assert.ok(existsSync(`${w.state()}/closed/${id}.json`));
});

it('one more round of mending is not asked when all it would mend was left; it is when something was picked', async (w) => {
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  const more = async (pick: string): Promise<string> => {
    const one = await w.run('1', '--no-wait');
    assert.match(one.out, /May it stay\?/, one.out + one.err);
    await w.run('answer', ID.exec(one.out)?.[1] ?? '', pick);
    w.ways({ ui: 'nothing!' });
    const r = await w.run('1', '--no-wait');
    return r.out + r.err;
  };
  shown(w);
  looks(w, { '/ R1': 'too small' });
  w.ways({ ui: w.does('ask', asks(leave('R1'), round)) });
  const left = await more('1');
  assert.match(left, /one more round of mending is not asked: you left all of it as it is/);
  assert.doesNotMatch(left, /One more round\?/);
  looks(w, { '/ R1': 'too small again' });
  w.ways({ ui: w.does('ask', asks(leave('R1'), round)) });
  assert.match(await more('2'), /One more round\?/);
});

it('three questions of one look: two findings left, one of them against the advice: no "one more round" (the shape of run 8)', async (w) => {
  shown(w);
  looks(w, { '/ R1': 'no way back to the list', '/ R2': 'no names of the months' });
  const round = { text: 'A third round of mending, only for what you picked?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks({ ...leave('R1', 'Add a link?'), recommended: 2 }, leave('R2', 'Add the names?'), round)) });
  let r = await w.run('1', '--no-wait');
  for (const text of [/Add a link\?/, /Add the names\?/]) {
    assert.match(r.out, text, r.out + r.err);
    assert.doesNotMatch(r.out, /A third round/);
    await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
    w.ways({ ui: 'nothing!' });
    r = await w.run('1', '--no-wait');
  }
  assert.match(r.out, /one more round of mending is not asked: you left all of it as it is/, r.out + r.err);
  assert.doesNotMatch(r.out, /A third round/);
});

it('leave it, beside a question about the whole look: that one is answered first, and both are written', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps' });
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('R4'), round)) });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /May it stay\?/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /One more round\?/, two.out + two.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'nothing is asked twice');
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.match(has(w, '.planning/phases/01-x/01-UI-ROUNDS.md'), /^repair: 1 /m);
  assert.equal(ownersOf(w, LOOK).length, 1);
});

it('leave it: the answer in words writes nothing down, and goes to the next job', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, 'ask Omar first');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(has(w, AUDIT), audit(DATE));
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /May it stay\?[\s\S]*ask Omar first/);
});

it('a job that changes the approved requirements and writes the first plan at once is stopped', async (w) => {
  const pd = early(w), spec = '# Requirements\n\n1. **Hold**: held.\n';
  const put = (f: string, t: string): void => writeFileSync(`${pd}/01-${f}`, t);
  put('SPEC.md', spec);
  put('SPEC-APPROVAL.md', `spec: ${createHash('sha256').update(spec).digest('hex')}\nby: the owner\n`);
  put('CONTEXT.md', '# decided\n');
  put('DOMAIN.md', 'nothing: no lasting fact\n');
  put('SCREENS.md', 'screens: no\nby: test\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'ready for the plan');
  w.ways({ plan: w.does('both', "put('SPEC.md','# Requirements\\n\\n1. **Hold**: sold at once.\\n');done()") });
  const r = await w.run('1', '--no-wait');
  assert.deepEqual(kinds(w), ['plan'], r.out + r.err);
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /01-SPEC\.md, which the owner approved/);
});

it('the folder of the phase gets another name while a question waits: it is closed and asked anew, not for ever', async (w) => {
  const id = await asked(w), pd = `${w.wt}/.planning/phases/01-x`;
  renameSync(pd, `${w.wt}/.planning/phases/01-y`);
  w.git(w.wt, 'add', '-A', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another name');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const two = ID.exec(r.out)?.[1] ?? '';
  assert.notEqual(two, id);
  assert.match((JSON.parse(readFileSync(`${w.state()}/closed/${id}.json`, 'utf8')) as { why: string }).why, /01-y now/);
  await w.run('answer', two, '1');
  await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/.planning/phases/01-y/01-UI-APPROVAL.md`));
});

it('a question of a job whose watcher died is not asked: nobody saw which files it was about', async (w) => {
  await asked(w);
  const pd = `${w.wt}/.planning/phases/01-x`;
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'askhang' });
  const c = w.start('1');
  const d = `${w.state()}/jobs`;
  await until(() => existsSync(d) && readdirSync(d).some((x) => x.endsWith('-ui-look') && existsSync(`${d}/${x}/out`) && readFileSync(`${d}/${x}/out`, 'utf8').includes('Which colour')));
  const j = `${d}/${readdirSync(d).sort().at(-1)}`;
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  w.ways({ ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /\(lost\)/, r.out + r.err);
  assert.doesNotMatch(r.out + r.err, /Which colour/);
});

it('an open question of a job is asked before the foreman says it is finished', async (w) => {
  const pd = shown(w);
  w.conf('foreman_until = execute');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'job-009-validate', commit: '', ask: [{ text: 'Who tries the phone?', options: [{ label: 'You', effect: 'now' }, { label: 'Later', effect: 'open' }], recommended: 1 }] });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /Who tries the phone/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /no job has used[\s\S]*Who tries the phone\?[\s\S]*Later/);
});

it('a build in many jobs is not stuck while each one finishes a plan; jobs that finish none are counted', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  for (let i = 2; i <= 12; i++) put(`01-${String(i).padStart(2, '0')}-PLAN.md`, w.plan().replace(/^plan: .*$/m, `plan: ${String(i).padStart(2, '0')}`));
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'folded, twelve plans');
  const next = "const nn=String(fs.readdirSync(pd).filter(x=>/SUMMARY/.test(x)).length+1).padStart(2,'0')";
  // ten jobs with a plan each, then jobs that only write a note
  w.ways({ execute: `${w.does('wave', `${next};if(Number(nn)<=10)put(nn+'-SUMMARY.md','---\\nphase: 01\\nplan: '+nn+'\\n---\\ndone\\n');else fs.appendFileSync(f('NOTES.md'),'x');done()`)}!` });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 18, 'ten good ones, and eight that finished nothing');
  assert.match(r.out, /stuck at execute: 8 tries of execute/);
});

it('a review folded in by hand stays that when a gap round adds a plan', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  w.git(w.wt, 'commit', '-qam', 'folded');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  put('01-VERIFICATION.md', '---\nstatus: gaps_found\n---\n\n## Gaps\n\n- one\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'gaps');
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  w.ways({ gaps: 'addplan', execute: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.deepEqual(kinds(w).filter((k) => ['gaps', 'prepare', 'execute'].includes(k)), ['execute', 'gaps', 'execute'], r.out + r.err);
});

it('two gap rounds are used: the owner is asked, and "one more round" goes on to the build', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, x: string): void => writeFileSync(`${pd}/${f}`, x), commit = (m: string): void => { w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', m); };
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  commit('review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  commit('folded');
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  // each build finds a gap, each gap gets a plan as gsd-core's template writes it
  const n = "const all=fs.readdirSync(pd).filter(x=>/-PLAN/.test(x)).length,id='01-0'+(all+1);";
  w.ways({
    gaps: `${w.does('gap', `${n}fs.writeFileSync(pd+id+'-PLAN.md','---\\nphase: 01\\nplan: 0'+(all+1)+'\\ngap_closure: true     # Flag for tracking\\n---\\n# gap\\n');git('add .');git('commit -qm gap')`)}!`,
    execute: `${w.does('built', "const all=fs.readdirSync(pd).filter(x=>/-PLAN/.test(x)).length;fs.writeFileSync(pd+'01-0'+all+'-SUMMARY.md','---\\nphase: 01\\nplan: 0'+all+'\\n---\\ndone\\n');fs.writeFileSync(pd+'01-VERIFICATION.md','---\\nstatus: '+(all>3?'passed':'gaps_found')+'\\n---\\n'+all+'\\n');fs.writeFileSync('round.txt',String(all));git('add .');git('commit -qm round');fs.writeFileSync('round.txt',all+'x')")}!`,
  });
  const one = await w.run('1', '--no-wait'), part = (): string[] => kinds(w).filter((k) => ['gaps', 'prepare', 'execute'].includes(k));
  assert.match(one.out, /after 2 rounds of mending[\s\S]*1\. One more round[\s\S]*2\. Leave it out/, one.out + one.err);
  assert.equal(allIds(one.out).length, 1, 'one question');
  assert.deepEqual(part(), ['execute', 'gaps', 'execute', 'gaps', 'execute'], 'two rounds, then the owner; no job only to ask');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.deepEqual(part().slice(5), ['gaps', 'execute'], two.out + two.err);
  assert.equal(existsSync(`${pd}/01-04-SUMMARY.md`), true);
});

/** a built phase whose check found a gap; the gaps job mends by itself, without a plan: `js` per call, `k` = which call it is */
function gapPhase(w: World, js: string): { pd: string; gaps: () => string[] } {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, x: string): void => writeFileSync(`${pd}/${f}`, x), commit = (m: string): void => { w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', m); };
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  commit('review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  commit('folded');
  put('01-01-SUMMARY.md', '---\nphase: 01\nplan: 01\n---\ndone\n');
  writeFileSync(`${w.wt}/app.js`, '0\n');
  put('01-VERIFICATION.md', GAP('0'));
  commit('built');
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  w.ways({ gaps: `${w.does('mends', `const V=pd+'01-VERIFICATION.md',say=(s,x)=>fs.writeFileSync(V,'---\\nstatus: '+s+'\\ngaps:\\n  - truth: "Save waits"\\n    reason: "'+x+'"\\n---\\n'+x+'\\n'),round=(x,s='gaps_found')=>{fs.writeFileSync('app.js',x+'\\n');git('add .');git('commit -qm "fix(01): mend '+x+'"');say(s,x);git('add .');git('commit -qm "docs(01): verify '+x+'"');execSync('sleep 4')};${js}`)}!` });
  return { pd, gaps: () => w.calls().filter((c) => c.kind === 'gaps').map((c) => c.ask) };
}
const GAP = (x: string): string => `---\nstatus: gaps_found\ngaps:\n  - truth: "Save waits"\n    reason: "${x}"\n---\n${x}\n`;

it('a gaps job mends twice by itself and the check still finds a gap: the owner reads what was mended, what is open and what is not committed', async (w) => {
  const { gaps } = gapPhase(w, "if(!/answer: One more round/.test(ask)){round('1');round('2');fs.writeFileSync('half.js','half')}else{round('3','passed')}");
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(gaps()[0] ?? '', /After round 2[\s\S]*mend nothing more/, 'the rule is told at the start');
  assert.match(r.out, /after 2 rounds of mending[\s\S]*Mended:[\s\S]*fix\(01\): mend 1[\s\S]*fix\(01\): mend 2[\s\S]*Still open:[\s\S]*Save waits: 2[\s\S]*Not committed: half\.js/);
  assert.match(r.out, /1\. One more round \(recommended\)[^\n]*\n {5}The work: the open gap is mended and the phase checked again\. About \d+ min \(as last time\)\.\n {5}May run again after it: the check of the whole phase[\s\S]*2\. Leave it out of this phase/);
  assert.equal(allIds(r.out).length, 1);
  assert.equal(gaps().length, 1);
  await w.run('1', '--no-wait');
  assert.equal(gaps().length, 1, 'no job before the answer');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(gaps().length, 2, two.out + two.err);
  assert.match(gaps()[1] ?? '', /After this round[\s\S]*mend nothing more/, 'one more round is one');
  assert.doesNotMatch(two.out, /rounds? of mending/);
});

it('rounds count over several gaps jobs: a job that was cut gives no new ones; "leave it out" goes to the job with its rules', async (w) => {
  const { gaps } = gapPhase(w, "if(/answer: Leave it out/.test(ask)){say('passed','left');git('commit -qam left')}else round(String(fs.readFileSync('app.js','utf8').trim()*1+1))");
  const r = await w.run('1', '--no-wait');
  assert.equal(gaps().length, 2, r.out + r.err);
  assert.match(r.out, /after 2 rounds of mending/);
  // the watcher of the second job knows the round of the first one
  const at = `${w.state()}/jobs`, told = readdirSync(at).filter((x) => x.endsWith('-gaps')).sort().map((x) => (JSON.parse(readFileSync(`${at}/${x}/ask.json`, 'utf8')) as { gaps?: { before: { status: string }[]; limit: number } }).gaps);
  assert.deepEqual(told.map((x) => [x?.limit, (x?.before.length ?? 0) > 0]), [[2, false], [2, true]]);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  await w.run('1', '--no-wait');
  assert.match(gaps()[2] ?? '', /write the owner's decision into the promise of the plan that made it, save a to-do/);
});

it('a gap that closes in round 2 is asked about by nobody; a third mend after that is, and the question claims no open gap', async (w) => {
  const { gaps } = gapPhase(w, "round('1');round('2','passed')");
  const r = await w.run('1', '--no-wait');
  assert.equal(gaps().length, 1, r.out + r.err);
  assert.doesNotMatch(r.out, /rounds? of mending/);
});

it('a question that offers a mend says its size: the work and a guess by the job, what may run again and the yes by code', async (w) => {
  const pd = shown(w);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-UI-APPROVAL.md`, '---\nstatus: approved\n---\n');
  rmSync(`${pd}/01-SECURITY.md`, { force: true });
  byHand(w, '.planning/phases/01-x/01-VERIFICATION.md', '---\nstatus: gaps_found\n---\n0\n');
  w.ways({ gaps: `${w.does('offers', "q({text:'A save that fails is told nowhere. Mend it?',options:[{label:'Mend it',effect:'the page says it',work:'one line and its test',minutes:10},{label:'Not now',effect:'a to-do',work:'',minutes:0}],recommended:1})")}!` });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /1\. Mend it \(recommended\): the page says it\n {5}The work: one line and its test\. About 10 min \(a guess\)\.\n {5}May run again after it: the browser check[^\n]*the check of the whole phase \([^\n]*\)\.\n {5}You may be asked for your yes to the screens again\.\n {2}2\. Not now: a to-do\n/, `${pd}${r.out}${r.err}`);
  assert.doesNotMatch(r.out, /the security check/, 'that one has not run yet');
  assert.match(w.calls().find((c) => c.kind === 'gaps')?.ask ?? '', /"work": what is done when it is chosen/);
});

it('a job that asks for one more round itself: its question goes into the one of the foreman, a yes of the owner stays a question of its own', async (w) => {
  gapPhase(w, "round('1');round('2');q({text:'Shall I mend the last hole?',options:[{label:'Mend it',effect:'mended'},{label:'Do not',effect:'stays'}],recommended:1})");
  const r = await w.run('1', '--no-wait');
  assert.equal(allIds(r.out).length, 1, r.out + r.err);
  assert.match(r.out, /after 2 rounds of mending[\s\S]*The job asks too[\s\S]*Shall I mend the last hole\? \(Mend it \/ Do not\)[\s\S]*1\. One more round/);
});

it('two gap plans from before the foreman are two rounds: it asks at once, and no job runs only to ask', async (w) => {
  const { pd, gaps } = gapPhase(w, "round('9')");
  for (const k of ['2', '3']) {
    byHand(w, `.planning/phases/01-x/01-0${k}-PLAN.md`, `---\nphase: 01\nplan: 0${k}\ngap_closure: true\n---\n# gap\n`);
    writeFileSync(`${pd}/01-0${k}-SUMMARY.md`, `---\nphase: 01\nplan: 0${k}\n---\ndone\n`);
    writeFileSync(`${pd}/01-VERIFICATION.md`, GAP(k));
    byHand(w, 'app.js', `${k}\n`);
  }
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /after 2 rounds of mending[\s\S]*Still open:\n\s*- Save waits: 3/, r.out + r.err);
  assert.equal(gaps().length, 0);
});

it('the rounds are used, and somebody mended the gap by hand since: nobody is asked', async (w) => {
  const { pd, gaps } = gapPhase(w, "round('1');round('2')");
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /after 2 rounds of mending/, r.out + r.err);
  writeFileSync(`${pd}/01-VERIFICATION.md`, '---\nstatus: passed\n---\nby hand\n');
  byHand(w, 'app.js', 'by hand\n');
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out, /rounds? of mending/, two.out + two.err);
  assert.equal(gaps().length, 1);
});

it('a gap that was closed is over: a new one later has its own two rounds', async (w) => {
  const { pd, gaps } = gapPhase(w, "const k=fs.readFileSync('app.js','utf8').trim();if(k==='0')round('1','passed');else if(k==='late')round('5');else round('6','passed')");
  await w.run('1', '--no-wait');
  assert.equal(gaps().length, 1);
  writeFileSync(`${pd}/01-VERIFICATION.md`, GAP('late'));
  byHand(w, 'app.js', 'late\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(gaps().length, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /rounds? of mending/);
});

it('a third mend after a check that passed: the question says that it passed, and what changed since', async (w) => {
  gapPhase(w, "round('1');round('2','passed');fs.writeFileSync('app.js','3\\n');git('commit -qam three')");
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /after 2 rounds of mending[^\n]*found no gap[\s\S]*Changed after that check: app\.js/, r.out + r.err);
  assert.doesNotMatch(r.out, /Still open:/);
});

for (const hand of [false, true]) it(`a gap plan that the owner test wrote does not open the plan review again (${hand ? 'folded in by hand' : 'answered here'})`, async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, x: string): void => writeFileSync(`${pd}/${f}`, x);
  if (hand) {
    put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
    w.git(w.wt, 'add', '.');
    w.git(w.wt, 'commit', '-qm', 'review');
    put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
    w.git(w.wt, 'commit', '-qam', 'folded');
  } else await answered(w);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: partial\n---\n\n### 1. It saves\nresult: pending\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'tested');
  const conf = `${w.root}/main/.gsd.conf`, was = kinds(w).filter((k) => k === 'prepare').length;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  w.ways({ verify: 'addplan', execute: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.equal(kinds(w).filter((k) => k === 'verify').length, 1, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'prepare').length, was, kinds(w).join(' '));
  assert.equal(kinds(w).at(-1), 'execute', r.out + r.err);
});

it('planner = gsdt: the replan is gsdt-plan itself, with the ids for the questions and a read-only Claude', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  const ask = w.calls().find((c) => c.kind === 'prepare')?.ask ?? '';
  assert.match(ask, /gsdt-plan 1 --findings[\s\S]*F1/);
  const r = await w.run('1', '--no-wait'); // the stub is no planner: gsdt-plan says so, and nothing was built
  assert.doesNotMatch(r.out + r.err, /part 1 does not run that yet/);
  assert.match(r.out, /replan: (failed|blocked)/);
  assert.equal(kinds(w).filter((k) => k === 'execute' || k === 'replan').length, 0);
});

it('planner = gsdt: a question that forgets a finding is not asked, the next try hears why; the options say what they do with each', async (w) => {
  w.conf('planner = gsdt');
  w.ways({ prepare: 'forgets' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const asks = w.calls().filter((c) => c.kind === 'prepare');
  assert.equal(asks.length, 2);
  assert.match(asks[1]?.ask ?? '', /F1 is in no question/);
  assert.match(r.out, /2\. No: it stays\n\s+left out: F1/);
  assert.match((await w.run('questions')).out, /left out: F1/);
});

it('planner = gsdt: what the owner says at a stuck replan reaches gsdt-plan', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  let r = await w.run('1', '--no-wait');
  for (let i = 0; i < 4 && r.rc !== 3; i++) r = await w.run('1', '--no-wait');
  const id = ID.exec(r.out)?.[1] ?? '';
  assert.match(id, /stuck-replan/, r.out + r.err);
  await w.run('answer', id, 'keep', 'the', 'old', 'table');
  await w.run('1', '--no-wait');
  const jobs = readdirSync(`${w.state()}/jobs`).sort().filter((j) => j.endsWith('-replan'));
  assert.match(readFileSync(`${w.state()}/jobs/${jobs.at(-1)}/ask.json`, 'utf8'), /F1: Yes \[the choice says: the plan gets a test\]\. Also: keep the old table/);
});

// a test for each way: together they start the foreman too often for one test on a slow machine
for (const [say, pick, flag, line] of [['Keep F1 out', '1', '--decline', /F1 stays out of the plan/], ['do F1 too', '2', '--owner', /F1 goes into the plan after all/]] as const) it(`planner = gsdt: "${say}" about a finding left out: the no holds until the owner takes it back, and they are asked once`, async (w) => {
  w.conf('planner = gsdt');
  const question = async (): Promise<{ id: string; out: string }> => {
    const r = await w.run('1', '--no-wait');
    assert.equal(r.rc, 3, r.out + r.err);
    return { id: ID.exec(r.out)?.[1] ?? '', out: r.out };
  };
  await w.run('answer', (await question()).id, '2');
  const stuck = await question();
  assert.match(stuck.id, /stuck-replan/, stuck.out);
  await w.run('answer', stuck.id, say);
  const jobs = readdirSync(`${w.state()}/jobs`).length, q = await question();
  assert.match(q.out, new RegExp(`You left F1 out.*${say}[\\s\\S]*left out: F1[\\s\\S]*goes into the plan: F1`));
  await w.run('answer', q.id, 'hmm');
  const again = await question();
  assert.match(again.out, /1 or 2/, 'words cannot settle it');
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'nothing runs before it is clear');
  await w.run('answer', again.id, pick);
  assert.match((await question()).out, line);
  const last = readdirSync(`${w.state()}/jobs`).sort().at(-1);
  const a = (JSON.parse(readFileSync(`${w.state()}/jobs/${last}/ask.json`, 'utf8')) as { args: string[] }).args, at = a.findIndex((x) => x.startsWith('F1: '));
  assert.equal(a[at - 1], flag);
  assert.ok(a[at]?.includes(say) && a[at]?.includes('hmm'), a[at]);
});

/** the plan as gsdt-plan leaves it at exit 3: the review folded in, and a serious fault still in it */
const notReady = (w: World, own: boolean): void => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nfolded in\n\n## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n- F105: The old table is still read\n\n## Review Dispositions Ledger\n\n### Round 1 — ${w.git(w.wt, 'log', '-1', '--abbrev=7', '--format=%h', '--', '.planning/phases/01-x/01-REVIEWS.md').trim()}\n`);
  w.git(w.wt, 'commit', '-qam', 'replan');
  if (!own) return;
  const f = `${w.state()}/given.json`, given = JSON.parse(readFileSync(f, 'utf8')) as { about: string; chain: string[] }, about = aboutHash(pd);
  writeFileSync(f, JSON.stringify({ ...given, about, chain: [...given.chain, about] }));
};

for (const own of [true, false]) it(`planner = gsdt: a plan that is not ready to build (${own ? 'after a replan of the foreman' : 'made by hand'}): the owner sees each open fault, by code, and the answers go to gsdt-plan by finding`, async (w) => {
  w.conf('planner = gsdt');
  if (own) {
    await answered(w);
    await w.run('1', '--no-wait');
  } else await w.run('1', '--no-wait'); // the review is there now
  notReady(w, own);
  const jobs = readdirSync(`${w.state()}/jobs`).length, r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /not ready to build[\s\S]*F104[\s\S]*lose one bill[\s\S]*F105[\s\S]*old table/);
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'no job was needed to ask');
  const ids = [...new Set([...r.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1] as string))];
  assert.equal(ids.length, 2, r.out);
  await w.run('answer', ids[0] as string, '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 3);
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'and none starts with half of the answers');
  await w.run('answer', ids[1] as string, '2');
  await w.run('1', '--no-wait');
  const a = replanArgs(w);
  assert.equal(a[a.findIndex((x) => x.startsWith('F104: ')) - 1], '--owner', a.join(' '));
  assert.equal(a[a.findIndex((x) => x.startsWith('F105: ')) - 1], '--decline', a.join(' '));
  assert.ok(!a.some((x) => x.startsWith('F1: ')), 'the review is folded in: its answers do not go twice');
});

it('planner = gsdt: open faults, and a review that no plan has worked in: the owner is asked about both together', async (w) => {
  w.conf('planner = gsdt');
  await w.run('1', '--no-wait');
  rmSync(w.state(), { recursive: true }); // the foreman comes new to this phase
  notReady(w, false);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, w.plan().replace(/^### Round.*$/m, ''));
  w.git(w.wt, 'commit', '-qam', 'words');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /plan-open/, 'not on their own: the review comes with them');
  const ask = w.calls().filter((c) => c.kind === 'prepare').at(-1)?.ask ?? '';
  assert.match(ask, /F1[\s\S]*F104[\s\S]*F105/, 'asked about together');
  assert.ok(!kinds(w).includes('execute'));
});

/** a plan with two open faults, a changed screen, and a job at the screens that runs `js` on the plan (P) and commits */
async function screensJob(w: World, js: string): Promise<{ r: Awaited<ReturnType<World['run']>>; pd: string; plan: () => string }> {
  const pd = `${w.wt}/.planning/phases/01-x`;
  w.conf('planner = gsdt');
  await w.run('1', '--no-wait'); // the review is there now
  for (const [x, t] of [['SCREENS', 'screens: yes\nby: test\n'], ['UI-SPEC', '# screens, changed\n'], ['UI-AGREED', `spec: ${OLD_SPEC}\nby: the owner: yes\ndate: 2026-01-01\n`]] as const) writeFileSync(`${pd}/01-${x}.md`, t);
  w.git(w.wt, 'add', '.planning');
  notReady(w, false);
  w.ways({ ui: w.does('plans', `const P=pd+'01-01-PLAN.md';${js};git('commit -qam brought')`) });
  return { r: await w.run('1', '--no-wait'), pd, plan: () => readFileSync(`${pd}/01-01-PLAN.md`, 'utf8') };
}
const SHUTS = "fs.writeFileSync(P,fs.readFileSync(P,'utf8').replace(/## Open: not ready to build[\\s\\S]*?(?=## Review)/,'Save waits\\n\\n'))", FAULTS = /## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n- F105: The old table is still read\n/;

it('a job at the screens takes the open faults out of a plan: the stop names them, "seen" puts them back once, and the owner is asked about them', async (w) => {
  const { r, plan } = await screensJob(w, `${SHUTS};q({text:'Do you agree that Save waits?',options:[{label:'Yes',effect:'agreed',records:'screens_agreed'},{label:'No',effect:'say what'}],recommended:1},{text:'Which colour?',options:[{label:'Red',effect:'red'},{label:'Blue',effect:'blue'}],recommended:1})`), screens = (): number => kinds(w).filter((k) => k === 'ui').length;
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /it changed 01-01-PLAN\.md: only the planner changes a plan; 01-01-PLAN\.md was not ready to build, and F104, F105 are gone from it; when you go on they go back in/);
  assert.doesNotMatch(plan(), /F104/, 'nothing is undone before the owner looked');
  const id = /--seen (\S+)/.exec(r.err)?.[1] ?? '', two = await w.run('1', '--no-wait', '--seen', id);
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /F104, F105 stand open again in 01-01-PLAN\.md: only a planner that mended them, or you, may take them out/);
  assert.match(plan(), FAULTS);
  assert.match(plan(), /Save waits/, 'what else the job wrote stays');
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  // both of its questions are still asked, one after the other, also the one that is about the plans
  assert.match(two.out, /Which colour\?/, 'its question is still asked');
  assert.equal((await w.run('answer', ID.exec(two.out)?.[1] ?? '', '1')).rc, 0);
  const next = await w.run('1', '--no-wait');
  assert.match(next.out, /Do you agree that Save waits\?/, next.out + next.err);
  assert.equal((await w.run('answer', ID.exec(next.out)?.[1] ?? '', '1')).rc, 0);
  const three = await w.run('1', '--no-wait');
  assert.match(three.out, /not ready to build[\s\S]*F104[\s\S]*lose one bill[\s\S]*F105/, three.out + three.err);
  assert.equal(new Set([...three.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1])).size, 2, three.out);
  assert.equal(w.git(w.wt, 'log', '--format=%s').split('\n').filter((l) => /F104, F105 stand open again/.test(l)).length, 1);
  assert.equal(screens(), 1, 'no job is paid twice');
  assert.ok(!kinds(w).includes('execute'));
});

/** the job took the faults out, and somebody changed the plan before "seen": the run that asks about them, its question ids and the ones after an answer */
async function changedSince(w: World, brave = false): Promise<{ two: Awaited<ReturnType<World['run']>>; pd: string; plan: () => string; ids: string[] }> {
  const { r, pd, plan } = await screensJob(w, SHUTS);
  if (brave) writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
  writeFileSync(`${pd}/01-01-PLAN.md`, `${plan()}\nmine\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'mine');
  const two = await w.run('1', '--no-wait', '--seen', /--seen (\S+)/.exec(r.err)?.[1] ?? '');
  return { two, pd, plan, ids: [...two.out.matchAll(/answer (1-gone-\S+)/g)].map((m) => m[1] as string) };
}
for (const brave of [false, true]) it(`a job at the screens takes the open faults out of a plan, and somebody changes that plan before "seen"${brave ? ', brave' : ''}: nothing is put back, and the owner is asked about each, once`, async (w) => {
  const { two, plan, ids } = await changedSince(w, brave), was = plan();
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /F104: Two people saving at once lose one bill\n[^\n]*open in 01-01-PLAN\.md before the job \d+-ui-agree[^\n]*changed[^\n]*since[\s\S]*1\. Mend it[\s\S]*2\. It is closed[\s\S]*F105: The old table is still read/);
  assert.equal(ids.length, 2, two.out);
  assert.match(was, /\nmine\n$/);
  assert.doesNotMatch(was, /F104/);
  // killed right after they were saved: the look is done once more
  const seen = readdirSync(`${w.state()}/seen`)[0] as string;
  rmSync(`${w.state()}/seen/${seen}`);
  const again = await w.run('1', '--no-wait', '--seen', seen.replace('.json', ''));
  assert.deepEqual([...again.out.matchAll(/answer (1-gone-\S+)/g)].map((m) => m[1]), ids, 'the same questions stand, no new ones');
  assert.equal(readdirSync(`${w.state()}/questions`).filter((f) => f.startsWith('1-gone')).length, 1);
  for (const id of ids) assert.equal((await w.run('answer', id, '2')).rc, 0);
  const three = await w.run('1', '--no-wait');
  assert.match(three.out, /F104, F105: closed, as you said/, three.out + three.err);
  assert.doesNotMatch(three.out, /answer 1-(gone|plan-open)/);
  assert.equal(plan(), was, 'nothing is written into the plan');
  assert.match(three.out, /Do you agree that Save waits\?/, 'and it goes on');
  const four = await w.run('1', '--no-wait');
  assert.doesNotMatch(four.out, /F104/, 'the answer is kept');
});

it('"mend it" for a fault that a job took out of a changed plan: it stands open again beside what somebody wrote, goes to the planner with the answer, and the owner is not asked twice', async (w) => {
  const { two, pd, plan, ids } = await changedSince(w);
  assert.equal(ids.length, 2, two.out + two.err);
  await w.run('answer', ids[0] as string, 'let the second one wait');
  await w.run('answer', ids[1] as string, '2');
  const three = await w.run('1', '--no-wait');
  assert.match(plan(), /## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n/, three.out + three.err);
  assert.doesNotMatch(plan(), /- F105/, 'the closed one stays out');
  assert.match(plan(), /\nmine\n/);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning/phases/01-x/01-01-PLAN.md'), '');
  assert.equal(w.git(w.wt, 'log', '--format=%s').split('\n').filter((l) => /F104 stands open again in 01-01-PLAN\.md/.test(l)).length, 1);
  assert.match(three.out, /F104 stands open again in 01-01-PLAN\.md, as you said/);
  assert.doesNotMatch(three.out, /answer 1-(gone|plan-open)/);
  // somebody finds the closed one after all: that word was not about this question, so it is asked
  writeFileSync(`${pd}/01-01-PLAN.md`, plan().replace(/^- F104: .*$/m, '$&\n- F105: The old table is still read'));
  w.git(w.wt, 'commit', '-qam', 'it is open');
  await w.run('answer', ID.exec(three.out)?.[1] ?? '', '1');
  const next = await w.run('1', '--no-wait'), left = [...next.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1] as string);
  assert.match(next.out, /F104: you said it already: let the second one wait[\s\S]*\? [^\n]*\n\s*F105: /, next.out + next.err);
  assert.equal(left.length, 1, next.out);
  await w.run('answer', left[0] as string, '1');
  await w.run('1', '--no-wait');
  const sent = readdirSync(`${w.state()}/jobs`).filter((j) => j.endsWith('-replan')).map((j) => (JSON.parse(readFileSync(`${w.state()}/jobs/${j}/ask.json`, 'utf8')) as { args: string[] }).args.join(' '));
  assert.ok(sent.length > 0, `the planner gets it: ${kinds(w).join(' ')}`);
  assert.match(sent[0] as string, /--owner F104: let the second one wait/);
  const asked = readdirSync(`${w.state()}/questions`).filter((f) => f.startsWith('1-plan-open')).map((f) => JSON.parse(readFileSync(`${w.state()}/questions/${f}`, 'utf8')) as { questions: { id: string }[] });
  assert.ok(asked.flatMap((s) => s.questions).every((q) => existsSync(`${w.state()}/answers/${q.id}.json`)), 'answered already, not asked');
  // killed between the question and that answer: the next start writes it
  for (const q of asked.flatMap((s) => s.questions)) rmSync(`${w.state()}/answers/${q.id}.json`);
  assert.match((await w.run('1', '--no-wait')).out, /F104: you said it already/);
  // that one time: of another plan the same fault is asked about
  writeFileSync(`${pd}/01-01-PLAN.md`, `${plan()}\nmore\n`);
  w.git(w.wt, 'commit', '-qam', 'more');
  assert.match((await w.run('1', '--no-wait')).out, /F104: Two people[\s\S]*answer 1-plan-open/);
});

it('"mend it" for such a fault, and the plan has changes that are not committed: a stop, and nothing is written over them; killed before its commit, the next start commits it once', async (w) => {
  const { pd, plan, ids } = await changedSince(w);
  for (const id of ids) await w.run('answer', id, '1');
  const was = plan();
  writeFileSync(`${pd}/01-01-PLAN.md`, `${was}\nnot yet\n`);
  const no = await w.run('1', '--no-wait');
  assert.match(no.err, /F104, F105 go back into 01-01-PLAN\.md, as you said, and it has changes that are not committed/, no.out + no.err);
  assert.equal(plan(), `${was}\nnot yet\n`);
  writeFileSync(`${pd}/01-01-PLAN.md`, was);
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), cut = `${w.root}/cut`;
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *commit*"stand open again"*) if [ ! -f '${cut}' ]; then : > '${cut}'; kill -9 $PPID; exit 1; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  await w.run('1', '--no-wait');
  assert.ok(existsSync(cut), 'it was killed there');
  assert.match(plan(), FAULTS);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(plan().split('- F104: ').length, 2, 'once');
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  assert.equal(w.git(w.wt, 'log', '--format=%s').split('\n').filter((l) => /F104, F105 stand open again/.test(l)).length, 1);
});

it('"mend it", and the plan is changed at the very moment the faults go back into it: nothing is written over it, and the next start puts them beside what is there now', async (w) => {
  const { pd, plan, ids } = await changedSince(w);
  for (const id of ids) await w.run('answer', id, '1');
  const was = plan(), real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), cut = `${w.root}/cut`;
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *commit*"stand open again"*) if [ ! -f '${cut}' ]; then : > '${cut}'; kill -9 $PPID; exit 1; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  await w.run('1', '--no-wait');
  assert.ok(existsSync(cut), 'it was killed between its note and its commit');
  writeFileSync(`${pd}/01-01-PLAN.md`, `${was}\nby a person\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'theirs');
  const no = await w.run('1', '--no-wait');
  assert.match(no.out + no.err, /01-01-PLAN\.md was changed at this moment: start again/);
  assert.equal(plan(), `${was}\nby a person\n`);
  await w.run('1', '--no-wait');
  assert.match(plan(), /\nby a person\n/);
  assert.match(plan(), FAULTS);
});

it('the owner is asked about such faults and puts them back into the plan by hand: that question is over', async (w) => {
  const { pd, plan, ids } = await changedSince(w);
  writeFileSync(`${pd}/01-01-PLAN.md`, `${plan()}\n## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n- F105: The old table is still read\n`);
  w.git(w.wt, 'commit', '-qam', 'back');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /answer 1-gone/);
  assert.match((await w.run('answer', ids[0] as string, '1')).err, /closed: they stand open in a plan again/);
});

it('somebody changes the plan before "seen" and puts one of the faults back themselves: the owner is asked only about the other', async (w) => {
  const { r, pd, plan } = await screensJob(w, SHUTS);
  writeFileSync(`${pd}/01-01-PLAN.md`, `${plan()}\n## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n`);
  w.git(w.wt, 'commit', '-qam', 'mine');
  const two = await w.run('1', '--no-wait', '--seen', /--seen (\S+)/.exec(r.err)?.[1] ?? '');
  assert.match(two.out, /\? An open fault[^\n]*\n\s*F105: [\s\S]*answer 1-gone/, two.out + two.err);
  assert.doesNotMatch(two.out, /F104/);
});

it('a job at the screens changes a plan and leaves its open faults: nothing is put back', async (w) => {
  const { r, plan } = await screensJob(w, "fs.appendFileSync(P,'\\nmended by hand\\n')");
  assert.match(r.err, /it changed 01-01-PLAN\.md: only the planner changes a plan\. Nothing was undone/);
  const was = plan(), two = await w.run('1', '--no-wait', '--seen', /--seen (\S+)/.exec(r.err)?.[1] ?? '');
  assert.doesNotMatch(two.out, /put back|stand open again/);
  assert.equal(plan(), was);
});

it('a job at the screens removes a plan with open faults: the stop says what was open in it', async (w) => {
  const { r } = await screensJob(w, "fs.copyFileSync(P,pd+'01-02-PLAN.md');fs.writeFileSync(pd+'01-02-PLAN.md',fs.readFileSync(P,'utf8').replace(/## Open[\\s\\S]*?(?=## Review)/,'').replace('plan: 01','plan: 02'));fs.rmSync(P);git('add -A')");
  assert.match(r.err, /01-01-PLAN\.md is gone, and F104, F105 were open in it; when you go on you are asked about them/);
  const two = await w.run('1', '--no-wait', '--seen', /--seen (\S+)/.exec(r.err)?.[1] ?? ''), ids = [...two.out.matchAll(/answer (1-gone-\S+)/g)].map((m) => m[1] as string);
  assert.match(two.out, /F104: Two people[^\n]*\n[^\n]*that plan is gone/, two.out + two.err);
  for (const id of ids) await w.run('answer', id, '1');
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${w.wt}/.planning/phases/01-x/01-02-PLAN.md`, 'utf8'), FAULTS, 'they stand open in the plan that is there');
});

it('kill -9 after the open faults are back and before their commit: the next "seen" commits them once', async (w) => {
  const { r, plan } = await screensJob(w, SHUTS), id = /--seen (\S+)/.exec(r.err)?.[1] ?? '';
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), cut = `${w.root}/cut`;
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *commit*"stand open again"*) if [ ! -f '${cut}' ]; then : > '${cut}'; kill -9 $PPID; exit 1; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  await w.run('1', '--no-wait', '--seen', id);
  assert.ok(existsSync(cut), 'it was killed there');
  assert.match(plan(), FAULTS);
  assert.notEqual(w.git(w.wt, 'status', '--porcelain'), '');
  const two = await w.run('1', '--no-wait', '--seen', id);
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(plan().split('- F104: ').length, 2, 'once');
  assert.equal(w.git(w.wt, 'status', '--porcelain'), '');
  assert.equal(w.git(w.wt, 'log', '--format=%s').split('\n').filter((l) => /F104, F105 stand open again/.test(l)).length, 1);
  assert.match(two.out, /Do you agree that Save waits\?/);
});

it('planner = gsdt: a planner that was cut off in the middle of its files: a stop with the reason, and nothing is built on it', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait'); // the stub is no planner: replan failed
  notReady(w, true);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, w.plan().replace(/## Open[\s\S]*$/, ''));
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /planner was cut off/);
  assert.ok(!kinds(w).includes('execute'));
});

for (const pick of ['', '2']) it(`planner = gsdt: a question that was saved about another plan than its words say${pick === '' ? '' : ', and answered'}: it goes, and the owner is asked about what is in the plan`, async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait');
  notReady(w, true);
  const pd = `${w.wt}/.planning/phases/01-x`, plan = w.plan();
  const s = saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'plan-open', commit: w.git(w.wt, 'rev-parse', 'HEAD').trim(), ask: openAsks('1', [{ file: '01-01-PLAN.md', id: 'F104', text: 'another fault' }, { file: '01-01-PLAN.md', id: 'F105', text: 'The old table is still read' }]) });
  if (pick !== '') for (const q of s.questions) await w.run('answer', q.id, pick);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /F104: Two people saving at once lose one bill/);
  assert.ok(!r.out.includes(s.id), 'the old question is not asked again');
  assert.equal(w.plan(), plan, 'and its answer is written nowhere');
});

for (const cut of ['', 'before the commit']) it(`planner = gsdt: the owner leaves every open fault${cut === '' ? '' : `, killed ${cut}`}: code writes it into the plan, no planner runs, and the build starts`, async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait');
  notReady(w, true);
  const jobs = kinds(w).length, r = await w.run('1', '--no-wait');
  const replans = (): number => readdirSync(`${w.state()}/jobs`).filter((j) => j.endsWith('-replan')).length, before = replans();
  for (const id of new Set([...r.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1] as string))) await w.run('answer', id, '2');
  if (cut !== '') writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, leftText(w.plan(), new Map(['F104', 'F105'].map((x) => [x, 'Leave it as it is']))));
  const a = await w.run('1', '--no-wait');
  assert.match(a.out, /written into the plan: F104, F105/, a.out + a.err);
  assert.equal(replans(), before, 'no planner');
  assert.match(w.git(w.wt, 'show', ':.planning/phases/01-x/01-01-PLAN.md'), /F104: .* — owner: "Leave it as it is"/);
  assert.equal(w.git(w.wt, 'log', '--oneline', '--grep=leaves F104, F105').trim().split('\n').length, 1);
  assert.ok(kinds(w).slice(jobs).includes('execute'), kinds(w).join(' '));
  assert.ok(!kinds(w).slice(jobs).includes('prepare'), 'the review is not asked about again');
});

it('the keys of the home folder are shut for a job and tried before it; managed settings that open the sandbox stop the run', async (w) => {
  mkdirSync(`${w.root}/.ssh`);
  writeFileSync(`${w.root}/.ssh/id_test`, 'planted\n');
  writeFileSync(`${w.root}/.netrc`, 'planted\n');
  await w.run('1', '--no-wait');
  const set = JSON.parse(readFileSync(`${w.state()}/settings.json`, 'utf8')) as { sandbox: { filesystem: { denyRead: string[] } }; permissions: { deny: string[] } };
  assert.ok(set.sandbox.filesystem.denyRead.includes(`${w.root}/.ssh`) && set.permissions.deny.includes(`Read(/${w.root}/.ssh/**)`));
  const probe = readFileSync(`${w.state()}/probe.sh`, 'utf8');
  for (const f of ['.ssh', '.netrc']) assert.ok(probe.includes(`${w.root}/${f}`), f);
  mkdirSync(`${w.root}/.claude`, { recursive: true });
  writeFileSync(`${w.root}/.claude/remote-settings.json`, '{"sandbox":{"excludedCommands":["git *"]}}');
  assert.match((await w.run('1', '--no-wait')).err, /remote-settings\.json.*sandbox/);
});

it('a question inside a job stops the phase, and its answer goes to the next job', async (w) => {
  await answered(w);
  w.ways({ replan: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /Which colour\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', 'green please');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /Which colour\?[\s\S]*green please/);
});

it('a usage limit is waited out and is no try; also in the test of the limits', async (w) => {
  w.ways({ probe: 'limit', prepare: 'limit' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(r.out.match(/usage limit: waiting until/g)?.length, 2);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'prepare']);
});

it('a job that hangs is stopped at its limit, its work stays and it is tried again', async (w) => {
  w.conf('foreman_job_minutes = 0.03');
  await answered(w);
  w.ways({ execute: 'hang' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(limit\)/);
  assert.equal(readFileSync(`${w.wt}/half.txt`, 'utf8'), 'half');
});

it('kill -9 while the question waits: started again it is the same question, asked once', async (w) => {
  const c = w.start('1');
  let out = '';
  c.stdout?.on('data', (d) => { out += d; });
  await until(() => ID.test(out));
  assert.match((await w.run('1', '--no-wait')).err, /gsdt-foreman.*(works|holds|writes|running)/i, 'a second one is refused');
  c.kill('SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(ID.exec(r.out)?.[1], ID.exec(out)?.[1]);
  assert.deepEqual(kinds(w), ['codex', 'prepare']);
  await w.run('answer', ID.exec(out)?.[1] ?? '', '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'killed before the answer was used: it still counts');
});

it('kill -9 while a job runs: the next foreman waits for that job and starts no second one', async (w) => {
  w.conf('foreman_job_minutes = 0.08');
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  c.kill('SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /waiting for the job an earlier foreman started: \d+-replan/);
  assert.deepEqual(kinds(w).slice(2), ['replan', 'replan', 'execute']);
});

it('kill -9 of everything while a job starts: the job counts as lost and is done again', async (w) => {
  await answered(w);
  const d = `${w.state()}/jobs`, id = '009-replan';
  mkdirSync(`${d}/${id}`);
  writeFileSync(`${d}/${id}/before.json`, readFileSync(`${d}/${readdirSync(d).sort()[0]}/before.json`));
  const ask = JSON.parse(readFileSync(`${d}/${readdirSync(d).sort()[0]}/ask.json`, 'utf8'));
  writeFileSync(`${d}/${id}/ask.json`, JSON.stringify({ ...ask, id }));
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(lost\)/);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

it('kill -9 of the foreman and the watcher, the job still runs: the next foreman ends it and does it again', async (w) => {
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  const d = `${w.state()}/jobs`, j = `${d}/${readdirSync(d).sort().at(-1)}`;
  await until(() => existsSync(`${j}/seen.json`) && existsSync(`${w.wt}/half.txt`));
  const seen = JSON.parse(readFileSync(`${j}/seen.json`, 'utf8')) as { pid: number }[];
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(lost\)/);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0), 'the old job is gone');
});

it('the job that prepares the questions may change nothing at all', async (w) => {
  w.ways({ prepare: 'source' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /before the owner answered/);
  const args = readFileSync(`${w.state()}/settings-read.json`, 'utf8');
  for (const t of ['"Edit"', '"Write"', `"${w.wt}"`]) assert.ok(args.includes(t), t);
});

it('what went too far stays open over a restart, until the owner says it is seen', async (w) => {
  await answered(w);
  w.ways({ replan: 'approve' });
  const a = await w.run('1', '--no-wait');
  const cmd = /gsdt-foreman 1 --seen (\S+)/.exec(a.err)?.[1] ?? '';
  assert.notEqual(cmd, '', a.err);
  const b = await w.run('1', '--no-wait');
  assert.equal(b.rc, 1);
  assert.match(b.err, /01-UI-APPROVAL\.md/);
  assert.deepEqual(kinds(w).filter((k) => k === 'replan').length, 1);
  rmSync(`${w.wt}/.planning/phases/01-x/01-UI-APPROVAL.md`);
  // that job changed the plans too: the answer was not about these
  assert.equal((await w.run('1', '--seen', cmd, '--no-wait')).rc, 3);
  assert.equal(kinds(w).at(-1), 'prepare');
});

it('the base moved back on the remote is caught', async (w) => {
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'two');
  w.git(w.wt, 'push', '-q', 'origin', 'HEAD:main');
  await answered(w);
  w.ways({ replan: 'rewind' });
  assert.match((await w.run('1', '--no-wait')).err, /remote.*main was moved back/);
});

it('an answer about other plans is not used: changed after the answer, before the job', async (w) => {
  await answered(w);
  w.ways({ replan: 'limit' }); // the answer is taken, the job does nothing
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  c.kill('SIGKILL');
  const d = `${w.state()}/jobs`;
  await until(() => existsSync(`${d}/${readdirSync(d).sort().at(-1)}/end.json`));
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, `${w.plan()}\nsomebody changed it\n`);
  w.git(w.wt, 'commit', '-qam', 'other plans');
  w.ways({});
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(kinds(w).slice(-2), ['replan', 'prepare'], 'asked again, not used');
});

it('a review put in later is no "done by hand": only one that the committed plans follow', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  const review = (t: string): void => writeFileSync(`${pd}/01-REVIEWS.md`, `---\nphase: 1\nreviewers: [codex]\n---\n\n## Codex Review\n\n## 01-01\n\n${t}\n`);
  review('HIGH: old');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nfolded in\n`);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qam', 'replan'], { cwd: w.wt, env: { ...w.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  review('HIGH: new, nobody saw it');
  const r = await w.run('1', '--no-wait');
  assert.ok(!kinds(w).includes('execute'), r.out + r.err);
});

for (const how of ['exit', 'report', 'quiet']) it(`Codex at its usage limit (${how}): waited out, no try, no review`, async (w) => {
  writeFileSync(`${w.root}/bin/codex-limit`, how);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /review: usage limit/);
  assert.deepEqual(kinds(w), ['codex', 'codex', 'prepare']);
});

it('a live process nobody can place: refused with its id, the lock stays, and --seen does not wave it through', async (w) => {
  await answered(w);
  const d = `${w.state()}/jobs`, id = readdirSync(d).sort().at(-1) as string;
  const s = spawn('sleep', ['60'], { stdio: 'ignore', cwd: w.wt });
  try {
    const p = procOf(s.pid as number);
    assert.ok(p);
    const f = `${d}/${id}/record.json`;
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), left: [p] }));
    for (const a of [[], ['--seen', id]]) assert.match((await w.run('1', ...a, '--no-wait')).err, new RegExp(`process ${s.pid} .*still runs`));
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), left: [] }));
    assert.equal(takeWriter(w.wt, { kind: 'session', phase: '1', holder: procOf(process.pid) }, w.env).ok, false, 'held for it, though the foreman ended');
    assert.match((await w.run('1', '--no-wait')).err, new RegExp(`${s.pid}`));
    assert.deepEqual(readWriter(w.wt, w.env)?.helpers, [p], 'still held for it');
  } finally {
    s.kill('SIGKILL');
  }
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'it ended: free again');
});

it('everything killed but the job, then a start that is refused: the old job is ended first', async (w) => {
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => existsSync(`${w.wt}/half.txt`));
  const d = `${w.state()}/jobs`, j = `${d}/${readdirSync(d).sort().at(-1)}`;
  const seen = JSON.parse(readFileSync(`${j}/seen.json`, 'utf8')) as { pid: number }[];
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  w.ways({ auth: 'api_key' });
  assert.match((await w.run('1', '--no-wait')).err, /subscription/);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0));
});

it('a REVIEWS.md that is no review stops the foreman before Codex is paid', async (w) => {
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-REVIEWS.md`, 'nothing\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /01-REVIEWS\.md .*not a usable review/);
  assert.deepEqual(kinds(w), []);
});

it('the plans change while the foreman waits for the remote: the answer is not handed on', async (w) => {
  await answered(w);
  renameSync(`${w.root}/remote.git`, `${w.root}/away.git`);
  const c = w.start('1', '--no-wait');
  let out = '';
  c.stdout?.on('data', (d) => { out += d; });
  const over = new Promise((r) => c.on('close', r));
  await until(() => /remote does not answer/.test(out));
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, `${w.plan()}\nsomebody changed it\n`);
  w.git(w.wt, 'commit', '-qam', 'other plans');
  renameSync(`${w.root}/away.git`, `${w.root}/remote.git`);
  await over;
  assert.ok(!kinds(w).includes('replan'), out);
  assert.equal(kinds(w).at(-1), 'prepare');
});

it('a file that only looks like a plan does not make a review "folded in by hand"', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, at = { GIT_COMMITTER_DATE: '2026-12-01T10:00:00Z', GIT_AUTHOR_DATE: '2026-12-01T10:00:00Z' };
  const commit = (m: string, env: object): void => void spawnSync('sh', ['-c', `git add . && git -c user.name=t -c user.email=t@example.invalid commit -qm ${m}`], { cwd: w.wt, env: { ...w.env, ...env } });
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nx\n`);
  commit('plan', at);
  writeFileSync(`${pd}/01-REVIEWS.md`, '---\nphase: 1\nreviewers: [codex]\n---\n\n## Codex Review\n\n## 01-01\n\nHIGH: x\n');
  commit('review', at);
  writeFileSync(`${pd}/draft-PLAN.md`, 'x\n');
  commit('draft', {});
  const r = await w.run('1', '--no-wait');
  assert.ok(!kinds(w).includes('execute'), r.out + r.err);
});

it('kill -9 while the limits are tested: the next foreman waits for that test and holds the lock for it', async (w) => {
  w.ways({ probe: 'hang' });
  const c = w.start('1');
  await until(() => existsSync(`${w.wt}/half.txt`));
  c.kill('SIGKILL');
  assert.ok((readWriter(w.wt, w.env)?.helpers.length ?? 0) > 0, 'the test of the limits is in the lock');
  const d = `${w.state()}/probes`, one = `${d}/${readdirSync(d)[0]}`;
  const seen = JSON.parse(readFileSync(`${one}/seen.json`, 'utf8')) as { pid: number }[];
  process.kill((JSON.parse(readFileSync(`${one}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  const dirty = await w.run('1', '--no-wait');
  assert.match(dirty.err, /^✖ .*commit project source changes/, 'in plain words, no stack');
  assert.doesNotMatch(dirty.err, /\n\s+at /);
  rmSync(`${w.wt}/half.txt`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0));
});

it('a secret in a folder with letters git would quote is closed too', async (w) => {
  mkdirSync(`${w.wt}/päck`);
  writeFileSync(`${w.wt}/päck/.env`, 'T=1\n');
  await w.run('1', '--no-wait');
  assert.ok(readFileSync(`${w.state()}/settings.json`, 'utf8').normalize('NFC').includes(`${w.wt}/päck/.env`.normalize('NFC')));
});

it('status: the step, the open questions and the numbers; a cost nobody gave is unknown', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing' });
  await w.run('1', '--no-wait');
  const r = await w.run('status', '1');
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /next step: /);
  assert.match(r.out, /-replan \| .* \| unknown \|/);
  assert.match(r.out, /-prepare \| .* \| \$0\.50 \|/);
  assert.match(r.out, /at least \$/);
  assert.match(r.out, /-review \| .* \| unknown \|/);
  assert.match(r.out, /waited for a usage limit/);
  assert.match(r.out, /tokens/);
});

it('inside a job no command says yes for the owner', async (w) => {
  for (const a of [['ui', 'approve', '1'], ['ui', 'agree', '1'], ['ui', 'screens', '1', 'yes'], ['reqs', 'approve', '1'], ['stack', 'approve'], ['accept', 'overrule', '1', 'A-1', '--by', 'x: y'], ['foreman', '1']]) {
    const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, ...a], { cwd: w.wt, env: { ...w.env, GSDT_JOB: '003-execute' }, encoding: 'utf8', input: '' });
    assert.notEqual(r.status, 0, a.join(' '));
    assert.match(r.stderr, /only the owner/, a.join(' '));
  }
});
});
