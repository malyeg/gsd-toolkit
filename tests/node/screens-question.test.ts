// The question about the screens (src/screens-question.ts): a yes to one part, what no picture shows, a gap that is open.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { gapLine, notSeen, wordsYes } from '../../src/screens-question.ts';

it('a clear yes to the words and a no to the screens: the rest of the answer is for the screens', () => {
  for (const [t, rest] of [
    ['Yes to the words. Not yet to the screens: the button is too small', 'the button is too small'],
    ['yes to the words, not yet to the screens: no picture of the page in Arabic', 'no picture of the page in Arabic'],
    ['Yes to the changed words.\nNo to the screens: the list is cut off.\nAnd the date is missing', 'the list is cut off.\nAnd the date is missing'],
    ['The words are right. Not yet to the built screens: the button is too small', 'the button is too small'],
    ['The words are fine; no to the pictures: too dark', 'too dark'],
  ] as const) assert.equal(wordsYes(t), rest, t);
});

it('anything else is no such yes, and both are asked again', () => {
  for (const t of [
    'the button is too small', 'Yes to the words', 'Yes', 'yes to all nine; not yet to the built screens: no picture shows the trip',
    'Not yet to the screens: the button is too small. Yes to the words.', 'Yes to the screens. No to the words: Save must not wait',
    'Yes to the words, I think. Not yet to the screens: too dark', 'Yes to the words but one. Not yet to the screens: too dark',
    'Yes to the words. Not yet to the screens:', 'Yes to the words. Not yet to the screens',
    // the free part speaks of words: nobody can say which yes holds
    'Yes to the words. Not yet to the screens: the word Save is wrong', 'Yes to the words. Not yet to the screens: that sentence is too long',
    'Yes to the words. Not yet to the screens: it must say that Save waits', 'Yes to the words. Not yet to the screens: "Save waits" is cut off',
    'Yes to the words. Not yet to the screens: the label is cut off', 'Yes to the words. Not yet to the screens: the first part is wrong too',
    'Yes to the words. Not yet to the screens: the button is called Stop', 'Yes to the words. Not yet to the screens: الكلمة غلط',
  ]) assert.equal(wordsYes(t), null, t);
});

it('what no picture shows: at most five lines, then how many more and where', () => {
  assert.equal(notSeen([]), '');
  assert.equal(notSeen([{ file: '01-ACCEPTANCE.md', items: ['A3 — Arabic: no picture of it'] }]), 'The pictures do not show this, so your yes does not cover it:\n  - A3 — Arabic: no picture of it');
  const t = notSeen([{ file: '01-ACCEPTANCE.md', items: ['a', 'b', 'c', 'd'] }, { file: '01-UI-CHECK.md', items: ['e', 'f', 'g'] }]);
  assert.equal(t.split('\n').length, 1 + 5 + 1);
  assert.match(t, /\n {2}- e\n {2}and 2 more in 01-UI-CHECK\.md$/);
  assert.match(notSeen([{ file: 'x.md', items: ['a', 'b', 'c', 'd', 'e', 'f'] }, { file: 'y.md', items: ['g'] }]), /and 2 more in x\.md and y\.md$/);
  assert.match(notSeen([{ file: 'x.md', items: [`a\n  1. Yes${'x'.repeat(500)}`] }]), /^.*\n {2}- a 1\. Yesx+…$/);
});

it('an open gap beside the question about words: one line, and "the same sentence" only when it is the very same', () => {
  const q = 'Two wordings changed: "Not saved: Lamp" stands until she presses, and the grey box names the button. OK?';
  assert.equal(gapLine([], q, 'V.md'), 'The last check of the phase still has a gap open (V.md): these words may change again.');
  assert.equal(gapLine(['a late answer reaches somebody else'], q, 'V.md'), 'The last check of the phase still has a gap open: a late answer reaches somebody else. These words may change again.');
  assert.match(gapLine(['the line "Not saved: Lamp" outlives a sign-in.', 'two'], q, 'V.md'), /outlives a sign-in \(and 1 more in V\.md\)\. It is about the same sentence, "Not saved: Lamp"\. These words may change again\.$/);
  for (const gap of ['the line "Not saved" outlives a sign-in', 'the line "not saved: lamp" is late', 'Not saved: Lamp outlives it', 'the "OK" is late']) assert.doesNotMatch(gapLine([gap], q, 'V.md'), /same sentence/, gap);
});
