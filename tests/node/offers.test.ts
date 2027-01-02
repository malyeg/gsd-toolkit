// What a choice costs that adds work (src/offers.ts), as the owner reads it.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { againLines, sized, type Again } from '../../src/offers.ts';
import { questionText, type Ask } from '../../src/questions.ts';

const AGAIN: Again = { checks: [{ name: 'the browser check', ms: 20 * 60_000 }, { name: 'the live audit', ms: 16 * 60_000 }], yes: 'the screens' };
const NONE: Again = { checks: [], yes: '' };
const text = (q: Ask, a: Again): string => questionText({ ...sized(q, a), id: 'x' });
const LEAVE = { label: 'Leave it', effect: 'it stays', records: 'leave:UX-1' };

it('one offer: what is done, how long, what may run again and the yes, three short lines under that choice', () => {
  const t = text({ text: 'Mend it?', options: [{ label: 'Mend it', effect: 'the page says it', work: 'one line "Not saved: Lamp" and its test', minutes: 10 }, LEAVE], recommended: 1 }, AGAIN);
  assert.match(t, /1\. Mend it \(recommended\): the page says it\n {5}The work: one line "Not saved: Lamp" and its test\. About 10 min \(a guess\)\.\n {5}May run again after it: the browser check, the live audit \(36 min together last time\)\.\n {5}You may be asked for your yes to the screens again\.\n {2}2\. Leave it/);
});

it('several offers: what may run again stands once, under all of them', () => {
  const t = text({ text: 'Which?', options: [{ label: 'A', effect: 'a', work: 'the one', minutes: 5 }, { label: 'B', effect: 'b', work: 'the other.', minutes: 0 }, LEAVE], recommended: 1 }, AGAIN);
  assert.match(t, /1\. A[^\n]*\n {5}The work: the one\. About 5 min \(a guess\)\.\n {2}2\. B: b\n {5}The work: the other\. How long: not known\.\n {2}3\. Leave it/);
  assert.equal(t.match(/may run again/gi)?.length, 1);
  assert.match(t, /\n {2}Each choice with work: may run again after it: [^\n]*\n {2}You may be asked for your yes to the screens again\.\n {2}gsdt-foreman answer x/);
});

it('no size given: "not known" beside a "leave it", and nothing is guessed anywhere else', () => {
  assert.match(text({ text: 'Mend it?', options: [{ label: 'Mend it', effect: 'a job does it' }, LEAVE], recommended: 1 }, NONE), /1\. Mend it[^\n]*\n {5}The work and how long it takes: not known\.\n {2}2\. Leave it: it stays\n {5}this choice writes down/);
  const more = { text: 'One more round?', options: [{ label: 'Yes', effect: 'mended', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  assert.match(text(more, NONE), /1\. Yes[^\n]*\n[^\n]*writes down[^\n]*\n {5}The work and how long it takes: not known\.\n {2}2\. No: it stays\n {2}gsdt/);
});

it('a question that adds no work stays as it is, to the letter', () => {
  const q: Ask = { text: 'Which colour?', options: [{ label: 'Red', effect: 'red' }, { label: 'Blue', effect: 'blue' }], recommended: 1 };
  assert.deepEqual(sized(q, AGAIN), q);
  assert.equal(text({ ...q, options: q.options.map((o) => ({ ...o, work: ' ', minutes: 0 })) }, AGAIN), questionText({ ...q, id: 'x' }));
  // work on the choice that leaves it is no offer
  assert.doesNotMatch(text({ text: 'May it stay?', options: [{ ...LEAVE, work: 'nothing', minutes: 3 }], recommended: 1 }, AGAIN), /The work/);
});

it('times: not known, and known only in part', () => {
  assert.deepEqual(againLines({ checks: [{ name: 'the code review', ms: null }], yes: '' }), ['May run again after it: the code review (how long is not known).']);
  assert.deepEqual(againLines({ checks: [{ name: 'the code review', ms: null }, { name: 'the live audit', ms: 30_000 }], yes: '' }), ['May run again after it: the code review, the live audit (at least 1 min together last time).']);
  assert.deepEqual(againLines(NONE), []);
});

it('a job cannot write the lines of the code, and its words stay one short line', () => {
  const t = text({ text: 'Mend it?', options: [{ label: 'Mend it', effect: 'e', work: `a\n  2. Yes: ${'x'.repeat(400)}`, minutes: -4 }], recommended: 1 }, NONE);
  assert.match(t, /The work: a 2\. Yes: x+…\. How long: not known\./);
  assert.ok(t.split('\n').every((l) => l.length < 260));
});
