// tests/ts/p25-plan-names.test.ts — src/plan-names.ts: the list that code puts before the plans of a phase in groups: what stands in
// two or more plans, who makes it, every task that names it, and each address with its tasks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addressesOf, namesList, namesOf } from '../../src/plan-names.ts';
import type { PlanData } from '../../src/planner.ts';

const task = (id: string, action: string, creates: string[] = [], what = ''): object => ({ id, name: `Task ${id}`, files: [{ path: 'src/x.ts', change: 'modify', what }], read_first: [], creates, test_first: '', action, proves: [], hard: [], checks: [], done: [], by_hand: [] });
const data = (...tasks: object[]): PlanData => {
  const ids = [...new Set(tasks.map((t) => (t as { id: string }).id.split('.')[0] as string))];
  return { plans: ids.map((id) => ({ id, title: '', objective: '', depends_on: [], truths: [], links: [], wave: 1, tasks: tasks.filter((t) => (t as { id: string }).id.startsWith(`${id}.`)) })), risks: [], threats: [], new_packages: [], assumptions: [], out_of_scope: [], answers: [] } as unknown as PlanData;
};
const row = (d: PlanData, name: string): object | undefined => { const r = namesOf(d).find((x) => x.name === name); return r === undefined ? undefined : { made: r.made, at: r.at }; };

test('a name of two plans: its maker and every task that has it; a name of one plan is no row', () => {
  const d = data(task('01.1', 'Writes the rows with saveRow(db, row).', ['saveRow(db, row)', 'onlyHere()']), task('01.2', 'Calls onlyHere().'), task('02.1', 'Goes through saveRow for each line.'), task('03.1', 'resaveRow() is another one.'));
  assert.deepEqual(row(d, 'saveRow'), { made: ['01.1'], at: ['01.1', '02.1'] });
  assert.equal(row(d, 'onlyHere'), undefined);
  assert.equal(row(d, 'resaveRow'), undefined);
});

test('a call that nobody says it makes is a row too', () => {
  const d = data(task('01.1', 'Ends with closeBook().'), task('02.1', 'Also closeBook(now).'));
  assert.deepEqual(row(d, 'closeBook'), { made: [], at: ['01.1', '02.1'] });
});

test('a switch that is set by name is a row of its own; another value is another row', () => {
  const d = data(task('01.1', 'A job may say locked: true; then it waits.'), task('02.1', 'The job for bills, locked: true.'), task('03.1', 'The job for names.'), task('04.1', 'Here locked: false.'));
  assert.deepEqual(row(d, 'locked: true'), { made: [], at: ['01.1', '02.1'] });
  assert.equal(row(d, 'locked: false'), undefined);
});

test('an attribute, a command option and a name in backticks', () => {
  const d = data(task('01.1', 'Each list has role="list". The tool gets --quiet. The key is `list.empty`.'), task('02.1', 'It has role="list", runs with --quiet and says `list.empty`.'));
  for (const n of ['role="list"', '--quiet', 'list.empty']) assert.deepEqual(row(d, n), { made: [], at: ['01.1', '02.1'] }, n);
});

test('what a task changes in a file counts, words of a sentence do not', () => {
  const d = data(task('01.1', 'Price: true cost. Do it (now).', ['total()']), task('02.1', 'It is (now) done.', [], 'uses total()'));
  assert.deepEqual(namesOf(d).map((x) => x.name), ['total']);
});

test('a name that is also a plain word counts only where it stands as code', () => {
  const d = data(task('01.1', 'Makes it.', ['walk(steps)']), task('02.1', 'The walk is long.'), task('03.1', 'Calls walk(3).'), task('04.1', 'Uses `walk` twice.'), task('05.1', 'Then page.walk is set.'));
  assert.deepEqual(row(d, 'walk'), { made: ['01.1'], at: ['01.1', '03.1', '04.1', '05.1'] });
});

test('an address with its number in brackets is the same address', () => {
  const d = data(task('01.1', 'GET /api/books/(id)/pages (new).'), task('02.1', 'GET /api/books/:id/pages again, GET /api/books/&lt;id>/pages too.'));
  assert.deepEqual(addressesOf(d), [{ address: 'GET /api/books/:id/pages', at: ['01.1', '02.1'] }]);
});

test('each address with its tasks, also one of a single plan; several methods are several addresses', () => {
  const d = data(task('01.1', 'Adds GET /api/books/:id.'), task('02.1', 'Routes: PUT and DELETE /api/books/:id, POST /api/books.'), task('02.2', 'POST /api/books answers 201.'));
  assert.deepEqual(addressesOf(d), [
    { address: 'GET /api/books/:id', at: ['01.1'] }, { address: 'PUT /api/books/:id', at: ['02.1'] }, { address: 'DELETE /api/books/:id', at: ['02.1'] }, { address: 'POST /api/books', at: ['02.1', '02.2'] },
  ]);
});

test('the list as text: every row has a number, the addresses stand below', () => {
  const l = namesList(data(task('01.1', 'locked: true. GET /api/books', ['saveRow()']), task('02.1', 'saveRow() with locked: true.')));
  assert.equal(l.text, 'N1 saveRow: made in 01.1; in 01.1, 02.1\nN2 locked: true: no task says it makes it; in 01.1, 02.1\n\nAddresses:\nGET /api/books: 01.1');
  assert.deepEqual([l.rows.map((r) => r.id), l.out], [['N1', 'N2'], 0]);
  assert.deepEqual(namesList(data(task('01.1', 'Nothing.'))), { rows: [], text: '', out: 0 });
});

test('a list over its limit loses the names of the fewest plans, never a switch, and says how many', () => {
  const many = Array.from({ length: 30 }, (_x, i) => `helperNumber${i}()`), d = data(task('01.1', `locked: true ${many.join(' ')} wide()`, many), task('02.1', `locked: true ${many.join(' ')} wide()`), task('03.1', 'wide()'));
  const l = namesList(d, 600), all = namesList(d);
  assert.ok(l.text.length <= 700, String(l.text.length));
  assert.equal(all.out, 0);
  assert.deepEqual([l.rows.some((r) => r.name === 'locked: true'), l.rows.some((r) => r.name === 'wide'), l.rows.length + l.out], [true, true, 32]);
  assert.match(l.text, new RegExp(`${l.out} more names stand in two or more plans and are not in this list`));
});
