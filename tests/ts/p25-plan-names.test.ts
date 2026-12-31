// tests/ts/p25-plan-names.test.ts — src/plan-names.ts: the list that code puts before the plans of a phase in groups: what stands in
// two or more plans, who makes it, every task that names it, and each address with its tasks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addressesOf, namesOf, questionLine, questionsOf } from '../../src/plan-names.ts';
import type { Question } from '../../src/plan-names.ts';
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

/** a task that changes these files */
const on = (id: string, action: string, files: string[], o: object = {}): object => ({ ...task(id, action), files: files.map((path) => ({ path, change: 'modify', what: '' })), ...o });
const R = 'server/routes.ts';
const locks = (): PlanData => data(on('01.1', 'GET /api/books, locked: true.', [R]), on('02.1', 'POST /api/books, locked: true.', [R]), on('03.1', 'PUT /api/books/:id, locked: true.', [R]), on('04.1', 'DELETE /api/books/:id.', [R]), on('05.1', 'POST /api/books/:id/lend.', [R], { proves: [{ ids: [], by: 'a test', start: '', expect: 'locked: true is asked' }] }), on('06.1', 'A page.', ['web/page.ts']), on('07.1', 'Another page.', ['web/other.ts']));

test('a question names the tasks of one kind that have a name, and each one that has not', () => {
  const { rows, out } = questionsOf(locks()), q = rows.find((x) => x.name === 'locked: true');
  assert.deepEqual([q?.id, q?.kind, q?.has, q?.silent], ['Q1', `change ${R}`, ['01.1', '02.1', '03.1'], [{ task: '04.1', inTests: false }, { task: '05.1', inTests: true }]]);
  assert.equal(out, 0);
  assert.equal(questionLine(q as Question), `Q1 locked: true: of the 5 tasks that change ${R}, 3 name it (01.1, 02.1, 03.1). These do not: 04.1, 05.1 (only in a test of it).`);
});

test('no question where nobody is silent, where a kind says nothing, and for everyday words that nobody makes', () => {
  const all = ['01.1', '02.1', '03.1'].map((id) => on(id, 'GET /api/books, locked: true.', [R]));
  assert.deepEqual(questionsOf(data(...all, on('04.1', 'A page.', ['a.ts']), on('05.1', 'A page.', ['b.ts']))).rows, [], 'each has it');
  const few = data(on('01.1', 'locked: true', [R]), on('02.1', 'x', [R]), on('03.1', 'x', [R]), on('04.1', 'x', [R]), on('05.1', 'locked: true', ['a.ts']), on('06.1', 'x', ['b.ts']));
  assert.deepEqual(questionsOf(few).rows, [], 'one of four is no pattern');
  const words = data(on('01.1', 'It is `newer`.', [R]), on('02.1', 'It is `newer`.', [R]), on('03.1', 'x', [R]), on('04.1', 'x', ['a.ts']), on('05.1', 'x', ['b.ts']));
  assert.deepEqual(questionsOf(words).rows, []);
});

test('the kinds: an address, one that writes, a screen, a stored thing', () => {
  const hard = (kind: string): object => ({ hard: [{ kind, names: ['x'], cases: [] }] }), other = [on('08.1', 'x', ['y1.ts']), on('09.1', 'x', ['y2.ts']), on('10.1', 'x', ['y3.ts'])];
  const kind = (...ts: object[]): string | undefined => questionsOf(data(...ts, ...other)).rows.find((x) => x.name === 'locked: true')?.kind;
  assert.equal(kind(on('01.1', 'POST /a, locked: true', ['1.ts']), on('02.1', 'PUT /b, locked: true', ['2.ts']), on('03.1', 'DELETE /c', ['3.ts']), on('04.1', 'GET /d', ['4.ts'])), 'have an address that writes');
  assert.equal(kind(on('01.1', 'GET /a, locked: true', ['1.ts']), on('02.1', 'PUT /b, locked: true', ['2.ts']), on('03.1', 'GET /c', ['3.ts'])), 'have an address');
  assert.equal(kind(...['01.1', '02.1'].map((id) => on(id, 'locked: true', [`${id}.ts`], hard('screen'))), on('03.1', 'x', ['3.ts'], hard('screen'))), 'change a screen');
  assert.equal(kind(...['01.1', '02.1'].map((id) => on(id, 'locked: true', [`${id}.ts`], hard('write'))), on('03.1', 'x', ['3.ts'], hard('write'))), 'change a stored thing');
});

test('the most questions: rules that are asked for by name come first, and what found no room is counted', () => {
  const d = locks(), more = structuredClone(d);
  for (const [i, p] of more.plans.entries()) if (i < 3) (p.tasks[0] as { action: string }).action += ' Calls saveRow(x), readRow(x) and dropRow(x).';
  const every = questionsOf(more), few = questionsOf(more, 3);
  assert.equal(every.rows.length, 4);
  assert.deepEqual([few.rows.map((x) => x.name), few.out], [['locked: true'], 3]);
});
