// gsdt-plan (experimental, src/planner.ts + src/commands/plan.ts): what a phase must prove, the checks in
// code (each condition flipped), the waves, the merge of a revision, the PLAN.md shape, the ROADMAP lines,
// the review findings, the tokens of a resumed run; then the command end to end with a stub `claude` and a
// stub `gsd_run` (never a real one).
// Run: node --test tests/ts/p21-planner.test.ts
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, sh, tmp, write } from './helpers.ts';
import { leftList, changedFor, findingsMost, firstMinutes, planNamed, plansTogether, planProblems, CHANGE_SCHEMA, HARD, MAX, PLAN_SCHEMA, withPages, groupsAhead, phaseItemsOn, answerEffort, answerPrompt, arrange, bothWays, changeHidden, changedText, checkPlan, forCritic, lastCommit, ledgerOf, ledgerRounds, longFiles, mergePlan, oldLedger, overWords, packFiles, phaseItems, plannerPrompt, readerPrompt, renderLedgerFile, renderPlans, repoFacts, reviewFindings, roadmapWithPlans, samePlan, secondLook, usageOf, usesChanged, reviewRead } from '../../src/planner.ts';
import type { Item, PlanCtx, PlanData } from '../../src/planner.ts';
import { cutLong, cutPlan, trueHeads } from '../../src/plan-cut.ts';
import { plansHash } from '../../src/common.ts';
import { lastLookText } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { joinParts, bigGroups, checkGroups, groupLimits, groupsPrompt, groupsFrom, oneAnswer, openId, idsIn, madeWhere, plannedGroups, readGroups, renderGroups, goneHits, goneNames } from '../../src/plan-groups.ts';
import { groupReview, readRounds, roundMark, roundsRead } from '../../src/group-review.ts';
import { unanswered } from '../../src/findings.ts';
import { exampleCoverage } from '../../src/domain.ts';
import { guardArgv } from '../../src/guard.ts';
import { readWriter } from '../../src/writer-lock.ts';
import { cli as gsdCli, planOpen, reviewsProblem, wordCount } from '../../src/common.ts';

// ── a small project in no particular language ───────────────────────────────

const ROADMAP = `# Roadmap

- [ ] **Phase 1: Old**
- [ ] **Phase 2: Discounts**

### Phase 1: Old

**Requirements**: OLD-01

### Phase 2: Discounts

**Goal:** A clerk can give a discount.
**Requirements**: [DISC-01, DISC-02]
**Success Criteria** (what must be TRUE):

1. A clerk sees the new price.

**Plans**: TBD
**UI hint**: no

## Progress

| Phase | Plans Complete | Status |
|---|---|---|
| 2. Discounts | 0/TBD | Not started |
`;
const REQS = `# Requirements

- [ ] **DISC-01**: A clerk gives 10% off.
- [ ] **DISC-02**: A discount never goes below zero.
- [ ] **OTHER-01**: Not this phase.

| Requirement | Phase |
|---|---|
| DISC-01 | Phase 2 |
`;
const SPEC = `# Phase 2 — Discounts

## Acceptance Criteria

- [ ] The new price shows at once.

## Edge Coverage

| Category | Requirement | Status | Resolution / Reason |
|---|---|---|---|
| zero price | R1 | ✅ covered | EX-2 |
| huge price | R1 | 🧪 backstop | a price of ten million |
| rounding | R1 | ⛔ dismissed | whole cents only |

## Prohibitions

| Prohibition (must-NOT statement) | Requirement | Status | Verification / Reason |
|---|---|---|---|
| Must not change the stored price | R1 | resolved | test — read it back |
| Must not email | R1 | dismissed | no email here |

## Rule trace

- EX-1: Ada gives 10% off 50.00 and sees 45.00 — not: 40.00
- EX-2: Ben gives 10% off 0.00 and sees 0.00 — not: an error
`;
const CONTEXT = `# Context

<decisions>

- **D-01:** Round half up.
- **D-02 [informational]:** The clerk is the only user.

### Claude's Discretion

- **D-03:** The name of the function.

</decisions>
`;
const FILES: Record<string, string> = {
  'app/prices.py': 'def price(item):\n    return item["price"]\n',
  'app/report.py': 'from app.prices import price\n',
  'tests/test_prices.py': 'def test_price():\n    assert True\n',
  'pyproject.toml': '[project]\nname = "shop"\n',
  '.gitignore': 'out/\n',
};

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const task = (o: Any = {}): Any => ({
  id: '1.1',
  name: 'Give a discount',
  files: [{ path: 'app/prices.py', change: 'modify', what: 'the discount() rule' }, { path: 'tests/test_discount.py', change: 'create', what: 'the worked examples' }],
  read_first: ['app/report.py'],
  test_first: 'test_ten_percent_off fails: discount() does not exist yet',
  action: 'Add discount(price_cents, percent) to app/prices.py. It takes whole cents, rounds half up and never returns less than 0. Leave price() as it is.',
  creates: ['discount(price_cents, percent)'],
  proves: [{ ids: ['DISC-01', 'DISC-02', 'EX-1', 'EX-2', 'D-01', 'AC#1', 'EDGE#1', 'EDGE#2', 'NOT#1'], by: 'test_ten_percent_off', start: 'a price of 5000 cents, 10 percent', expect: 'discount() returns 4500' }],
  hard: [],
  checks: [{ command: 'python -m pytest tests/test_discount.py', fails_when: 'non-zero exit, or "no tests ran"' }],
  done: ['discount(5000, 10) is 4500'],
  by_hand: [],
  ...o,
});
const plan = (o: Any = {}): Any => ({
  id: '1', title: 'Give a discount at the till', objective: 'A clerk gives a discount and sees the new price.', depends_on: [],
  truths: ['A clerk who gives 10% off 50.00 sees 45.00.'],
  links: [{ from: 'app/report.py', to: 'app/prices.py', via: 'price()' }],
  tasks: [task()], ...o,
});
const good = (o: Any = {}): PlanData => ({
  plans: [plan()],
  risks: [{ id: 'R1', kind: 'caller', finding: 'the report calls price()', where: 'app/report.py:1', task: '', dismissed: 'price() keeps its signature and its result' }],
  threats: [{ boundary: 'clerk input', category: 'Tampering', component: 'discount()', severity: 'medium', mitigation: 'refuse a percent outside 0 to 100', task: '1.1', accepted: '' }],
  new_packages: [], assumptions: [], out_of_scope: ['coupons'], answers: [], ...o,
}) as PlanData;

const items = (): Item[] => phaseItems({ n: '2', roadmap: ROADMAP, requirements: REQS, spec: SPEC, context: CONTEXT, layout: '' });
const ctx = (o: Any = {}): PlanCtx => {
  const files = new Map(Object.entries(FILES).map(([k, v]) => [k, v.split('\n').length - 1]));
  return {
    pages: [], items: items(), exists: (p: string) => files.has(p) || p === 'app' || p === 'tests', lines: (p: string) => files.get(p) ?? null,
    ignored: (p: string) => p.startsWith('out/'), scripts: null, tdd: true, security: true, ask: [], ...o,
  } as PlanCtx;
};
const problems = (d: PlanData, o: Any = {}): string[] => checkPlan(arrange(d).data, ctx(o));
const one = (d: PlanData, re: RegExp, o: Any = {}): void => {
  const p = problems(d, o);
  assert.ok(p.some((x) => re.test(x)), `no problem matches ${re}: ${JSON.stringify(p, null, 1)}`);
};
const withTask = (o: Any): PlanData => good({ plans: [plan({ tasks: [task(o)] })] });

// ── what the phase must prove ───────────────────────────────────────────────

test('phaseItems: the requirements of this phase, the examples, decisions, criteria, edges and must-nots', () => {
  const got = items();
  assert.deepEqual(got.map((i) => i.id), ['DISC-01', 'DISC-02', 'EX-1', 'EX-2', 'D-01', 'AC#1', 'EDGE#1', 'EDGE#2', 'NOT#1']);
  assert.equal(got[0]!.text, 'A clerk gives 10% off.');
  assert.match(got[2]!.text, /sees 45\.00 — not: 40\.00/);
  assert.equal(got.find((i) => i.id === 'EDGE#2')!.backstop, true);
  assert.equal(got.find((i) => i.id === 'NOT#1')!.text, 'Must not change the stored price');
});

test('phaseItems: no SPEC: the success criteria of the ROADMAP; the walks of a LAYOUT; no requirement line', () => {
  const noSpec = phaseItems({ n: '02', roadmap: ROADMAP, requirements: REQS, spec: '', context: '', layout: '## Tasks\n\n### T1: Give a discount\nstart: /\n' });
  assert.deepEqual(noSpec.map((i) => i.id), ['DISC-01', 'DISC-02', 'SC#1', 'T1']);
  const none = phaseItems({ n: '2', roadmap: '### Phase 2: x\n\n**Requirements**: TBD\n', requirements: '', spec: '', context: '', layout: '' });
  assert.deepEqual(none, []);
});

// ── the checks in code ──────────────────────────────────────────────────────

test('checkPlan: a good plan has no problem', () => assert.deepEqual(problems(good()), []));

test('checkPlan: an id nothing proves, an id that does not exist, a proof with no check named', () => {
  one(withTask({ proves: [{ ids: ['DISC-01', 'DISC-02', 'EX-1', 'D-01', 'AC#1', 'EDGE#1', 'EDGE#2', 'NOT#1'], by: 'x test' }] }), /EX-2.*(no task|nothing) proves/);
  one(withTask({ proves: [...task().proves, { ids: ['EX-9'], by: 'x test' }] }), /EX-9.*not one of/);
  one(withTask({ proves: [{ ids: task().proves[0].ids, by: '' }] }), /1\.1.*by/);
});

test('checkPlan: files: a modified one exists, a created one does not, paths stay in the repo and out of ignored folders', () => {
  one(withTask({ files: [{ path: 'app/nope.py', change: 'modify', what: 'x' }] }), /app\/nope\.py.*does not exist/);
  one(withTask({ files: [{ path: 'app/prices.py', change: 'create', what: 'x' }] }), /app\/prices\.py.*already exists/);
  one(withTask({ files: [{ path: '../x.py', change: 'create', what: 'x' }] }), /\.\.\/x\.py.*path/);
  one(withTask({ files: [{ path: '/etc/x', change: 'create', what: 'x' }] }), /\/etc\/x.*path/);
  one(withTask({ files: [{ path: 'app/*.py', change: 'modify', what: 'x' }] }), /app\/\*\.py.*path/);
  one(withTask({ files: [{ path: 'out/x.py', change: 'create', what: 'x' }] }), /out\/x\.py.*ignored/);
  one(withTask({ files: [{ path: '.planning/STATE.md', change: 'modify', what: 'x' }] }), /\.planning\/STATE\.md/);
  one(withTask({ files: [] }), /1\.1.*no file/);
  one(withTask({ read_first: ['app/ghost.py'] }), /app\/ghost\.py.*read_first.*does not exist|read_first.*app\/ghost\.py/);
});

test('checkPlan: a later task may modify a file an earlier one makes, only when the order is sure', () => {
  const second = (o: Any = {}): Any => plan({
    id: '2', title: 'Show it', depends_on: ['1'],
    tasks: [task({ id: '2.1', files: [{ path: 'tests/test_discount.py', change: 'modify', what: 'more' }], creates: [], proves: [{ ids: ['DISC-02'], by: 'the same test', start: 'a price of 5000 cents', expect: '4500' }] })], ...o,
  });
  assert.deepEqual(problems(good({ plans: [plan(), second()] })), []);
  one(good({ plans: [plan(), second({ depends_on: [], tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], read_first: ['tests/test_discount.py'], proves: [{ ids: ['DISC-02'], by: 'x test' }] })] })] }), /tests\/test_discount\.py/);
  one(good({ plans: [plan(), second({ tasks: [task({ id: '2.1' })] })] }), /tests\/test_discount\.py.*(twice|already)/);
});

test('checkPlan: dependencies are known and have no circle', () => {
  one(good({ plans: [plan({ depends_on: ['7'] })] }), /depends_on.*7/);
  const b = plan({ id: '2', depends_on: ['1'], tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] });
  one(good({ plans: [plan({ depends_on: ['2'] }), b] }), /circle/);
});

test('arrange: waves come from depends_on; two plans of a wave that share a file are put in order', () => {
  const p2 = plan({ id: '2', tasks: [task({ id: '2.1', files: [{ path: 'app/prices.py', change: 'modify', what: 'x' }] })] });
  const p3 = plan({ id: '3', tasks: [task({ id: '3.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] });
  const a = arrange(good({ plans: [plan(), p2, p3] }));
  assert.deepEqual(a.data.plans.map((p) => [p.id, p.wave, p.depends_on]), [['01', 1, []], ['02', 2, ['01']], ['03', 1, []]]);
  assert.deepEqual(a.ordered, ['02 after 01 (both change app/prices.py)']);
});

test('checkPlan: every task has a check that can run, ends by itself and says how it fails', () => {
  const c = (command: string, fails_when = 'non-zero exit'): PlanData => withTask({ checks: [{ command, fails_when }] });
  one(withTask({ checks: [] }), /1\.1.*no check/);
  for (const bad of ['', 'TBD', 'manual', 'Check that it looks right', 'MISSING — later']) one(c(bad), /1\.1.*(runnable|command)/);
  one(c('npx vitest --watch'), /watch/);
  one(c('python -m pytest tests/test_ghost.py'), /tests\/test_ghost\.py/);
  one(c('npm run nope'), /nope/, { scripts: new Set(['test']) });
  assert.deepEqual(problems(c('npm run test'), { scripts: new Set(['test']) }), []);
  assert.deepEqual(problems(c('curl -sf http://127.0.0.1:8000/health && grep -q "a/b.c" app/prices.py')), []);
  for (const f of ['', 'TBD', 'the command fails', 'n/a']) one(c('python -m pytest', f), /fails_when/);
});

test('checkPlan: a risk is tied to a task or dismissed with a reason, and its place is real', () => {
  const r = (o: Any): PlanData => good({ risks: [{ ...(good().risks as Any)[0], ...o }] });
  one(r({ dismissed: '' }), /R1.*(task|reason)/);
  one(r({ dismissed: 'ok' }), /R1.*reason/);
  one(r({ task: '9.9', dismissed: '' }), /R1.*9\.9/);
  one(r({ where: 'app/ghost.py:3' }), /R1.*app\/ghost\.py/);
  one(r({ where: 'app/report.py:400' }), /R1.*400/);
  one(r({ where: '' }), /R1.*where/);
  assert.deepEqual(problems(r({ dismissed: '', task: '1.1' })), []);
  assert.deepEqual(problems(r({ where: 'app/report.py:1, tests/test_prices.py:1-2' })), []);
});

test('checkPlan: sizes are sane, no placeholder, no code block, a requirement per plan, tests first', () => {
  one(good({ plans: [] }), /no plan/);
  one(good({ plans: [plan({ tasks: [] })] }), /no task/);
  one(good({ plans: [plan({ tasks: [1, 2, 3, 4, 5].map((i) => task({ id: `1.${i}`, files: [{ path: 'app/prices.py', change: 'modify', what: 'x' }] })) })] }), /5 tasks/);
  one(withTask({ action: 'Do it.' }), /action.*short/);
  one(withTask({ action: 'x'.repeat(9000) }), /action.*long/);
  one(withTask({ action: `${task().action}\n\`\`\`py\nx\n\`\`\`` }), /code block/);
  one(withTask({ action: `${task().action} TODO: decide the name.` }), /TODO/);
  one(withTask({ done: [] }), /done/);
  one(withTask({ test_first: '' }), /test_first/);
  assert.deepEqual(problems(withTask({ test_first: '' }), { tdd: false }), []);
  assert.deepEqual(problems(withTask({ test_first: 'none: only words change' })), []);
  one(good({ plans: [plan({ truths: [] })] }), /truth/);
  one(good({ plans: [plan(), plan({ id: '2', tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], proves: [{ ids: ['EX-1'], by: 'x test' }] })] })] }), /02.*requirement/);
  one(good({ plans: [plan(), plan()] }), /twice/);
});

test('checkPlan: a plan has no more words than its builder can hold, counted in the file it reads', () => {
  const two = good({ plans: [plan(), plan({ id: '2', title: 'Second', depends_on: ['1'], tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], test_first: 'none: words' })] })] });
  const n = wordCount(renderPlans(arrange(two).data, items(), META).get('02-01-PLAN.md')!);
  const size = (most: number, over: string[] = []): Any => ({ size: { most, over, meta: META } });
  const big = (o: Any): string[] => problems(two, o).filter((x) => /words/.test(x));
  const most = Math.ceil(n / 1.25);
  assert.deepEqual(big(size(n)), [], 'at the limit');
  assert.deepEqual(big(size(most)), [], 'up to a quarter over it: another round of the planner costs more than one squeeze');
  const p = big(size(most - 1));
  assert.match(p[0]!, new RegExp(`^plan 01: ${n} words[^\n]*${most - 1}[^\n]*(another plan|split)`), 'it names the limit, not the margin');
  assert.match(p[0]!, /no id/);
  assert.deepEqual(big({}), [], 'no compact point known: no limit');
  assert.ok(!big(size(most - 1, ['02-01-PLAN.md'])).some((x) => /plan 01/.test(x)), 'a plan that was over it before the replan does not stop the phase');
  assert.deepEqual(overWords(arrange(two).data, ctx(size(n - 1)), 1).map((x) => [x.file, x.words]).slice(0, 1), [['02-01-PLAN.md', n]], 'over the limit at all: for the warning');
  // an answer of the wrong shape is a problem, never a crash
  for (const d of [{}, { plans: 'x' }, { plans: [{}] }, { plans: [{ tasks: [{}] }] }]) checkPlan(arrange(d as Any).data, ctx(size(1)));
});

test('longFiles: the words of the files as they are saved, with what the last look left open in them', () => {
  const d = arrange(good()).data, without = renderPlans(d, items(), META), left = renderPlans(d, items(), { ...META, open: [{ id: 'F9', text: 'ten is left out '.repeat(20) }] });
  const words = wordCount(without.get('02-01-PLAN.md')!);
  assert.deepEqual(longFiles(without, words), []);
  assert.deepEqual(longFiles(left, words).map((x) => x.file), ['02-01-PLAN.md']);
});

test('checkPlan: more plans than one run may have: the message names the way out, and no dead end', () => {
  const many = good({ plans: Array.from({ length: MAX.plans + 1 }, (_x, i) => plan({ id: String(i + 1), tasks: [task({ id: `${i + 1}.1` })] })) });
  const p = problems(many).find((x) => /^10 plans/.test(x))!;
  assert.match(p, /the most is 9/);
  assert.match(p, /too big for one plan run/);
  assert.match(p, /gsdt-plan <N> --groups/);
  const again = problems(many, { replan: true }).find((x) => /^10 plans/.test(x))!;
  assert.match(again, /too big for one plan run[\s\S]*gsdt-start --insert <N>/);
  assert.doesNotMatch(again, /--groups/, 'a replan refuses --groups');
  assert.doesNotMatch(p, /assumptions/, 'an id that is only in the assumptions is refused all the same');
});

test('checkPlan: tests first needs a test file of the runner: gsd-core stops the build of a tdd task without one', () => {
  const only = (t: Any, c: Any = {}): string[] => checkPlan(arrange(good({ plans: [plan({ tasks: [task(t)] })] })).data, ctx(c)).filter((x) => /test file/.test(x));
  const files = [{ path: 'app/prices.py', change: 'modify', what: 'the discount' }];
  assert.equal(only({ files, test_first: 'the browser script fails: there is no discount field yet' }).length, 1);
  assert.match(only({ files, test_first: 'the browser script fails: there is no discount field yet' })[0] as string, /1\.1.*none: <why>/);
  assert.deepEqual(only({ files, test_first: 'none: a browser check proves it' }), []);
  assert.deepEqual(only({ files, test_first: 'the script fails' }, { tdd: false }), []);
  for (const p of ['src/a.test.ts', 'tests/test_a.py', 'pkg/a_test.go', 'src/test/java/PriceTest.java', 'spec/a_spec.rb', 'Tests/PriceTests/PriceTests.swift']) {
    assert.deepEqual(only({ files: [...files, { path: p, change: 'create', what: 'the tests' }], test_first: 'a price of 0 stays 0' }), [], p);
  }
});

test('checkPlan: threats only where security is on; every finding asked about is answered', () => {
  one(good({ threats: [] }), /threat/);
  assert.deepEqual(problems(good({ threats: [] }), { security: false }), []);
  one(good({ threats: [{ ...(good().threats as Any)[0], task: '', accepted: '' }] }), /threat.*(task|accepted)/);
  one(good(), /F1.*answer/, { ask: ['F1'] });
  one(good({ answers: [{ finding: 'F1', real: true, how: 'fixed', task: '' }] }), /F1.*task/, { ask: ['F1'] });
  one(good({ answers: [{ finding: 'F1', real: false, how: '', task: '' }] }), /F1.*why/, { ask: ['F1'] });
  assert.deepEqual(problems(good({ answers: [{ finding: 'F1', real: false, how: 'the report never writes', task: '' }] }), { ask: ['F1'] }), []);
});

test('checkPlan: an answer of the wrong shape is a problem, never a crash', () => {
  for (const d of [{}, { plans: 'x' }, { plans: [null] }, { plans: [{ id: '1', tasks: [{ files: 'x' }] }] }, good({ risks: 'x' })]) {
    const p = checkPlan(arrange(d as PlanData).data, ctx());
    assert.ok(p.length > 0, JSON.stringify(d));
  }
});

// ── a revision ──────────────────────────────────────────────────────────────

test('mergePlan: a revision carries only what changed', () => {
  const first = arrange(good({ plans: [plan(), plan({ id: '2', title: 'Second' })] })).data;
  const m = mergePlan(first, { ...good({ plans: [plan({ id: '02', title: 'Second, fixed' })], risks: [], threats: [], new_packages: [], out_of_scope: [] }), drop_plans: [] } as PlanData);
  assert.deepEqual(m.plans.map((p) => p.title), ['Give a discount at the till', 'Second, fixed']);
  assert.equal(m.risks.length, 1);
  assert.deepEqual(m.out_of_scope, ['coupons']);
  assert.deepEqual(mergePlan(first, { ...good({ plans: [] }), drop_plans: ['2'] } as PlanData).plans.map((p) => p.id), ['01']);
  const r2 = mergePlan(first, good({ plans: [], risks: [{ id: 'R1', kind: 'caller', finding: 'new words', where: 'app/report.py:1', task: '1.1', dismissed: '' }, { id: 'R2', kind: 'test', finding: 'x', where: 'app/report.py:1', task: '1.1', dismissed: '' }] }));
  assert.deepEqual(r2.risks.map((r) => [r.id, r.finding]), [['R1', 'new words'], ['R2', 'x']]);
});

test('mergePlan: a changed task alone replaces its task; a new id joins its plan; the plan around it stays', () => {
  const first = arrange(good({ plans: [plan(), plan({ id: '2', title: 'Second', tasks: [task({ id: '2.1' }), task({ id: '2.2', name: 'Other' })] })] })).data;
  const m = mergePlan(first, { ...good({ plans: [], risks: [], threats: [] }), tasks: [task({ id: '2.1', name: 'Fixed' }), task({ id: '1.2', name: 'New' })], drop_tasks: ['2.2'], drop_plans: [] } as Any);
  assert.deepEqual(m.plans.map((p) => [p.title, p.tasks.map((t) => `${t.id} ${t.name}`)]), [['Give a discount at the till', ['01.1 Give a discount', '01.2 New']], ['Second', ['02.1 Fixed']]]);
  const lost = mergePlan(first, { ...good({ plans: [] }), tasks: [task({ id: '9.1' })] } as Any);
  assert.ok(checkPlan(arrange(lost).data, ctx()).some((x) => /9\.1.*no plan/.test(x)));
});

test('the prompts say the limits the checks hold', () => {
  const p = plannerPrompt({ n: '2', title: 'x', roadmap: '', read: [], reference: [], items: [], facts: [], files: [], testCmd: '', typecheck: '', proven: [], tdd: true, replan: null });
  for (const n of [MAX.tasks, MAX.files]) assert.match(p, new RegExp(`\\b${n} (tasks|files)`));
  assert.match(p, new RegExp(`${MAX.action} characters`));
  assert.ok(!p.includes('These pages'), 'no page, no word about them');
  assert.match(plannerPrompt({ n: '2', title: 'x', roadmap: '', read: [], reference: [], items: [], facts: [], files: [], pages: ['/prices', '/till/'], testCmd: '', typecheck: '', proven: [], tdd: true, replan: null }), /These pages[^\n]*: \/prices, \/till\//);
  assert.match(p, /none: the phase has no ids/);
  assert.match(p, /REQUIREMENTS\.md[^\n]*never in `files`/);
  assert.match(p, /fails on an assertion/);
});

// ── the files ───────────────────────────────────────────────────────────────

const META = { P: '02', dir: '02-discounts', phaseTitle: 'Discounts', core: '~/.claude/gsd-core', tdd: true, security: true, context: ['.planning/PROJECT.md', '.planning/phases/02-discounts/02-SPEC.md'], agreedPackages: '', ledger: null, oldLedgers: {} };

test('renderPlans: the shape gsd-core reads: frontmatter, must_haves, task tags, threat model', () => {
  const d = arrange(good({ plans: [plan(), plan({ id: '2', title: 'Second', depends_on: ['1'], tasks: [task({ id: '2.1', name: 'Compare a < b', test_first: 'none: words', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], creates: [], action: 'Return List<Price> when "quoted" and </action> shows up in the words of the plan, for all of the items.' })] })] })).data;
  const files = renderPlans(d, items(), META);
  assert.deepEqual([...files.keys()], ['02-01-PLAN.md', '02-02-PLAN.md']);
  const a = files.get('02-01-PLAN.md')!, b = files.get('02-02-PLAN.md')!;
  assert.match(a, /^---\nphase: 02-discounts\nplan: "01"\ntype: execute\nwave: 1\ndepends_on: \[\]\nfiles_modified: \[app\/prices\.py, tests\/test_discount\.py\]\nautonomous: true\nrequirements: \[DISC-01, DISC-02\]\nmust_haves:\n {2}truths:\n/);
  assert.match(a, /D-01: Round half up\./);
  assert.match(a, /- statement: "[^"]*ten million[^"]*"\n {6}verification: backstop/);
  assert.match(a, / {2}prohibitions:\n {4}- statement: "Must not change the stored price"\n {6}status: resolved\n {6}verification: test/);
  assert.match(a, / {2}artifacts:\n {4}- path: app\/prices\.py\n {6}provides: "/);
  assert.match(a, / {2}key_links:\n {4}- from: app\/report\.py\n {6}to: app\/prices\.py/);
  for (const t of ['objective', 'execution_context', 'context', 'tasks', 'task', 'name', 'files', 'read_first', 'behavior', 'action', 'verify', 'automated', 'fails_when', 'acceptance_criteria', 'done', 'threat_model', 'verification', 'success_criteria', 'output']) {
    assert.match(a, new RegExp(`<${t}[ >]`), t);
    assert.match(a, new RegExp(`</${t}>`), t);
  }
  assert.match(a, /<task type="tracer" tdd="true">/);
  assert.match(b, /<task type="auto">/);
  assert.match(a, /<read_first>app\/prices\.py, app\/report\.py<\/read_first>/);
  assert.match(a, /\| T-02-01 \| Tampering \| discount\(\) \| medium \| mitigate \|/);
  assert.match(b, /^depends_on: \["02-01"\]$/m);
  assert.match(b, /^wave: 2$/m);
  assert.match(b, /List&lt;Price>/);
  assert.equal(b.match(/<\/action>/g)!.length, 1);
  assert.match(a, /@~\/\.claude\/gsd-core\/workflows\/execute-plan\.md/);
  assert.match(a, /## Artifacts this phase produces\n[\s\S]*discount\(price_cents, percent\)/);
  assert.doesNotMatch(a, /Ada gives 10% off/, 'the text of an example stands in the SPEC, the plan points at its id');
  assert.match(a, /^\| P1 \|[^\n]*\| DISC-01, DISC-02, EX-1,/m);
  assert.match(a, /R1[\s\S]*app\/report\.py:1[\s\S]*price\(\) keeps its signature/);
  assert.match(a, /coupons/);
});

test('renderPlans: the worked examples are named with the outcome of the SPEC (exampleCoverage agrees)', () => {
  const dir = path.join(tmp(), 'r');
  const pd = path.join(dir, '.planning/phases/02-discounts');
  write(path.join(pd, '02-SPEC.md'), SPEC);
  sh(dir, 'git', ['init', '-q']);
  for (const [n, t] of renderPlans(arrange(good()).data, items(), META)) write(path.join(pd, n), t);
  const c = exampleCoverage(dir, pd, '02');
  assert.deepEqual([c.noPlan, c.planMismatches], [[], []]);
});

test('renderPlans: a package the owner has not agreed stops for a person; an agreed one does not', () => {
  const d = arrange(good({ new_packages: [{ name: 'moneylib', manager: 'pip', why: 'rounding', task: '1.1' }] })).data;
  const ask = renderPlans(d, items(), META).get('02-01-PLAN.md')!;
  assert.match(ask, /<task type="checkpoint:human-verify" gate="blocking-human">[\s\S]*moneylib[\s\S]*<resume-signal>/);
  assert.match(ask, /^autonomous: false$/m);
  const agreed = renderPlans(d, items(), { ...META, agreedPackages: 'money: moneylib — small' }).get('02-01-PLAN.md')!;
  assert.doesNotMatch(agreed, /checkpoint:human-verify/);
  assert.match(agreed, /^autonomous: true$/m);
});

test('renderPlans: a check only a person can do is a human-check of the last task, never of the first slice', () => {
  const t = (id: string, o: Any = {}): Any => task({ id, files: [{ path: 'app/prices.py', change: 'modify', what: 'x' }], ...o });
  const d = arrange(good({ plans: [plan({ tasks: [t('1.1', { by_hand: ['look at the till'] }), t('1.2')] })] })).data;
  const a = renderPlans(d, items(), META).get('02-01-PLAN.md')!;
  assert.ok(a.indexOf('<human-check>look at the till</human-check>') > a.indexOf('type="auto"'));
});

const ROUND1 = '### Round 1 — aaaaaaa\n\n### Review Feedback Addressed\n| Concern | Severity | How Addressed |\n|---|---|---|\n| old | HIGH | x |';
const LEDGER = '## Review Dispositions Ledger';
test('the ledger of a replan: the rounds in a file of its own, in the plan only which reviews are folded in', () => {
  const d = arrange(good({ answers: [{ finding: 'F1', real: true, how: 'a test for zero', task: '1.1' }, { finding: 'F2', real: false, how: 'the report never writes', task: '' }] })).data;
  const meta = { ...META, ledger: { sha: 'bbbbbbb', findings: [{ id: 'F1', severity: 'HIGH', text: 'zero | nothing' }, { id: 'F2', severity: '', text: 'the report breaks' }] }, oldLedgers: { '02-01-PLAN.md': ROUND1, '02-02-PLAN.md': ROUND1 } };
  const files = renderPlans(d, items(), meta), a = files.get('02-01-PLAN.md')!, l = renderLedgerFile(d, meta);
  assert.match(l, /^# [^\n]+\n[\s\S]*\n## 02-01-PLAN\.md\n\n### Round 1 — aaaaaaa[\s\S]*\| old \| HIGH[\s\S]*### Round 2 — bbbbbbb/);
  assert.match(l, /\| F1: zero \\\| nothing \| HIGH \| Plan 01, Task 1: a test for zero \|/);
  assert.match(l, /### Review Feedback Deferred[\s\S]*\| F2: the report breaks \| the report never writes \|/);
  assert.match(l, /\n## 02-02-PLAN\.md\n\n### Round 1 — aaaaaaa/, 'a plan that is gone keeps its answers');
  assert.equal(a.split(LEDGER).length, 2);
  assert.match(a, /\.planning\/phases\/02-discounts\/02-PLAN-LEDGER\.md/);
  // gsdt-plan and the foreman take "is this review folded in" from these lines of the plan
  assert.match(ledgerOf(a), /^### Round 1 — aaaaaaa\n### Round 2 — bbbbbbb$/m);
  assert.doesNotMatch(a, /Review Feedback|\| old \||the report never writes/);
  // the readers of gsdt-plan see the answers where they saw them before
  const seen = forCritic(files, ledgerRounds(d, meta));
  assert.match(seen, /## Review Dispositions Ledger\n\n### Round 1 — aaaaaaa[\s\S]*\| old \| HIGH[\s\S]*### Round 2 — bbbbbbb[\s\S]*the report never writes[\s\S]*<threat_model>/);
  assert.equal(seen.split(LEDGER).length, 2);
  // no review yet: the plan has no word of it, and there is no file
  assert.ok(!renderPlans(d, items(), META).get('02-01-PLAN.md')!.includes(LEDGER));
  assert.equal(renderLedgerFile(d, META), '');
});

test('the older rounds: from the ledger file, from an old plan that holds them itself, or from both; no word is lost', () => {
  const inside = (body: string): string => `---\nphase: x\n---\n\n## Artifacts\n\n${LEDGER}\n\n${body}\n\n<threat_model>\n## Trust Boundaries\n</threat_model>\n`;
  const read = (plans: Record<string, string>, file = ''): Any => oldLedger(plans, file);
  assert.deepEqual(read({ 'a-PLAN.md': inside(ROUND1) }).oldLedgers, { 'a-PLAN.md': ROUND1 });
  assert.deepEqual(read({ 'a-PLAN.md': '# no ledger\n' }).oldLedgers, {});
  const d = arrange(good({ answers: [{ finding: 'F1', real: true, how: 'a test for zero', task: '1.1' }] })).data;
  const meta = { ...META, ledger: { sha: 'bbbbbbb', findings: [{ id: 'F1', severity: 'HIGH', text: 'zero' }] }, oldLedgers: { '02-01-PLAN.md': ROUND1 } };
  const plan1 = renderPlans(d, items(), meta).get('02-01-PLAN.md')!, file1 = renderLedgerFile(d, meta);
  const again = read({ '02-01-PLAN.md': plan1 }, file1);
  assert.equal(renderLedgerFile(d, { ...META, ...again }), file1, 'read and written again: the same bytes');
  // gsd-core folded the next review in: it writes into the plan
  const byCore = plan1.replace('### Round 2 — bbbbbbb', '### Round 2 — bbbbbbb\n\n### Round 3 — ccccccc\n\n| by gsd-core | LOW | y |');
  const both = read({ '02-01-PLAN.md': byCore }, file1).oldLedgers['02-01-PLAN.md'];
  assert.match(both, /Round 1 — aaaaaaa[\s\S]*Round 2 — bbbbbbb[\s\S]*a test for zero[\s\S]*Round 3 — ccccccc\n\n\| by gsd-core \| LOW \| y \|$/);
  assert.equal(both.match(/^### Round/gm).length, 3);
  // what a person wrote in the file stays, also above the first plan
  const own = file1.replace('\n## 02-01-PLAN.md', '\nA note of mine.\n\n## 02-01-PLAN.md');
  assert.equal(renderLedgerFile(d, { ...META, ...read({ '02-01-PLAN.md': plan1 }, own) }), own);
  // the file is lost: the plan still says which reviews were folded in
  assert.match(read({ '02-01-PLAN.md': plan1 }).oldLedgers['02-01-PLAN.md'], /^### Round 1 — aaaaaaa\n+### Round 2 — bbbbbbb$/);
  // no threat model (security is off): the parts below the ledger are no part of it
  const off = { ...meta, security: false }, bare = renderPlans(d, items(), off).get('02-01-PLAN.md')!;
  assert.doesNotMatch(ledgerOf(bare), /<verification>|<output>/);
  assert.equal(renderLedgerFile(d, { ...off, ledger: null, ...read({ '02-01-PLAN.md': bare }, renderLedgerFile(d, off)) }), renderLedgerFile(d, off), 'no round twice');
  assert.match(forCritic(new Map([['02-01-PLAN.md', bare]]), { '02-01-PLAN.md': ROUND1 }), /<verification>/, 'the reader sees the whole plan');
  // a tag in an example is a word of the answer; a tag set in by hand is still the end
  const fenced = `${ROUND1}\n\n\`\`\`xml\n<verification>\nnpm test\n</verification>\n\`\`\`\n\n### Round 2 — bbbbbbb\n\nlater`;
  assert.deepEqual(read({ 'a-PLAN.md': inside(fenced) }).oldLedgers, { 'a-PLAN.md': fenced });
  assert.deepEqual(read({ 'a-PLAN.md': inside(ROUND1).replace('<threat_model>', '  <threat_model>') }).oldLedgers, { 'a-PLAN.md': ROUND1 });
  // the same words under two rounds are two answers
  const twoRounds = '## 02-01-PLAN.md\n\n### Round 1 — aaaaaaa\n\nsaid so\n\n### Round 2 — bbbbbbb\n\nsomething else\n';
  const same = read({ '02-01-PLAN.md': inside('### Round 2 — bbbbbbb\n\nsaid so') }, twoRounds).oldLedgers['02-01-PLAN.md'];
  assert.equal(same.match(/said so/g).length, 2);
});

test('roadmapWithPlans: only the Plans of that phase change, and a second run replaces the list', () => {
  const l1 = [{ file: '02-01-PLAN.md', title: 'One' }, { file: '02-02-PLAN.md', title: 'Two' }];
  const a = roadmapWithPlans(ROADMAP, '2', l1)!;
  assert.match(a, /\*\*Plans\*\*: 2 plans\n\n- \[ \] 02-01-PLAN\.md — One\n- \[ \] 02-02-PLAN\.md — Two\n\n\*\*UI hint\*\*: no/);
  assert.equal(a.replace(/\*\*Plans\*\*: 2 plans\n\n- .*\n- .*\n\n/, '**Plans**: TBD\n'), ROADMAP);
  const annotated = a.replace('- [ ] 02-01', '**Wave 1**\n- [ ] 02-01').replace('- [ ] 02-02', '\n**Wave 2** *(blocked on Wave 1 completion)*\n- [ ] 02-02');
  assert.equal(roadmapWithPlans(annotated, '02', [l1[0]!]), roadmapWithPlans(ROADMAP, '2', [l1[0]!]));
  assert.match(roadmapWithPlans('### Phase 2: x\n\n**Goal:** y\n\n### Phase 3: z\n', '2', [l1[0]!])!, /\*\*Goal:\*\* y\n\n\*\*Plans\*\*: 1 plan\n\n- \[ \] 02-01-PLAN\.md — One\n\n### Phase 3: z/);
  assert.equal(roadmapWithPlans('### Phase 3: z\n', '2', l1), null);
  assert.match(roadmapWithPlans(ROADMAP.replace(/\n/g, '\r\n'), '2', l1)!, /- \[ \] 02-02-PLAN\.md — Two\r\n/);
});

test('reviewFindings: a heading with a severity is a finding with the text under it', () => {
  const review = '# Review\n\n**Risk: HIGH** — revise.\n\n### Concerns\n\n#### 1. HIGH — An older redraw cancels a download\n\n`a.ts:71`\n\n1. Sara deletes a bill.\n2. Omar presses.\n\n**Smallest correction:** keep the order.\n\n#### 2) [LOW] The filename rule\n\nFix the line.\n\n### Additional coverage\n\n- **Round-trip:** save it again.\n\n### Verdict\n\nRevise.\n';
  const f = reviewFindings(review);
  assert.deepEqual(f.map((x) => [x.id, x.severity]), [['F1', 'HIGH'], ['F2', 'LOW']]);
  assert.match(f[0]!.text, /^An older redraw cancels a download .*Omar presses.*keep the order\.$/);
  assert.match(f[1]!.text, /^The filename rule Fix the line\.$/);
  // a heading over a list of findings is no finding: the list counts
  assert.deepEqual(reviewFindings('### HIGH: plan 01\n\n- HIGH: no test for zero\n- LOW: a name\n').map((x) => x.text), ['no test for zero', 'a name']);
  assert.equal(reviewFindings('### High level view\n\nIt breaks when the price is zero.\n').length, 1);
  assert.equal(reviewFindings('### High level view\n\nIt breaks when the price is zero.\n')[0]!.severity, '');
});

test('reviewFindings: the checked table wins; else the severity bullets; else the whole review', () => {
  const table = '## Claude Review\n\n- **MEDIUM: raw words.** x\n\n## Findings checked against the plans\n\n| Finding | Assessment | Proposed response |\n|---|---|---|\n| R1. Test order | Confirmed. | Move the tests |\n| R2. Wording | Wrong. | Keep |\n';
  assert.deepEqual(reviewFindings(table).map((f) => f.id), ['F1', 'F2']);
  assert.match(reviewFindings(table)[0]!.text, /R1\. Test order.*Confirmed.*Move the tests/);
  const bullets = '## Codex Review\n\n### Concerns\n- **HIGH** — no test for zero\n  more words\n- LOW: a name\n- a plain strength\n';
  assert.deepEqual(reviewFindings(bullets).map((f) => [f.id, f.severity]), [['F1', 'HIGH'], ['F2', 'LOW']]);
  assert.match(reviewFindings(bullets)[0]!.text, /no test for zero more words/);
  assert.equal(reviewFindings('## Codex Review\n\nIt will break when the price is zero.\n').length, 1);
});

// ── the screen agreement, the hard cases, the proofs ────────────────────────

const UISPEC = `# Phase 2 — UI Design Contract

## Layout

### States

| State | What the clerk sees |
|---|---|
| Waiting | The button is dimmed |

## Spacing Scale

| Token | Value |
|---|---|
| xs | 4px |

## UI Considerations

| Category | Element(s) | Status | Resolution / Reason |
|---|---|---|---|
| empty | price list | ✅ covered | "No prices yet" shows |
| long-text | item name | 🧪 backstop | a long name wraps at 320px |
| overflow | price list | ⚠ unresolved | nobody said how many fit |
| loading | price list | ⛔ dismissed | the list is in the page |

| State | Where | What the clerk sees |
|---|---|---|
| Out of date | Save | The newest price |

## Registry Safety

| Registry | Safety Gate |
|---|---|
| none | not applicable |
`;
const uiItems = (): Item[] => phaseItems({ n: '2', roadmap: ROADMAP, requirements: REQS, spec: SPEC, context: CONTEXT, layout: '', ui: UISPEC });
const UI_IDS = ['UI#1', 'UI#2', 'UI#3', 'UI#5'];
const proof = (o: Any = {}): Any => ({ ids: UI_IDS, by: 'test_price_page', start: 'three prices, the clerk is signed in', expect: 'the row shows 45.00', ...o });
const screen = (o: Any = {}): Any => ({ kind: 'screen', names: ['/prices'], cases: HARD.screen.map((c) => ({ case: c, by: 'test_price_page', why: '' })), ...o });
const stored = (o: Any = {}): Any => ({ kind: 'write', names: ['the price of an item'], cases: HARD.write.map((c) => ({ case: c, by: '', why: 'only one clerk can reach this value' })), ...o });
const uiTask = (o: Any = {}): Any => task({ proves: [...task().proves, proof()], hard: [screen(), stored()], ...o });
const uiGood = (o: Any = {}, t: Any = {}): PlanData => good({ plans: [plan({ tasks: [uiTask(t)] })], ...o });
const uiCtx = (o: Any = {}): PlanCtx => ctx({ items: uiItems(), pages: ['/prices'], ...o });
const uiProblems = (d: PlanData, o: Any = {}): string => checkPlan(arrange(d).data, uiCtx(o)).join('\n');

test('phaseItems: the points of the screen agreement: its considerations and every State table, once each', () => {
  const ui = uiItems().filter((i) => i.kind === 'screen');
  assert.deepEqual(ui.map((i) => i.id), ['UI#1', 'UI#2', 'UI#3', 'UI#4', 'UI#5']);
  assert.match(ui[0]!.text, /Waiting.*dimmed/);
  assert.match(ui[1]!.text, /empty.*price list.*No prices yet/);
  assert.doesNotMatch(ui[1]!.text, /covered/, 'the status is no part of the promise');
  assert.equal(ui[2]!.backstop, true);
  assert.equal(ui[3]!.open, true);
  assert.match(ui[4]!.text, /Out of date.*newest price/);
  assert.equal(items().some((i) => i.kind === 'screen'), false);
});

test('checkPlan: a point of the screen agreement needs a proof; one nobody settled does not', () => {
  assert.equal(uiProblems(uiGood()), '');
  assert.match(uiProblems(uiGood({}, { proves: [...task().proves, proof({ ids: ['UI#1', 'UI#2', 'UI#5'] })] })), /UI#3.*no task proves it/);
});

test('checkPlan: a proof says what it starts from and what it must see', () => {
  for (const k of ['start', 'expect']) for (const v of ['', 'n/a']) assert.match(uiProblems(uiGood({}, { proves: [...task().proves, proof({ [k]: v })] })), new RegExp(`test_price_page.*${k}`), `${k}=${v}`);
  for (const v of ['it works', 'works as expected', 'the test passes', 'correct result']) assert.match(uiProblems(uiGood({}, { proves: [...task().proves, proof({ expect: v })] })), /expect/, v);
});

test('checkPlan: every hard case of a screen or a write is there once, with a proof of the plan or a reason', () => {
  const s = (f: (c: Any[]) => Any[]): Any => ({ hard: [screen({ cases: f(screen().cases) }), stored()] });
  assert.match(uiProblems(uiGood({}, s((c) => c.slice(1)))), /\/prices.*long text/);
  assert.match(uiProblems(uiGood({}, s((c) => [...c, c[0]]))), /\/prices.*long text.*twice/);
  assert.match(uiProblems(uiGood({}, s((c) => [...c, { case: 'two at once', by: 'test_price_page', why: '' }]))), /\/prices.*two at once/);
  assert.match(uiProblems(uiGood({}, s((c) => [{ ...c[0], by: 'test_ghost' }, ...c.slice(1)]))), /test_ghost/);
  assert.match(uiProblems(uiGood({}, s((c) => [{ ...c[0], by: '' }, ...c.slice(1)]))), /long text.*reason/);
  assert.match(uiProblems(uiGood({}, s((c) => [{ ...c[0], by: '', why: 'n/a' }, ...c.slice(1)]))), /long text.*reason/);
  assert.equal(uiProblems(uiGood({}, s((c) => [{ ...c[0], by: '', why: 'the page shows numbers only, no text from people' }, ...c.slice(1)]))), '');
  assert.match(uiProblems(uiGood({}, { hard: [screen(), stored({ cases: stored().cases.slice(1) })] })), /the price of an item.*two at once/);
  assert.match(uiProblems(uiGood({}, { hard: [screen({ names: [] }), screen()] })), /names no/);
});

test('checkPlan: every page of the layout is in a screen entry; one entry may name several', () => {
  assert.match(uiProblems(uiGood({}, { hard: [stored()] })), /page \/prices/);
  assert.match(uiProblems(uiGood(), { pages: ['/prices', '/reports/'] }), /page \/reports\//);
  assert.equal(uiProblems(uiGood({}, { hard: [screen({ names: ['/prices/', 'the reports page /reports'] })] }), { pages: ['/prices', '/reports/'] }), '');
  assert.match(uiProblems(uiGood({}, { hard: [screen({ names: ['/reports-old'] })] }), { pages: ['/reports'] }), /page \/reports/);
  assert.match(uiProblems(uiGood({}, { hard: [stored({ names: ['/prices'] })] })), /page \/prices/, 'a write is no screen');
  assert.match(uiProblems(uiGood({}, { hard: [stored()] }), { pages: [] }), /no task has a screen entry/, 'a layout that names no page');
  assert.equal(uiProblems(uiGood(), { pages: [] }), '');
});

test('checkPlan: a real finding must change the task it names, a risk or threat of it, or name one that went away', () => {
  const before = arrange(uiGood()).data;
  const ans = (o: Any = {}, t: Any = {}, real = true): PlanData => uiGood({ answers: [{ finding: 'F1', real, how: 'zero has its own test now', task: '1.1' }], ...o }, t);
  const ask = { ask: ['F1'], before };
  assert.match(uiProblems(ans(), ask), /F1.*1\.1.*as it was/);
  assert.equal(uiProblems(ans(), { ask: ['F1'] }), '', 'a replan has no earlier data to compare with');
  assert.equal(uiProblems(ans({}, {}, false), ask), '');
  assert.equal(uiProblems(ans({}, { done: ['discount(0, 10) is 0'] }), ask), '');
  assert.equal(uiProblems(ans({ threats: [{ ...good().threats[0], mitigation: 'refuse a percent that is no whole number from 0 to 100' }] }), ask), '');
  const two = arrange(good({ plans: [plan({ tasks: [uiTask(), task({ id: '1.2', name: 'More', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], test_first: 'none: words only' })] })] })).data;
  assert.match(uiProblems(ans(), { ask: ['F1'], before: two }), /F1.*as it was/, 'another task that went away is no answer');
  const gone = ans({ answers: [{ finding: 'F1', real: true, how: 'nobody asked for that task', task: '1.2' }] });
  assert.equal(uiProblems(gone, { ask: ['F1'], before: two }), '', 'the task it names went away');
  assert.match(uiProblems(ans({ answers: [{ finding: 'F1', real: true, how: 'nobody asked for that task', task: '1.7' }] }), { ask: ['F1'], before: two }), /F1 is real: name the task/, 'a task that never was');
  // a replan: F1 was answered before this look, only F2 is new
  const later = ans({ answers: [{ finding: 'F1', real: true, how: 'zero has its own test now', task: '1.1' }, { finding: 'F2', real: true, how: 'and ten', task: '1.1' }] });
  assert.match(uiProblems(later, { ask: ['F1', 'F2'], before, fresh: ['F2'] }), /^finding F2 is real[^\n]*$/);
  assert.match(uiProblems(ans(), { ask: ['F1', 'F2'], before, fresh: ['F2'] }), /F2 has no answer/);
});

test('changedText: only what a revision changed, new parts of a list alone, what went away by name', () => {
  const a = arrange(uiGood()).data;
  assert.equal(changedText(a, arrange(uiGood()).data), '');
  const b = arrange(uiGood({ risks: [...good().risks, { id: 'R9', kind: 'other', finding: 'the till caches a price', where: 'app/prices.py:1', task: '1.1', dismissed: '' }] }, { done: [...uiTask().done, 'discount(0, 10) is 0'] })).data;
  const t = changedText(a, b);
  assert.match(t, /task 01\.1/i);
  assert.match(t, /discount\(0, 10\) is 0/);
  assert.match(t, /the till caches a price/);
  assert.ok(!t.includes('rounds half up'), 'the action is as it was');
  assert.ok(!t.includes(uiTask().done[0]), 'an old line of a changed list stays out');
  const two = arrange(good({ plans: [plan({ tasks: [uiTask(), task({ id: '1.2', name: 'More', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], test_first: 'none: words only' })] })] })).data;
  assert.match(changedText(two, a), /01\.2[^\n]*went away/);
  assert.match(changedText(a, two), /01\.2[\s\S]*More/);
});

test('mergePlan and arrange keep the hard cases, the start and what is expected; a changed task brings its own', () => {
  const d = arrange(uiGood()).data;
  const same = arrange(mergePlan(d, { ...good({ plans: [], risks: [], threats: [] }), tasks: [], drop_plans: [], drop_tasks: [] } as Any)).data;
  assert.deepEqual(same.plans[0]!.tasks[0]!.hard, d.plans[0]!.tasks[0]!.hard);
  assert.equal(same.plans[0]!.tasks[0]!.proves[1]!.start, 'three prices, the clerk is signed in');
  const one = arrange(mergePlan(d, { ...good({ plans: [], risks: [], threats: [] }), tasks: [uiTask({ hard: [screen()] })], drop_plans: [], drop_tasks: [] } as Any)).data;
  assert.equal(one.plans[0]!.tasks[0]!.hard.length, 1);
});

test('renderPlans: agreed points are truths, unsettled ones assumptions; every proof and hard case on its own row', () => {
  const two = uiGood({}, { proves: [...task().proves, proof(), proof({ ids: ['UI#2'], by: 'test_empty_list', start: 'a shop with no price', expect: '"No prices yet"' })], hard: [screen(), stored()] });
  const d = arrange(two).data;
  const files = renderPlans(d, uiItems(), META);
  const text = [...files.values()][0]!;
  const front = text.split('\n---\n')[0]!;
  assert.match(front, /- "UI#1: Waiting/);
  assert.match(front, /- "EDGE#1: zero price/, 'a settled edge is a truth too');
  assert.match(front, /- statement: "UI#3: long-text[^\n]*\n\s+verification: backstop/);
  assert.doesNotMatch(front, /nobody said how many fit/);
  assert.match(text.split('## Assumptions')[1]!.split('\n## ')[0]!, /UI#4.*nobody said how many fit/);
  const seen = forCritic(files);
  assert.match(seen, /\| P2 \| 1 \| test_price_page \| three prices, the clerk is signed in \| the row shows 45\.00 \|[^\n]*UI#2/);
  assert.match(seen, /\| P3 \| 1 \| test_empty_list \| a shop with no price \| "No prices yet" \| UI#2 \|/);
  assert.match(seen, /- \/prices: P2 for long text, many items, [^\n]*late answer$/m);
  assert.match(seen, /- the price of an item: not for two at once, same request twice, no right, old data: only one clerk can reach this value$/m);
});

test('renderPlans: each fact stands once; every proof keeps its start and what it must see', () => {
  const p = [...task().proves, proof(), proof({ ids: ['UI#2'], by: 'test_empty_list', start: 'a shop with no price', expect: '"No prices yet"' })];
  const d = arrange(uiGood({}, { proves: p, hard: [screen({ cases: HARD.screen.map((c, i) => (i === 0 ? { case: c, by: '', why: 'names are cut on typing' } : { case: c, by: i % 2 ? 'test_price_page' : 'test_empty_list', why: '' })) }), stored()] })).data;
  const text = [...renderPlans(d, uiItems(), META).values()][0]!;
  const times = (x: string): number => text.split(x).length - 1;
  for (const q of p) for (const x of [q.start, q.expect]) assert.equal(times(x), 1, x);
  assert.equal(times('test_empty_list'), 1, 'a proof is named once, then by its id');
  for (const i of uiItems()) if (i.text !== '' && i.kind !== 'criterion') assert.ok(times(i.text) <= 1, i.id);
  assert.equal(times('A clerk who gives 10% off 50.00 sees 45.00.'), 1, 'a truth stands in the header, the end points at it');
  assert.equal(times('only one clerk can reach this value'), 1);
  // every id of the phase is found beside a proof, and the reader is told where the numbered ones come from
  for (const i of uiItems()) if (!i.open) assert.match(text, new RegExp(`^\\| P\\d+ \\|.*[ ,]${i.id}(,| )`, 'm'), i.id);
  assert.match(text, /AC#n[^\n]*Acceptance Criteria[^\n]*02-SPEC\.md/);
  // every hard case is there with its answer
  const hard = text.split('## Hard cases')[1]!.split('\n## ')[0]!;
  for (const c of [...HARD.screen, ...HARD.write]) assert.equal(hard.split(c).length - 1, 1, c);
});

test('renderPlans: two proofs of one name keep an id each, and a hard case that names it points at both', () => {
  const d = arrange(uiGood({}, { proves: [...task().proves, proof(), proof({ ids: ['UI#2'], start: 'no price at all', expect: 'the empty words' })] })).data;
  const text = [...renderPlans(d, uiItems(), META).values()][0]!;
  assert.match(text, /- \/prices: P2, P3 for long text/);
});

test('the prompts ask for the screen points, the hard cases and an honest start; the critic doubts them', () => {
  const p = plannerPrompt({ n: '2', title: 'x', roadmap: '', read: [], reference: [], items: uiItems(), facts: [], files: [], testCmd: '', typecheck: '', proven: [], tdd: true, replan: null });
  for (const s of ['UI#1: Waiting', 'start', 'expect', 'hard', 'long text', 'two at once', 'only what its assertions show']) assert.ok(p.includes(s), s);
  assert.match(p, /UI#4: .*still open.*no proof needed/);
  for (const s of ['Each effect', 'a wrong build']) assert.ok(p.includes(s), s);
  const c = Object.fromEntries(KINDS.map((k) => [k, readerPrompt(k, { n: '2', title: 'x', read: ['a'], facts: ['shop.price — a price is never negative'], plans: 'PLANS' })]));
  for (const s of ['unchanged', 'conditions', 'nobody asked for']) assert.ok(c.rules!.includes(s), s);
  // a danger is closed where the trusted thing comes from, and the unknown is taken as the bad case
  for (const x of [p, answerPrompt([])]) for (const s of ['at its source', 'cannot be known']) assert.ok(x.includes(s), s);
  assert.match(c.promises!, /the check itself fails/);
  for (const s of ['effect', 'never negative', 'hard cases']) assert.ok(c.promises!.toLowerCase().includes(s), s);
  for (const s of ['wrong build', 'start', 'exist', 'old behaviour']) assert.ok(c.tests!.includes(s), s);
  for (const k of KINDS) assert.ok(c[k]!.includes('PLANS') && c[k]!.includes('at most 6'), k);
  const a = answerPrompt([{ id: 'F1', severity: 'high', text: 'x' }]);
  for (const s of [String(MAX.action), String(MAX.tasks), 'whole list', 'one cause']) assert.ok(a.includes(s), s);
});

// ── only what changes: answers, a replan, the readers ───────────────────────

const rev = (o: Any): Any => ({ plans: [], risks: [], threats: [], new_packages: [], assumptions: [], out_of_scope: [], answers: [], tasks: [], drop_plans: [], drop_tasks: [], ...o });
const base = (): PlanData => arrange(uiGood({}, {})).data;

test('mergePlan: a change names the words and entries it touches; the rest of the task stays', () => {
  const a = base(), t = a.plans[0]!.tasks[0]!;
  const b = arrange(mergePlan(a, rev({ changes: [{ task: '1.1', edits: [{ field: 'action', old: 'rounds half  up', new: 'rounds half down' }, { field: 'test_first', old: '', new: 'test_two fails too' }],
    proves: [proof({ start: 'one price' })], hard: [{ kind: 'screen', names: ['/prices'], cases: [{ case: 'no items', by: '', why: 'the shop always has a price' }] }], done: ['a new fact'], drop: [{ field: 'read_first', name: 'app/report.py' }] }] }))).data;
  const n = b.plans[0]!.tasks[0]!;
  assert.equal(b.shape, undefined);
  assert.equal(n.action, t.action.replace('rounds half up', 'rounds half down'));
  assert.equal(n.test_first, `${t.test_first}\ntest_two fails too`);
  assert.deepEqual(n.proves, [t.proves[0], { ...t.proves[1]!, start: 'one price' }]);
  assert.deepEqual(n.hard[0]!.cases.map((c) => (c.case === 'no items' ? c.why : c.by)), HARD.screen.map((c) => (c === 'no items' ? 'the shop always has a price' : 'test_price_page')));
  assert.deepEqual([n.done, n.read_first, n.files, n.checks, n.hard[1]], [[...t.done, 'a new fact'], [], t.files, t.checks, t.hard[1]]);
  assert.deepEqual(problems(b, { items: uiItems(), pages: ['/prices'] }), []);
});

test('mergePlan: a change that fits nowhere, or in two places, is a problem and never a guess', () => {
  const say = (c: Any): string => (arrange(mergePlan(base(), rev({ changes: [{ task: '1.1', ...c }] }))).data.shape ?? []).join('\n');
  assert.match(say({ edits: [{ field: 'action', old: 'no such words', new: 'x' }] }), /1\.1.*action.*no such words.*not there/);
  assert.match(say({ edits: [{ field: 'action', old: 'price', new: 'x' }] }), /1\.1.*action.*more than once/);
  assert.match(say({ edits: [{ field: 'files', old: 'a', new: 'x' }] }), /1\.1.*files/);
  assert.match(say({ drop: [{ field: 'proves', name: 'no_such_test' }] }), /1\.1.*proves.*no_such_test/);
  assert.match(say({ task: '1.7' }), /1\.7.*no such task/);
  assert.equal(say({}), '');
});

test('mergePlan: the frame of a plan changes without its tasks', () => {
  const a = base(), b = arrange(mergePlan(a, rev({ plan_changes: [{ id: '1', title: '', objective: 'New words.', truths: ['A new truth.'], links: [] }] }))).data;
  assert.deepEqual(b, { ...a, plans: [{ ...a.plans[0]!, objective: 'New words.', truths: ['A new truth.'] }] });
});

const PAGESPEC = `${UISPEC}\n## Page: /prices\n\nThe price stands beside its name.\n\n## Page: /stock\n\nThe number of pieces.\n`;
test('the pages of a plan are asked only of a spec with page headings, in both forms, and nothing about them goes back', () => {
  for (const [schema, key] of [[PLAN_SCHEMA, 'plans'], [CHANGE_SCHEMA, 'plan_changes']] as const) {
    const was = JSON.stringify(schema), item = (withPages(schema) as Any).properties[key].items;
    assert.equal(item.properties.pages.type, 'array');
    assert.ok(item.required.includes('pages'));
    assert.equal(JSON.stringify(schema), was, 'the form of every other phase stays');
  }
  const d = (pages: unknown): PlanData => arrange(good({ plans: [plan({ pages })] })).data;
  assert.deepEqual(d(['/prices', ' /prices ', 7, '/x']).plans[0]!.pages, ['/prices', '/x']);
  for (const none of [[], undefined, 'all of them']) assert.deepEqual(d(none), arrange(good()).data, 'none, or not a list: as if it was not asked');
  assert.deepEqual(problems(d(['/no-such-page'])), problems(good()), 'no check looks at it');
  assert.equal(samePlan(d(['/a', '/b']), d(['/b', '/a'])), true, 'another order is no change: no reader is asked for it');
  const change = (pages: string[]): Any => arrange(mergePlan(d(['/prices']), rev({ plan_changes: [{ id: '1', title: '', objective: '', truths: [], links: [], pages }] }), true)).data.plans[0]!.pages;
  assert.deepEqual([change([]), change(['/stock'])], [['/prices'], ['/stock']]);
});
test('renderPlans: a plan with pages says which headings of the UI-SPEC to read; the whole spec stays named', () => {
  const spec = '.planning/phases/02-discounts/02-UI-SPEC.md';
  const of = (pages: string[], uiPages?: string[]): string => renderPlans(arrange(good({ plans: [plan({ pages })] })).data, items(), { ...META, context: [spec], ...(uiPages ? { uiPages } : {}) }).get('02-01-PLAN.md')!;
  const whole = of([]), one = of(['/prices', '/gone'], ['/prices', '/stock']);
  const line = 'Of 02-UI-SPEC.md read by heading: "## Shared" and every other part that is no page, and "## Page: /prices". Before you change something on another page, read its heading too.';
  assert.equal(one, whole.replace(`@${spec}\n`, `@${spec}\n${line}\n`), 'an unknown page is left out');
  for (const same of [of([], ['/prices']), of(['/gone'], ['/prices']), of(['/prices'])]) assert.equal(same, whole);
  const long = arrange(good({ plans: [plan({ pages: ['/prices'] })] })).data, meta = { ...META, context: [spec], uiPages: ['/prices'] };
  const most = wordCount(renderPlans(long, items(), { ...META, context: [spec] }).get('02-01-PLAN.md')!);
  assert.deepEqual(overWords(long, { items: items(), size: { most, over: [], meta } }, 1), [], 'the line never makes a plan too long');
});

const three = (o: Any = {}): PlanData => arrange(good({ plans: [plan({ tasks: [task(), task({ id: '1.2', name: 'Show it', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], read_first: [], creates: ['show()'], action: 'Print what discount gives, in whole words, for every line of the report page.' }), task({ id: '1.3', name: 'Words', files: [{ path: 'README.md', change: 'modify', what: 'x' }], read_first: [], creates: [], action: 'Write down in the readme what the clerk can do now and what stays as it was before.', proves: [{ ids: ['DISC-01'], by: 'test_readme', start: 'the file', expect: 'the words' }], checks: [], test_first: '', done: ['the words are there'] })] })], ...o })).data;
test('usesChanged: a task that reads, changes or names what a changed task makes counts as touched', () => {
  const a = three(), b = arrange(mergePlan(a, rev({ changes: [{ task: '1.1', done: ['more'] }] }))).data;
  assert.deepEqual(usesChanged(a, b), { changed: ['01.1'], uses: ['01.2'], same: ['01.3'] });
  assert.deepEqual(usesChanged(a, a), { changed: [], uses: [], same: ['01.1', '01.2', '01.3'] });
});

const quiet = (o: Any = {}): Any => ({ texts: ['The heading of the help page says Help in place of Info. It is the only thing that is new, and all of the rest of the page stays as it is.'], items: items(), pages: [],
  data: arrange(good({ risks: [], threats: [{ boundary: 'none', category: 'Tampering', component: 'heading', severity: 'low', mitigation: '', task: '', accepted: 'a fixed word' }], plans: [plan({ title: 'New heading', objective: 'The page says Help.', truths: ['The page says Help.'], links: [], tasks: [task({ name: 'Heading', files: [{ path: 'a.html', change: 'modify', what: 'the word' }], read_first: [], creates: [], test_first: '', action: 'Change the heading.', done: ['it says Help'], proves: [{ ids: ['EX-1'], by: 'test_heading', start: 'the page', expect: 'Help' }] })] })] })).data, ...o });
test('secondLook: who had a high or medium finding that changed the plan; the reader of promises when a changed task has risk in it', () => {
  const safe = quiet().data, moved = arrange(mergePlan(safe, rev({ changes: [{ task: '1.1', done: ['more'] }] }))).data;
  const f = (reader: string, severity: string, id = 'F1'): Any => ({ id, severity, text: 'x', reader });
  const ans = (o: Any = {}): Any[] => [{ finding: 'F1', real: true, how: 'x', task: '01.1', ...o }];
  assert.deepEqual(secondLook([f('tests', 'medium')], ans(), safe, moved), ['rules', 'tests']);
  assert.deepEqual(secondLook([f('tests', 'low')], ans(), safe, moved), ['rules', 'tests'], 'a reader may call a grave thing low: what counts is that the plan changed for it');
  assert.deepEqual(secondLook([f('tests', 'low')], ans({ task: '01.9' }), safe, moved), ['rules', 'tests'], 'its finding was real: it looks at what became of it');
  const hidden = arrange(mergePlan(safe, rev({ changes: [{ task: '1.1', by_hand: ['Switch accounts: the private draft stays hidden'] }] }), true)).data;
  assert.deepEqual(secondLook([f('tests', 'low')], ans(), safe, hidden), ['rules', 'promises', 'tests'], 'risk in a manual check counts too');
  assert.deepEqual(secondLook([f('tests', 'high')], ans({ real: false }), safe, moved), ['rules']);
  assert.deepEqual(secondLook([f('tests', 'high')], ans(), safe, safe), [], 'nothing changed');
  // the privacy hole an answer opened again: a low finding of another reader, in a task that decides who sees what
  const risky = arrange(good({ threats: [{ boundary: 'account', category: 'Information disclosure', component: 'draft', severity: 'high', mitigation: 'the server says who asks', task: '1.1', accepted: '' }] })).data;
  const opened = arrange(mergePlan(risky, rev({ changes: [{ task: '1.1', edits: [{ field: 'action', old: 'Leave price() as it is.', new: 'Show the empty box to everyone.' }] }] }))).data;
  assert.deepEqual(secondLook([f('rules', 'low')], ans(), risky, opened), ['rules', 'promises']);
});

test('usesChanged across groups: a short name counts where it stands as code, and in a plan that waits for the changed one', () => {
  const whole = (o: Any = {}, links: Any[] = []): PlanData => { const three = partOf(3, {}, { read_first: ['app/report.py'], ...o }).out; three.plans[0].links = links; return arrange({ ...partOf(2).out, plans: [...partOf(2).out.plans, ...three.plans] }).data; };
  const uses = (d: PlanData, small = true): string[] => usesChanged(d, arrange(mergePlan(d, rev({ changes: [{ task: '2.1', edits: [{ field: 'action', old: 'It takes whole cents', new: 'It gives an object' }] }] }), true)).data, small).uses;
  const quiet3 = { action: 'Add the third part to the report. It takes whole cents, rounds half up and never returns less than 0.' };
  assert.deepEqual(uses(whole()), ['03.1'], 'it calls g2(cents)');
  assert.deepEqual(uses(whole({ action: `${quiet3.action} See \`g2\`.` })), ['03.1']);
  assert.deepEqual(uses(whole(quiet3)), [], 'it waits for it and uses nothing of it');
  assert.deepEqual(uses(whole(quiet3, [{ from: 'app/g3.py', to: 'app/g2.py', via: 'x' }])), ['03.1'], 'the links of the plan name the file');
  assert.deepEqual(uses(whole({ action: `${quiet3.action} The name g2 is kept.` })), ['03.1'], 'a plan that waits for it and has the name as a word');
  const free = whole({ action: `${quiet3.action} The name g2 is kept.` });
  free.plans[1]!.depends_on = [];
  assert.deepEqual(uses(free), []);
});

test('mergePlan of a small change: nothing goes away unnamed, no entry stands for two, no place is guessed', () => {
  const say = (d: PlanData, r: Any): string => (arrange(mergePlan(d, rev(r), true)).data.shape ?? []).join('\n');
  const p = three().plans[0]!;
  assert.match(say(three(), { plans: [{ ...p, id: '1', tasks: [p.tasks[0]] }] }), /plan 01 is sent again without task 01\.2.*drop_tasks/);
  assert.equal(say(three(), { plans: [{ ...p, id: '1', tasks: [p.tasks[0]] }], drop_tasks: ['1.2', '1.3'] }), '');
  const twice = arrange(good({ plans: [plan({ tasks: [task({ proves: [...task().proves, { ids: ['AC#1'], by: 'test_cost', start: '10', expect: '9' }, { ids: ['AC#1'], by: 'test_cost', start: '20', expect: '18' }] })] })] })).data;
  const one = { ids: ['AC#1'], by: 'test_cost', start: '10', expect: '8' };
  assert.match(say(twice, { changes: [{ task: '1.1', proves: [one] }] }), /2 entries of proves are named "test_cost"/);
  assert.match(say(twice, { changes: [{ task: '1.1', drop: [{ field: 'proves', name: 'test_cost' }] }] }), /2 entries of proves are named "test_cost"/);
  assert.equal(say(twice, { changes: [{ task: '1.1', proves: [one, { ...one, start: '20' }] }] }), '');
  const go = arrange(good({ plans: [plan({ tasks: [task({ action: 'Go Go Go and do all of the rest that the spec asks for here.' })] })] })).data;
  assert.match(say(go, { changes: [{ task: '1.1', edits: [{ field: 'action', old: 'Go Go', new: 'Now' }] }] }), /more than once/);
});

test('changedText of a small change: of two entries with one name the one that went away is told; a new plan with its whole frame', () => {
  const th = (category: string): Any => ({ boundary: 'b', category, component: 'Cart', severity: 'high', mitigation: 'm', task: '1.1', accepted: '' });
  const a = arrange(good({ threats: [th('Spoofing'), th('Tampering')] })).data, b = { ...a, threats: a.threats.slice(1) };
  assert.match(changedText(a, b, true), /threats, went away: Cart/);
  const c = { ...a, plans: [...a.plans, { ...a.plans[0]!, id: '02', depends_on: ['01'], truths: ['Do not round up'], tasks: [] }] };
  assert.match(changedText(a, c, true), /Plan 02 is new[^\n]*Do not round up/);
});

test('usesChanged: a name behind "function", and a plan that waits for a changed one', () => {
  const t2 = task({ id: '2.1', name: 'Other', files: [{ path: 'x.py', change: 'create', what: 'x' }], read_first: [], creates: [], action: 'Nothing in common with it, only later.', proves: [], hard: [] });
  const a = arrange(good({ plans: [plan({ tasks: [task({ creates: ['function computeCost()'] }), task({ id: '1.2', name: 'Use', files: [{ path: 'y.py', change: 'create', what: 'y' }], read_first: [], creates: [], action: 'It calls computeCost() once.', proves: [], hard: [] })] }), plan({ id: '2', depends_on: ['1'], tasks: [t2] })] })).data;
  const b = arrange(mergePlan(a, rev({ changes: [{ task: '1.1', done: ['more'] }] }), true)).data;
  assert.deepEqual(usesChanged(a, b).uses, ['01.2', '02.1']);
});

test('arrange: two plans with one id end the ordering, and the checks say it', () => {
  const same = (id: string, depends_on: string[]): Any => plan({ id, depends_on });
  const d = arrange(good({ plans: [same('1', []), same('01', ['2']), same('2', []), same('3', ['2'])] })).data;
  assert.ok(problems(d).length > 0);
});

test('the plan file: a dropped task leaves the numbers right, a quoted value stays exact, every id has its place', () => {
  const d = arrange(mergePlan(three(), rev({ drop_tasks: ['1.1'] }), true)).data;
  d.plans[0]!.truths = ['Export emits {"state":"ok"} exactly.'];
  const text = [...renderPlans(d, items(), META).values()].join('\n');
  assert.match(text, /<name>Task 2: Show it/);
  assert.match(text, /<success_criteria>[\s\S]*\{"state":"ok"\}/);
  const ui = [...renderPlans(arrange(uiGood({}, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })] })).data, [...uiItems(), { id: 'T1', kind: 'walk', text: 'See it' }], META).values()].join('\n');
  assert.match(ui, /T1, T2, … are walks in 02-LAYOUT\.md/);
  assert.match(ui, /statement: .UI#3: /);
});

test('a small change, the last look: a plan sent twice, drop and add in one, a wrong field, names, a plan that is the same', () => {
  const p = three().plans[0]!, say = (d: PlanData, r: Any): string => (arrange(mergePlan(d, rev(r), true)).data.shape ?? []).join('\n');
  assert.match(say(three(), { plans: [{ ...p, id: '1', tasks: [p.tasks[0]] }, { ...p, id: '01' }] }), /plan 01 is sent twice/);
  const q = { ids: ['AC#1'], by: 'test_cost', start: '10', expect: '9' }, d = arrange(good({ plans: [plan({ tasks: [task({ proves: [...task().proves, q, { ...q, start: '20' }] })] })] })).data;
  const drop = { field: 'proves', name: 'test_cost' };
  assert.equal(say(d, { changes: [{ task: '1.1', drop: [drop, drop], proves: [q] }] }), '');
  assert.match(say(d, { changes: [{ task: '1.1', drop: [{ field: 'action', name: 'x' }] }] }), /action has no "x"/);
  assert.ok(samePlan({ ...base(), tasks: [], drop_tasks: [], drop_plans: [] }, arrange(mergePlan(base(), rev({}), true)).data));
  const a = three(); a.plans[0]!.tasks[0]!.creates = ['data()']; a.plans[0]!.tasks[2]!.action += ' It calls data() once.';
  assert.ok(usesChanged(a, arrange(mergePlan(a, rev({ changes: [{ task: '1.1', done: ['more'] }] }), true)).data).uses.includes('01.3'));
});

test('usageOf: a resumed session reports sums: only the new part counts; no numbers stay unknown', () => {
  const mu = (o: number, c: number): Any => ({ 'model-a': { inputTokens: 1, outputTokens: o, cacheReadInputTokens: 10, cacheCreationInputTokens: 5, costUSD: c } });
  const a = usageOf({ modelUsage: mu(100, 0.5), total_cost_usd: 0.5 }, null);
  assert.deepEqual([a.tokens, a.cost_usd, a.models], [{ input: 1, output: 100, cache_read: 10, cache_write: 5 }, 0.5, ['model-a']]);
  const b = usageOf({ modelUsage: { 'model-a': { inputTokens: 2, outputTokens: 130, cacheReadInputTokens: 30, cacheCreationInputTokens: 6, costUSD: 0.7 } }, total_cost_usd: 0.7 }, a.seen);
  assert.deepEqual([b.tokens, b.cost_usd], [{ input: 1, output: 30, cache_read: 20, cache_write: 1 }, 0.2]);
  const u = usageOf({}, null);
  assert.deepEqual([u.tokens, u.cost_usd, u.models], ['unknown', 'unknown', 'unknown']);
});

test('repoFacts: tracked files only, the scripts, the ignored folders, a line count', () => {
  const dir = path.join(tmp(), 'r');
  for (const [f, t] of Object.entries(FILES)) write(path.join(dir, f), t);
  write(path.join(dir, 'package.json'), '{"scripts":{"test":"x","lint":"y"}}');
  sh(dir, 'git', ['init', '-q']);
  sh(dir, 'git', ['add', '-A']);
  const f = repoFacts(dir);
  assert.equal(f.exists('app/prices.py'), true);
  assert.equal(f.exists('app'), true);
  assert.equal(f.exists('app/ghost.py'), false);
  assert.equal(f.lines('app/prices.py'), 2);
  assert.equal(f.ignored('out/x'), true);
  assert.equal(f.ignored('app/new.py'), false);
  assert.deepEqual([...f.scripts!], ['test', 'lint']);
});

// ── the command, with a stub claude and a stub gsd_run ──────────────────────

const CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const d = process.env.STUB_DIR;
const argv = process.argv.slice(2);
const form = Object.keys(JSON.parse(argv[argv.indexOf('--json-schema') + 1]).properties);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : '');
const system = opt('--system-prompt-file') === '' ? '' : fs.readFileSync(opt('--system-prompt-file'), 'utf8');
const said = fs.readFileSync(0, 'utf8'), stdin = (opt('--resume') === '' ? system : '') + said;
const who = /At most 15 rules|^For these tasks your answer shows nothing/.test(stdin) ? 'forgot' : form.includes('pairs') ? 'together' : form.includes('compared') ? 'last' : form.includes('rules') ? 'rules' : !form.includes('findings') ? 'planner' : said.includes('break the promises') || opt('--resume').startsWith('promises') ? 'promises' : 'tests';
const n = fs.readdirSync(d).filter((f) => f.startsWith('call-' + who + '-')).length + 1;
fs.writeFileSync(path.join(d, 'pid-' + who), String(process.pid));
const at = Date.now();
if (argv.includes('stream-json') && !process.env.STUB_NO_SIGN) process.stdout.write(JSON.stringify({ type: 'stream_event', event: { type: 'message_start' } }) + '\\n');
fs.writeFileSync(path.join(d, 'call-' + who + '-' + n + '.json'), JSON.stringify({ argv, stdin, system, at, cwd: process.cwd(), window: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW || 'its own' }));
const all = JSON.parse(fs.readFileSync(path.join(d, 'answers.json'), 'utf8'));
let a = all[who][n - 1];
if (a === undefined && who === 'last') a = { session: 'last-1', cost: 0.1, out: { compared: [{ old: 'x', now: 'x', then: '' }], findings: [] } };
if (a === undefined && who === 'forgot') a = { session: 'forgot-1', cost: 0.1, out: { rules: [] } };
if (a === undefined && who === 'together') a = { session: 'together-1', cost: 0.1, out: { pairs: [{ name: 'x', made: 'x', used: 'x' }], findings: [] } };
if (a === undefined && who !== 'planner') a = { session: who + '-1', cost: 0.1, out: { findings: [] } };
if (a === undefined) { process.stderr.write('stub: no answer ' + n); process.exit(9); }
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
if (who !== 'planner' && process.env.STUB_TOGETHER) {
  const t0 = Date.now();
  while (['rules', 'promises', 'tests'].some((k) => !fs.existsSync(path.join(d, 'pid-' + k)))) { if (Date.now() - t0 > 15000) { process.stderr.write('stub: alone'); process.exit(8); } nap(20); }
}
if (a.wait) nap(a.wait);
if (a.remove) fs.rmSync(path.join(process.cwd(), a.remove));
if ((who === 'together' || who === 'forgot') && a.squeezed !== null) { // the session's own log: so many compactions in this turn; null = no log
  const at = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude'), 'projects', '-place'); fs.mkdirSync(at, { recursive: true });
  fs.appendFileSync(path.join(at, (a.session || 'plan-1') + '.jsonl'), '{"type":"user"}\\n' + '{"type":"system","subtype":"compact_boundary"}\\n'.repeat(a.squeezed || 0));
}
if (a.sleep) setTimeout(() => {}, a.sleep);
else if (a.raw !== undefined) { process.stdout.write(a.raw); process.exit(a.code || 0); }
else process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, session_id: a.session || 'plan-1', num_turns: 3, total_cost_usd: a.cost, modelUsage: a.cost === undefined ? undefined : { 'model-a': { inputTokens: n, outputTokens: 10 * n, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: a.cost } }, structured_output: a.out && JSON.parse(JSON.stringify(a.out).replaceAll('HERE', opt('--add-dir'))), permission_denials: a.denied ? [{ tool_name: 'Read', tool_input: { file_path: opt('--add-dir') + '/02-01-PLAN.md' } }] : [] }));
`;
const GSD = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), cp = require('child_process');
const a = process.argv.slice(2);
fs.appendFileSync(path.join(process.env.STUB_DIR, 'gsd.log'), JSON.stringify(a) + '\\n');
const say = (o) => process.stdout.write(JSON.stringify(o));
const fail = process.env.STUB_GSD_FAIL || '';
const k = a[0] === 'query' ? a[1] : a[0] + ' ' + a[1];
if (a[0] === 'runtime-identity') say({ packageName: '@opengsd/gsd-core', version: '1.25.0' });
else if (k === 'verify.plan-structure') say(fail === 'structure' ? { valid: false, errors: ['Task 1 is odd'], warnings: [] } : { valid: true, errors: [], warnings: [] });
else if (k === 'frontmatter.validate') say({ valid: true, missing: [], invalidValue: [] });
else if (k === 'init.plan-phase') say({ prior_verify_commands: [{ phase: '01', task: 'x', command: 'python -m pytest tests/test_prices.py' }] });
else if (k === 'check.decision-coverage-plan') say({ passed: true });
else if (k === 'check verify-command-paths' || k === 'check verify-failure-directions') say({ status: 'ok', commands: [], counts: { blocker: 0 } });
else if (k === 'state.planned-phase') { fs.appendFileSync('.planning/STATE.md', 'planned\\n'); if (fail === 'state') { process.stderr.write('state broke'); process.exit(1); } say({ updated: ['Status'] }); }
else if (k === 'roadmap.annotate-dependencies') say({ updated: true });
else if (k === 'commit') {
  if (fail === 'commit') { say({ committed: false, reason: 'hook said no' }); process.exit(0); }
  const files = a.slice(a.indexOf('--files') + 1).filter((f) => f !== '--files-removed');
  cp.execFileSync('git', ['add', '-A', '--', ...files]);
  cp.execFileSync('git', ['commit', '-q', '-m', a[2], '--', ...files]);
  say({ committed: true, reason: 'committed' });
} else { process.stderr.write('stub gsd_run: unsupported ' + a.join(' ')); process.exit(1); }
`;

/** the toolkit whose gsdt-plan runs; another one only to save what an older version sends (see SENT) */
const PLAN_PKG = process.env.GSDT_PLAN_PKG || PKG;
type World = { wt: string; stub: string; rec: string; start: (args: string[], answers: Any[]) => { child: ChildProcess; code: Promise<number | null> }; run: (args: string[], answers: Any[], env?: Record<string, string>) => { rc: number; out: string; err: string; calls: Any[]; readers: Record<'rules' | 'promises' | 'tests', Any[]>; last: Any[]; together: Any[]; record: Any }; flow: () => string; pd: string };
function world(o: { nyquist?: boolean; plans?: boolean; screens?: boolean } = {}): World {
  const root = tmp();
  const main = path.join(root, 'main'), stub = path.join(root, 'stub'), bin = path.join(root, 'bin');
  const wt = path.join(root, 'phase-2-discounts');
  for (const [f, t] of Object.entries(FILES)) write(path.join(main, f), t);
  write(path.join(main, '.gsd.conf'), 'base = main\nproviders = claude\nui_gates = off\n');
  write(path.join(main, '.planning/config.json'), JSON.stringify({ workflow: { tdd_mode: true, research: false, nyquist_validation: o.nyquist === true } }));
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP);
  write(path.join(main, '.planning/REQUIREMENTS.md'), REQS);
  write(path.join(main, '.planning/STATE.md'), '# State\n');
  write(path.join(main, '.planning/PROJECT.md'), '# Shop\n');
  const pd = path.join(wt, '.planning/phases/02-discounts');
  const inMain = (n: string): string => path.join(main, '.planning/phases/02-discounts', n);
  write(inMain('02-SPEC.md'), SPEC);
  write(inMain('02-CONTEXT.md'), CONTEXT);
  if (o.screens === true) {
    write(inMain('02-UI-SPEC.md'), UISPEC);
    write(inMain('02-LAYOUT.md'), 'user: a clerk\npages: /prices\n\n## Tasks\n\n### T1: See the new price\nstart: /prices\n- see: 45.00\n');
  } else write(inMain('02-SCREENS.md'), 'screens: no\nby: the owner\n');
  mkdirSync(stub, { recursive: true });
  write(path.join(bin, 'claude'), CLAUDE, 0o755);
  write(path.join(bin, 'gsd_run'), GSD, 0o755);
  const g = (...a: string[]): string => sh(main, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('commit', '-qm', 'init');
  g('worktree', 'add', '-q', '-b', 'phase-2-discounts', wt);
  const env = (e: Record<string, string> = {}): NodeJS.ProcessEnv => ({
    ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: root, USERPROFILE: root, CLAUDE_CONFIG_DIR: '', GSD_CLI: path.join(bin, 'gsd_run'), STUB_DIR: stub, ANTHROPIC_API_KEY: '', GSDT_FLOW_FRESH: '0',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...e,
  });
  const rec = path.join(root, 'record.json');
  const prepare = (answers: Any[]): void => {
    for (const f of readdirSync(stub)) spawnSync('rm', ['-f', path.join(stub, f)]);
    const of = (k: string): Any[] => answers.flatMap((x) => x.readers?.[k] ?? []);
    write(path.join(stub, 'answers.json'), JSON.stringify({ planner: answers.filter((x) => x.readers === undefined), rules: of('rules'), promises: of('promises'), tests: of('tests'), last: of('last'), together: of('together'), forgot: of('forgot') }));
  };
  return {
    wt, stub, rec, pd,
    flow: () => spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2'], { cwd: wt, env: env(), encoding: 'utf8' }).stdout,
    start: (args, answers) => {
      prepare(answers);
      const child = spawn('node', [path.join(PLAN_PKG, 'src/launch.mjs'), 'plan', ...args, '--record', rec], { cwd: wt, env: env(), stdio: 'ignore' });
      return { child, code: new Promise((done) => child.on('close', (c) => done(c))) };
    },
    run: (args, answers, e = {}) => {
      prepare(answers);
      const r = spawnSync('node', [path.join(PLAN_PKG, 'src/launch.mjs'), 'plan', ...args, '--record', rec], { cwd: wt, env: env(e), encoding: 'utf8', timeout: 60_000 });
      const calls = (k: string): Any[] => readdirSync(stub).filter((f) => f.startsWith(`call-${k}-`)).sort((a, b) => Number(/(\d+)\.json$/.exec(a)?.[1]) - Number(/(\d+)\.json$/.exec(b)?.[1])).map((f) => JSON.parse(readFileSync(path.join(stub, f), 'utf8')));
      return { rc: r.status ?? -1, out: r.stdout, err: r.stderr, calls: calls('planner'), readers: { rules: calls('rules'), promises: calls('promises'), tests: calls('tests') }, last: calls('last'), together: calls('together'), forgot: calls('forgot'), record: existsSync(rec) ? JSON.parse(readFileSync(rec, 'utf8')) : null };
    },
  };
}
const clean = (w: World): string => sh(w.wt, 'git', ['status', '--porcelain']);
const head = (w: World): string => sh(w.wt, 'git', ['rev-parse', 'HEAD']);
/** the three readers find nothing: the stub's own answer, $0.10 each */
const noFinding = { readers: {} };
const KINDS = ['rules', 'promises', 'tests'] as const;
const found = (reader: string, ...what: string[]): Any => ({ session: `${reader}-1`, cost: 0.1, out: { findings: what.map((x) => ({ what: x, where: 'app/prices.py:1', severity: 'high', fix: 'test it' })) } });
const alive = (w: World, who: string): boolean => {
  try {
    process.kill(Number(readFileSync(path.join(w.stub, `pid-${who}`), 'utf8')), 0);
    return true;
  } catch {
    return false;
  }
};

test('gsdt-plan run from a session leaves the worktree free; a session that wrote there before keeps it', { skip: process.platform === 'win32' ? 'POSIX processes' : false }, () => {
  const w = world(), home = path.dirname(w.wt), me = spawn('sleep', ['60'], { stdio: 'ignore' });
  const e = { CLAUDE_PID: String(me.pid), XDG_CONFIG_HOME: path.join(home, 'config') };
  const writer = (): number | undefined => readWriter(w.wt, { ...process.env, ...e })?.holder?.pid;
  try {
    const r = w.run(['2'], [{ out: good(), cost: 0.5 }, noFinding], e);
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(writer(), undefined);
    spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2'], { cwd: w.wt, env: { ...process.env, ...e, GSDT_FLOW_FRESH: '0' } });
    assert.equal(writer(), me.pid);
    w.run(['2', '--replan'], [], e); // refused, no review yet: it asked for the step all the same
    assert.equal(writer(), me.pid);
  } finally {
    me.kill('SIGKILL');
  }
});

test('gsdt-plan: plan, critic, files, ROADMAP, commit; then flow-next says review', () => {
  const w = world();
  assert.match(w.flow(), /^step=plan$/m);
  const r = w.run(['2', '--model', 'model-x'], [{ out: good(), cost: 0.5 }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=review$/m);
  assert.match(readFileSync(path.join(w.wt, '.planning/ROADMAP.md'), 'utf8'), /- \[ \] 02-01-PLAN\.md — Give a discount at the till/);
  assert.match(sh(w.wt, 'git', ['log', '-1', '--format=%s']), /^docs\(02\): create phase plan$/m);
  // the calls: read-only tools, a schema, the prompt on stdin, its own session for the critic
  assert.equal(r.calls.length, 1);
  assert.deepEqual(KINDS.map((k) => r.readers[k].length), [1, 1, 1]);
  const readers = KINDS.map((k) => r.readers[k][0]);
  // the promises and the tests need the planner's own model; comparing words does not (measured, docs/plan-planner-readers.md)
  assert.deepEqual([r.calls[0], ...readers].map((c) => c.argv[c.argv.indexOf('--model') + 1]), ['model-x', 'sonnet', 'model-x', 'model-x']);
  for (const c of [r.calls[0], ...readers]) {
    assert.equal(c.argv[c.argv.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(c.argv[c.argv.indexOf('--output-format') + 1], c === readers[1] ? 'stream-json' : 'json', 'the reader of promises gives a sign when it begins: the one of tests waits for that');
    JSON.parse(c.argv[c.argv.indexOf('--json-schema') + 1]);
    assert.equal(c.argv.includes('--resume'), false);
  }
  const p = r.calls[0].stdin as string;
  for (const s of ['02-SPEC.md', 'DISC-01', 'EDGE#2', 'app/prices.py', 'python -m pytest', 'simplest']) assert.ok(p.includes(s), s);
  assert.ok(!p.includes('OTHER-01'), 'only this phase');
  assert.equal(new Set(readers.map((c) => c.stdin)).size, 3, 'each has its own job');
  // claude reads every "@path" of a prompt into it: the plan names gsd-core's executor workflow that way
  for (const c of [r.calls[0], ...readers]) assert.doesNotMatch(c.stdin, /(^|\s)@[~./]/);
  for (const c of readers) {
    assert.match(c.stdin, /discount\(price_cents, percent\)/);
    assert.doesNotMatch(c.stdin, /execute-plan\.md/);
    assert.match(c.stdin, /02-SPEC\.md/);
  }
  // the record
  assert.equal(r.record.outcome, 'planned');
  assert.equal(r.record.schema, 2);
  assert.deepEqual(r.record.runs.map((x: Any) => x.role), ['planner', 'critic', 'critic', 'critic']);
  assert.deepEqual(r.record.runs.slice(1).map((x: Any) => x.reader).sort(), [...KINDS].sort());
  assert.equal(r.record.runs[0].cost_usd, 0.5);
  assert.equal(r.record.totals.cost_usd, 0.8);
  assert.ok(r.record.started && r.record.ended);
});

test('gsdt-plan asks for the step without using up the line on a big file: the person still sees it', () => {
  const w = world();
  write(path.join(w.pd, '02-RESEARCH.md'), 'x'.repeat(70 * 1024));
  sh(w.wt, 'git', ['add', '-A']);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'research']);
  const r = w.run(['2'], [{ out: good() }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /next: step=review/);
  const said = (): string => spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, GSDT_FLOW_FRESH: '0' } }).stderr;
  assert.match(said(), /⚠ 02-RESEARCH\.md is 70 KiB/);
  assert.doesNotMatch(said(), /RESEARCH/, 'and then it was said');
});

test('gsdt-plan: a check that fails goes back to the same session with only the problems', () => {
  const w = world();
  const bad = good({ plans: [plan({ tasks: [task({ checks: [] })] })] });
  const r = w.run(['2'], [{ out: bad, cost: 0.5 }, { out: { ...good(), drop_plans: [] }, cost: 0.7 }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  const c = r.calls[1];
  assert.equal(c.argv[c.argv.indexOf('--resume') + 1], 'plan-1');
  assert.equal(c.argv[c.argv.indexOf('--json-schema') + 1], r.calls[0].argv[r.calls[0].argv.indexOf('--json-schema') + 1], 'another schema would drop the prompt cache');
  assert.match(c.stdin, /1\.1.*no check/);
  assert.ok(!c.stdin.includes('02-SPEC.md') && c.stdin.length < 2500, 'only the problems');
  assert.deepEqual(r.record.runs.map((x: Any) => [x.role, x.cost_usd]), [['planner', 0.5], ['fix', 0.2], ['critic', 0.1], ['critic', 0.1], ['critic', 0.1]]);
  assert.ok(r.record.runs[0].problems.length > 0);
});

test('gsdt-plan: still wrong after two tries: exit 1, no plan, nothing changed, the reason said', () => {
  const w = world();
  const h = head(w);
  const bad = good({ plans: [plan({ tasks: [task({ checks: [] })] })] });
  const r = w.run(['2'], [{ out: bad }, { out: bad }, { out: bad }, { out: good() }]);
  assert.equal(r.rc, 1);
  assert.equal(r.calls.length, 3);
  assert.match(r.err, /no check/);
  assert.equal(clean(w), '');
  assert.equal(head(w), h);
  assert.equal(r.record.outcome, 'failed');
  assert.match(r.record.reason, /2 tries/);
  assert.equal(r.record.runs[0].cost_usd, 'unknown');
  assert.equal(r.record.totals.cost_usd, 'unknown');
});

/** an answer turn: every finding real, task 1.1 as given */
const answer = (ids: string[], done: string[], cost: number): Any => ({ cost, out: { ...good({ plans: [], risks: [], threats: [], answers: ids.map((finding) => ({ finding, real: true, how: 'the test names it now', task: '1.1' })) }), tasks: [task({ done })], drop_plans: [], drop_tasks: [] } });

test('gsdt-plan: three readers at the same time; their findings are numbered in a fixed order and answered in one turn', () => {
  const w = world();
  // rules ends last, tests first: the numbers stay in the order rules, promises, tests
  const first = { readers: { rules: [{ ...found('rules', 'ten or more became more than ten'), wait: 600 }], promises: [{ ...found('promises', 'a price can fall below zero'), wait: 300 }], tests: [found('tests', 'a price of zero is not tested')] } };
  // "real" with the plan as it was goes back once more; then the task really changes
  const lazy = answer(['F1', 'F2', 'F3'], task().done, 0.6);
  const r = w.run(['2'], [{ out: good(), cost: 0.5 }, first, lazy, answer(['F1', 'F2', 'F3'], ['discount(5000, 10) is 4500', 'discount(0, 10) is 0'], 0.7)], { STUB_TOGETHER: '1' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /F1[^\n]*ten or more[\s\S]*F2[^\n]*below zero[\s\S]*F3[^\n]*a price of zero/);
  assert.equal(r.calls[1].argv[r.calls[1].argv.indexOf('--resume') + 1], 'plan-1');
  assert.match(r.calls[2].stdin, /F1 is real, but task 01\.1 is as it was/);
  assert.equal(r.calls.length, 3);
  assert.deepEqual(r.record.critic.map((f: Any) => [f.id, f.reader, f.look]), [['F1', 'rules', 1], ['F2', 'promises', 1], ['F3', 'tests', 1]]);
  assert.equal(r.record.answers.length, 3);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /discount\(0, 10\) is 0/);
});

test('gsdt-plan: a second look at what the answers changed, in the readers\' own sessions, and no third', () => {
  const w = world();
  const readers = { rules: [found('rules', 'ten or more became more than ten'), { ...found('rules', 'the new wording leaves out ten itself', 'b', 'c', 'd'), cost: 0.15 }], tests: [found('tests')], promises: [found('promises')] };
  const r = w.run(['2'], [{ out: good(), cost: 0.5 }, { readers }, answer(['F1'], ['ten counts as well'], 0.6), answer(['F2', 'F3', 'F4'], ['ten counts, tested with 10'], 0.7)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(KINDS.map((k) => r.readers[k].length), [2, 2, 2]);
  for (const k of KINDS) {
    const c = r.readers[k][1];
    assert.equal(c.argv[c.argv.indexOf('--resume') + 1], `${k}-1`);
    assert.equal(c.argv[c.argv.indexOf('--json-schema') + 1], r.readers[k][0].argv[r.readers[k][0].argv.indexOf('--json-schema') + 1], 'another schema would drop the prompt cache');
    assert.match(c.stdin, /ten counts as well/);
    assert.ok(!c.stdin.includes('rounds half up'), 'only what changed');
  }
  assert.match(r.readers.rules[1].stdin, /F1[\s\S]*ten or more became more than ten[\s\S]*the test names it now/);
  assert.ok(!r.readers.tests[1].stdin.includes('ten or more became'), 'each its own findings');
  assert.match(r.calls[2].stdin, /F2[^\n]*leaves out ten itself/);
  assert.ok(!r.calls[2].stdin.includes('F5'), 'at most three each');
  assert.equal(r.calls.length, 3);
  assert.deepEqual(r.record.critic.map((f: Any) => [f.id, f.look]), [['F1', 1], ['F2', 2], ['F3', 2], ['F4', 2]]);
  assert.equal(r.record.runs.filter((x: Any) => x.reader === 'rules' && x.look === 2)[0].cost_usd, 0.05, 'a resumed session: only the new part');
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /ten counts, tested with 10/);
});

test('gsdt-plan: nothing changed by the answers: no second look; more than six findings of one reader are cut', () => {
  const w = world();
  const ids = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'];
  const no = { out: { ...good({ plans: [], risks: [], threats: [], answers: ids.map((finding) => ({ finding, real: false, how: 'price() already refuses it', task: '' })) }), tasks: [], drop_plans: [], drop_tasks: [] } };
  const r = w.run(['2'], [{ out: good() }, { readers: { tests: [found('tests', ...'abcdefgh')] } }, no]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.critic.map((f: Any) => f.id), ids);
  assert.deepEqual(KINDS.map((k) => r.readers[k].length), [1, 1, 1]);
});

test('gsdt-plan: a reader with no usable answer is asked once more; twice is a failed run, never "nothing found"', () => {
  const broken = { session: 'tests-1', cost: 0.1, out: { findings: 'none' } };
  const w = world();
  const r = w.run(['2'], [{ out: good(), cost: 0.5 }, { readers: { tests: [broken, { ...found('tests'), out: { proofs: [{ proof: 'x' }], findings: [] } }] } }]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.readers.tests.length, 2);
  assert.equal(r.readers.tests[1].argv.includes('--resume'), false, 'a fresh session');
  assert.deepEqual(r.record.runs.filter((x: Any) => x.reader === 'tests').map((x: Any) => [x.attempt, x.result]), [[1, 'error'], [2, 'ok']]);
  assert.equal(r.record.totals.cost_usd, 0.9, 'the lost try counts');
  assert.deepEqual(r.record.critic_checked.tests, [{ proof: 'x' }]);
  const x = world();
  const h = head(x);
  const t0 = Date.now();
  const b = x.run(['2'], [{ out: good() }, { readers: { tests: [broken, broken], rules: [{ sleep: 60_000 }] } }]);
  assert.equal(b.rc, 1);
  assert.ok(Date.now() - t0 < 30_000, 'the others are stopped');
  assert.match(b.record.reason, /tests.*no list of findings/);
  assert.equal(b.record.outcome, 'failed');
  assert.equal(alive(x, 'rules'), false);
  assert.equal(b.record.runs.find((y: Any) => y.reader === 'rules').result, 'stopped');
  assert.equal(b.readers.rules.length, 1, 'a stopped one is not asked again');
  assert.equal(clean(x), '');
  assert.equal(head(x), h);
});

test('gsdt-plan: a signal ends every reader and closes the record', { skip: process.platform === 'win32' }, async () => {
  const w = world();
  const nap = { sleep: 60_000 };
  const done = w.start(['2'], [{ out: good() }, { readers: { rules: [nap], promises: [nap], tests: [nap] } }]);
  const t0 = Date.now();
  while (!KINDS.every((k) => existsSync(path.join(w.stub, `call-${k}-1.json`))) && Date.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(KINDS.map((k) => alive(w, k)), [true, true, true]);
  done.child.kill('SIGTERM');
  assert.equal(await done.code, 130);
  // killed at once, but a busy machine may need a moment to clear them away
  for (let i = 0; i < 100 && KINDS.some((k) => alive(w, k)); i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(KINDS.map((k) => alive(w, k)), [false, false, false]);
  assert.equal(JSON.parse(readFileSync(w.rec, 'utf8')).outcome, 'stopped');
  assert.equal(clean(w), '');
});

test('gsdt-plan in a phase with screens: the agreed points and the pages count, through a revision, into the critic and the files', () => {
  const w = world({ screens: true });
  sh(w.wt, 'node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes, build these']);
  sh(w.wt, 'git', ['add', '-A']);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'agreed']);
  assert.match(w.flow(), /^step=plan$/m);
  const full = (o: Any = {}): Any => uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], ...o });
  const lacking = good({ plans: [plan({ tasks: [full({ hard: [stored()] })] })] });
  const fix = { ...good({ plans: [], risks: [], threats: [] }), tasks: [full()], drop_plans: [], drop_tasks: [] };
  const r = w.run(['2'], [{ out: lacking, cost: 0.5 }, { out: fix, cost: 0.6 }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /UI#1: Waiting/);
  assert.match(r.calls[1].stdin, /page \/prices of the layout/);
  assert.match(r.readers.tests[0].stdin, /- \/prices: P2 for [^\n]*late answer/);
  assert.match(r.readers.tests[0].stdin, /three prices, the clerk is signed in/);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /UI#5: Out of date/);
  assert.match(w.flow(), /^step=review$/m);
});

test('the plan of a phase with screens is one the real gsd-core can read', { skip: gsdCli() === null ? 'no gsd-core here' : false }, () => {
  const dir = path.join(tmp(), 'r'), pd = path.join(dir, '.planning/phases/02-discounts');
  for (const [f, t] of Object.entries({ ...FILES, '.planning/ROADMAP.md': ROADMAP, '.planning/STATE.md': '# State\n', '.planning/config.json': '{}' })) write(path.join(dir, f), t);
  for (const [f, t] of renderPlans(arrange(uiGood()).data, uiItems(), { ...META, open: [{ id: 'F9', text: 'EX-1 gives 44.00, <task> or | not' }] })) write(path.join(pd, f), t);
  assert.equal(planOpen(pd, '02').length, 1);
  sh(dir, 'git', ['init', '-q']);
  const ask = (...a: string[]): Any => JSON.parse(spawnSync(gsdCli() as string, a, { cwd: dir, encoding: 'utf8' }).stdout);
  const file = path.join(pd, '02-01-PLAN.md');
  const s = ask('query', 'verify.plan-structure', file);
  assert.equal(s.valid, true, JSON.stringify(s));
  assert.equal(ask('query', 'frontmatter.validate', file, '--schema', 'plan').valid, true);
  const m = JSON.stringify(ask('query', 'frontmatter.get', file));
  assert.match(m, /UI#1: Waiting/);
  assert.match(m, /long-text[^"]*(", ?")?[^}]*verification[^}]*backstop/);
  // the verifier's own queries and the security audit's register find what they read
  assert.ok(ask('query', 'verify.artifacts', file).artifacts.length > 0);
  assert.ok(ask('query', 'verify.key-links', file).links.length > 0);
  const text = readFileSync(file, 'utf8');
  const { extractThreatRegisterIds } = createRequire(import.meta.url)(path.join(path.dirname(realpathSync(gsdCli() as string)), 'lib/plan-document.cjs'));
  assert.deepEqual([...extractThreatRegisterIds(text)].map((x: Any) => x.id ?? x), ['T-02-01']);
  write(path.join(pd, '02-SPEC.md'), SPEC);
  const ex = exampleCoverage(dir, pd, '02');
  assert.deepEqual([ex.examples.map((e) => e.plans), ex.noPlan, ex.planMismatches], [[['02-01'], ['02-01']], [], []]);
});

test('gsdt-plan: gsd-core\'s own structure check counts too', () => {
  const w = world();
  const r = w.run(['2'], [{ out: good() }, { out: good() }, { out: good() }], { STUB_GSD_FAIL: 'structure' });
  assert.equal(r.rc, 1);
  assert.match(r.err, /Task 1 is odd/);
  assert.equal(clean(w), '');
});

test('gsdt-plan: a step after the files fails: everything is put back', () => {
  for (const fail of ['state', 'commit']) {
    const w = world();
    const h = head(w);
    const r = w.run(['2'], [{ out: good() }, noFinding], { STUB_GSD_FAIL: fail });
    assert.equal(r.rc, 1, fail);
    assert.match(r.err, fail === 'state' ? /state broke/ : /hook said no/);
    assert.equal(clean(w), '', fail);
    assert.equal(head(w), h);
    assert.match(w.flow(), /^step=plan$/m);
  }
});

test('gsdt-plan: an AI run past the limit is killed and reported', () => {
  const w = world();
  const t0 = Date.now();
  const r = w.run(['2', '--timeout', '0.02'], [{ sleep: 60_000 }]);
  assert.equal(r.rc, 1);
  assert.ok(Date.now() - t0 < 20_000);
  assert.match(r.err, /limit/);
  assert.equal(r.record.runs[0].result, 'timeout');
  assert.equal(r.record.runs[0].tokens, 'unknown');
  const pid = Number(readFileSync(path.join(w.stub, 'pid-planner'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), 'the program is gone');
  assert.equal(clean(w), '');
});

test('gsdt-plan: claude that fails or answers no JSON: exit 1 with its words, no plan', () => {
  const w = world();
  const r = w.run(['2'], [{ raw: 'You have hit your usage limit', code: 1 }]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /usage limit/);
  assert.equal(r.record.runs[0].result, 'error');
  assert.equal(clean(w), '');
});

test('gsdt-plan: an API key stops it before any run, unless allowed', () => {
  const w = world();
  const r = w.run(['2'], [{ out: good() }, noFinding], { ANTHROPIC_API_KEY: 'sk-x' });
  assert.equal(r.rc, 1);
  assert.match(r.err, /ANTHROPIC_API_KEY.*--allow-api-key/s);
  assert.ok(!(r.err + r.out).includes('sk-x'));
  assert.equal(r.calls.length, 0);
  assert.equal(w.run(['2', '--allow-api-key'], [{ out: good() }, noFinding], { ANTHROPIC_API_KEY: 'sk-x' }).rc, 0);
});

test('gsdt-plan: refuses the wrong step, the wrong worktree, uncommitted planning files, a record inside the repo', () => {
  const w = world();
  write(path.join(w.wt, '.planning/STATE.md'), '# State\n\nedited\n');
  let r = w.run(['2'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /STATE\.md/);
  sh(w.wt, 'git', ['checkout', '-q', '--', '.']);
  r = w.run(['3'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /phase-3-\*/);
  r = w.run(['2', '--replan'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /step=plan/);
  r = w.run(['2', '--nope'], []);
  assert.equal(r.rc, 64);
  const inRepo = spawnSync('node', [path.join(PLAN_PKG, 'src/launch.mjs'), 'plan', '2', '--record', path.join(w.wt, 'r.json')], { cwd: w.wt, env: { ...process.env, ANTHROPIC_API_KEY: '' }, encoding: 'utf8' });
  assert.equal(inRepo.status, 64);
  assert.match(inRepo.stderr, /--record/);
  assert.equal(w.run(['2'], [{ out: good() }, noFinding]).rc, 0);
  r = w.run(['2'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /step=review/);
  assert.equal(r.calls.length, 0);
});

test('gsdt-plan --dry-run: the plan is made and checked, the repo stays as it was', () => {
  const w = world();
  const h = head(w);
  const r = w.run(['2', '--dry-run'], [{ out: good() }, noFinding]);
  assert.equal(r.rc, 0, r.err);
  assert.equal(clean(w), '');
  assert.equal(head(w), h);
  assert.equal(r.record.outcome, 'dry-run');
  assert.deepEqual(readdirSync(r.record.plans_dir), ['02-01-PLAN.md']);
});

test('gsdt-plan: with the test audit on, a draft VALIDATION.md goes in with the plans', () => {
  const w = world({ nyquist: true });
  assert.equal(w.run(['2'], [{ out: good() }, noFinding]).rc, 0);
  const v = readFileSync(path.join(w.pd, '02-VALIDATION.md'), 'utf8');
  assert.match(v, /^status: draft$/m);
  assert.match(v, /^nyquist_compliant: false$/m);
  assert.match(v, /\| 02-01-01 \| 01 \| 1 \| DISC-01, DISC-02 \| T-02-01 \|/);
  assert.equal(clean(w), '');
});

/** a phase with agreed screens; its plan proves every point */
const AGREED = 'a'.repeat(64);
const change = (o: Any = {}): Any => ({ task: '1.1', was: 'The keyboard never waits', now: 'Save does nothing for half a second after the message', ...o });
function agreedScreens(spec = UISPEC): World {
  const w = world({ screens: true });
  write(path.join(w.pd, '02-UI-SPEC.md'), spec);
  sh(w.wt, 'node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes, build these']);
  sh(w.wt, 'git', ['add', '-A']);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'agreed']);
  return w;
}
const agreedPlan = (o: Any = {}): PlanData => good({ plans: [plan({ tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })] })] })], ...o });
test('gsdt-plan: the planner of a spec with page headings says the pages; another spec is asked as before', () => {
  const w = agreedScreens(PAGESPEC), form = (r: Any): string => r.calls[0].argv[r.calls[0].argv.indexOf('--json-schema') + 1];
  const r = w.run(['2'], [{ out: agreedPlan({ plans: [{ ...agreedPlan().plans[0]!, pages: ['/prices'] }] }) }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(form(r), JSON.stringify(withPages(PLAN_SCHEMA)));
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /@\S+02-UI-SPEC\.md\n(@.*\n)*Of 02-UI-SPEC\.md read by heading: .*"## Page: \/prices"\./);
  const v = agreedScreens(), q = v.run(['2'], [{ out: agreedPlan() }, noFinding]);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(form(q), JSON.stringify(PLAN_SCHEMA));
  assert.doesNotMatch(readFileSync(path.join(v.pd, '02-01-PLAN.md'), 'utf8'), /by heading/);
});

test('checkPlan: a change of the agreed screens has a place of its own; hidden in the text it is refused', () => {
  const said = (o: Any, c: Any = {}): string => uiProblems(uiGood(o), { agreed: AGREED, ...c });
  assert.equal(said({ screen_changes: [change()] }), '');
  assert.equal(said({}), '');
  assert.match(said({ assumptions: [`ui_deviation_from: ${AGREED} (the hash of the UI-SPEC)`] }), /ui_deviation[\s\S]*screen_changes/);
  assert.match(uiProblems(uiGood({}, { action: `${task().action} Note ui_deviation_from in the summary.` }), { agreed: AGREED }), /screen_changes/);
  assert.match(said({ screen_changes: [change({ task: '9.9' })] }), /screen_changes.*9\.9/);
  assert.match(said({ screen_changes: [change({ was: '' })] }), /screen_changes/);
  assert.match(said({ screen_changes: [change()] }, { agreed: '' }), /no agreed screens/);
});

test('mergePlan: a changed screen stays through a revision, and an entry with nothing in now takes it back', () => {
  const was = arrange(good({ screen_changes: [change()] })).data;
  const rev = (o: Any): PlanData => mergePlan(was, good({ plans: [], risks: [], threats: [], ...o }));
  assert.equal(rev({}).screen_changes?.length, 1);
  assert.equal(rev({ screen_changes: [change({ now: '' })] }).screen_changes?.length, 0);
});

test('gsdt-plan: a plan that changes the agreed screens says so at its top, the owner is asked once, after the review and a cheap replan', () => {
  const w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan({ screen_changes: [change()] }) }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /screen_changes/);
  const hash = /^spec: ([0-9a-f]{64})$/m.exec(readFileSync(path.join(w.pd, '02-UI-AGREED.md'), 'utf8'))![1]!;
  const text = readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8');
  assert.equal(new RegExp(`^ui_deviation_from: ${hash}$`, 'm').test(text.split('\n---\n')[0]!), true, text.slice(0, 900));
  assert.match(text, /The keyboard never waits \| Save does nothing for half a second/);
  assert.match(w.flow(), /^step=review$/m, 'the reviewer sees the change in the plan first');
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: nothing tests the wait\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  const small = { ...good({ plans: [], risks: [], threats: [], assumptions: ['none'], screen_changes: [change()], answers: [{ finding: 'F1', real: false, how: 'the test is there', task: '' }] }), tasks: [], drop_plans: [], drop_tasks: [] };
  const again = w.run(['2', '--replan'], [{ out: small }, noFinding, noFinding, noFinding], LATER);
  assert.equal(again.rc, 0, again.err + again.out);
  assert.match(again.out, /only what the review changes is written again/, 'the agreement is still the one the plan was made for');
  assert.doesNotMatch(again.out, /the whole plan is made again/);
  assert.match(w.flow(), /^step=ui-agree$/m, 'now, and before the build');
  assert.match(w.flow(), /^note=.*The keyboard never waits.*Save does nothing for half a second/m, 'each change is named');
});

/** agreed screens, and a plan that changes one of them: reviewed, replanned, and the change written into the UI-SPEC */
function changedScreen(): World & { spec: string; ui: (...a: string[]) => { rc: number; words: string }; commit: () => void } {
  const w = agreedScreens(), spec = path.join(w.pd, '02-UI-SPEC.md'), was = readFileSync(spec, 'utf8');
  const commit = (at = '2030-01-01T00:00:00Z'): void => { sh(w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: at } }); };
  assert.equal(w.run(['2'], [{ out: agreedPlan({ screen_changes: [change()] }) }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: nothing tests the wait\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  commit();
  const r = w.run(['2', '--replan'], [{ out: smallFix({ screen_changes: [change()], answers: [{ finding: 'F1', real: false, how: 'the test is there', task: '' }] }) }, noFinding, noFinding, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(w.flow(), /^step=ui-agree$/m);
  write(spec, `${was}\nSave does nothing for half a second.\n`);
  commit('2030-01-03T00:00:00Z');
  const ui = (...x: string[]): { rc: number; words: string } => { const u = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', ...x], { cwd: w.wt, encoding: 'utf8' }); return { rc: u.status ?? 1, words: u.stdout + u.stderr }; };
  return Object.assign(w, { spec: was, ui, commit: () => commit('2030-01-04T00:00:00Z') });
}
const smallFix = (o: Any): Any => ({ ...good({ plans: [], risks: [], threats: [], assumptions: ['none'], ...o }), tasks: [], drop_plans: [], drop_tasks: [] });
const AFTER_NO = { GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' };

test('the owner says no to a changed screen: the agreed words come back, the no is one finding for a cheap replan, and then the build is next', () => {
  const w = changedScreen(), spec = path.join(w.pd, '02-UI-SPEC.md');
  assert.match(w.flow(), /^then=gsdt-ui agree 2 --by .*--no "/m, 'both answers are named');
  const no = w.ui('agree', '2', '--no', `the owner: no, Save must never wait${' and so on'.repeat(600)}\u2028, but only on a phone`);
  assert.equal(no.rc, 0, no.words);
  assert.equal(readFileSync(spec, 'utf8'), w.spec, 'the UI-SPEC says again what was agreed');
  w.commit();
  assert.match(w.flow(), /^step=replan$/m);
  assert.match(w.flow(), /^note=.*Save must never wait.*but only on a phone/m, 'all of the words');
  const back = [change({ now: '' })], mended = uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['Save answers at once'] });
  const said = { ...smallFix({ screen_changes: back, answers: [{ finding: 'F201', real: false, how: 'the wait is needed', task: '' }] }) };
  const does = { ...smallFix({ screen_changes: back, answers: [{ finding: 'F201', real: true, how: 'Save answers at once', task: '1.1' }] }), tasks: [mended] };
  const r = w.run(['2', '--replan'], [{ out: said }, { out: does }, noFinding, noFinding, noFinding], AFTER_NO);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /F201[\s\S]*Save must never wait/);
  assert.match(r.calls[1].stdin, /F201[^\n]*(said no|refused)/, 'the planner cannot wave a no away');
  assert.match(r.out, /only what the review changes is written again/, 'not a new round of everything');
  assert.doesNotMatch(r.calls[0].stdin, /nothing tests the wait/, 'the review is worked in already');
  assert.match(w.flow(), /^step=execute$/m, w.flow());
});

test('after a no the plan may change the screen in another way: the owner is asked once more; the same change again is named as refused', () => {
  const w = changedScreen(), text = (): string => readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8');
  assert.equal(w.ui('agree', '2', '--no', 'the owner: no, too slow').rc, 0);
  w.commit();
  const first = text();
  write(path.join(w.pd, '02-01-PLAN.md'), `${first}\nOne more word.\n`);
  assert.match(w.flow(), /^step=ui-agree$/m, 'another plan: never the build, never the same replan for ever');
  assert.match(w.flow(), /^note=.*said no to this very change before: .*too slow/m);
  write(path.join(w.pd, '02-01-PLAN.md'), first.replace('Save does nothing for half a second', 'Save waits for the server'));
  assert.match(w.flow(), /^step=ui-agree$/m);
  assert.doesNotMatch(w.flow(), /said no to this very change/);
});

test('gsdt-ui agree --no: nothing to refuse, or words nobody saved in Git, is refused itself; the same no twice is one', () => {
  const w = changedScreen(), spec = path.join(w.pd, '02-UI-SPEC.md'), file = path.join(w.pd, '02-UI-NO.md');
  write(spec, `${readFileSync(spec, 'utf8')}not committed\n`);
  assert.match(w.ui('agree', '2', '--no', 'the owner: no').words, /not committed/);
  assert.equal(existsSync(file), false);
  sh(w.wt, 'git', ['checkout', '--', '.']);
  const plan = path.join(w.pd, '02-01-PLAN.md');
  write(plan, `${readFileSync(plan, 'utf8')}by hand\n`);
  assert.match(w.ui('agree', '2', '--no', 'the owner: no').words, /02-01-PLAN\.md.*not committed/, 'taken back later, the no would be about no plan');
  sh(w.wt, 'git', ['checkout', '--', '.']);
  write(path.join(w.pd, '02-02-PLAN.md'), 'another plan\n');
  w.commit();
  sh(w.wt, 'git', ['mv', path.join(w.pd, '02-02-PLAN.md'), path.join(w.pd, 'notes.md')]);
  assert.match(w.ui('agree', '2', '--no', 'the owner: no').words, /02-02-PLAN\.md.*not committed/, 'renamed and staged');
  assert.equal(existsSync(file), false);
  sh(w.wt, 'git', ['mv', path.join(w.pd, 'notes.md'), path.join(w.pd, '02-02-PLAN.md')]);
  write(path.join(w.pd, 'TEST-PLAN.md'), 'no plan of this phase\n');
  assert.equal(w.ui('agree', '2', '--no', 'the owner: no').rc, 0);
  const one = readFileSync(file, 'utf8');
  assert.equal(w.ui('agree', '2', '--no', 'the owner: no').rc, 0);
  assert.equal(readFileSync(file, 'utf8'), one);
  const x = agreedScreens();
  assert.equal(x.run(['2'], [{ out: agreedPlan() }, noFinding]).rc, 0);
  const none = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--no', 'the owner: no'], { cwd: x.wt, encoding: 'utf8' });
  assert.match(none.stderr, /no plan changes the agreed screens/);
});

test('gsdt-plan --replan: a review that changes an agreed screen stops at ui-agree, not at the build', () => {
  const w = agreedScreens();
  assert.equal(w.run(['2'], [{ out: agreedPlan() }, noFinding]).rc, 0);
  assert.match(w.flow(), /^step=review$/m);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: Save waits, the agreed screens say it does not\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  const t = uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['Save waits half a second'] });
  const hidden = agreedPlan({ plans: [plan({ tasks: [t] })], assumptions: ['ui_deviation_from: x, Save waits'], answers: [{ finding: 'F1', real: true, how: 'the wait stays, as the owner says', task: '1.1' }] });
  const fix = { ...good({ plans: [], risks: [], threats: [], assumptions: ['none'], screen_changes: [change({ for: 'F1' })] }), tasks: [], drop_plans: [], drop_tasks: [] };
  const r = w.run(['2', '--replan', '--owner', 'F1: yes, let it wait'], [{ out: hidden }, { out: fix }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /ui_deviation[\s\S]*screen_changes/);
  assert.match(w.flow(), /^step=ui-agree$/m);
});

test('gsdt-plan --replan: the review is folded in, a plan that goes away is removed, flow-next moves on', () => {
  const w = world();
  const p2 = plan({ id: '2', title: 'Second', depends_on: ['1'], tasks: [task({ id: '2.1', test_first: 'none: only words change', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], creates: [] })] });
  assert.equal(w.run(['2'], [{ out: good({ plans: [plan(), p2] }) }, noFinding]).rc, 0);
  assert.equal(existsSync(path.join(w.pd, '02-02-PLAN.md')), true);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\nreviewed_at: "2026-01-01T00:00:00Z"\nplans_reviewed: [02-01-PLAN.md]\n---\n\n# Review\n\n## Codex Review\n\n### Concerns\n\n- **HIGH**: zero is not tested\n- **LOW**: the second plan is not needed\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  const git = (...a: string[]): string => sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  git('add', '-A');
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  const ans = rev({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }, { finding: 'F2', real: true, how: 'dropped it', task: '2.1' }], changes: [{ task: '1.1', done: ['zero stays zero'] }], drop_plans: ['2'] });
  const r = w.run(['2', '--replan'], [{ out: ans }, noFinding], { GIT_COMMITTER_DATE: '2030-01-02T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /02-REVIEWS\.md/);
  assert.match(r.calls[0].stdin, /02-02-PLAN\.md/);
  assert.match(r.calls[0].stdin, /F2[\s\S]*the second plan is not needed/);
  assert.equal(existsSync(path.join(w.pd, '02-02-PLAN.md')), false);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /### Round 1 — [0-9a-f]{7,}[\s\S]*F1: zero is not tested/);
  assert.equal(clean(w), '');
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
  assert.match(r.out, /execute|step=/);
});

/** a phase with one plan and a committed review of three findings: at step=replan */
/** the plan kept as data goes away, as in another clone */
const forget = (w: World): void => rmSync(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan/02-plan.json'), { force: true });
function reviewed(): World {
  const w = world();
  assert.equal(w.run(['2'], [{ out: good() }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: zero is not tested\n- **LOW**: the total has no currency\n- **LOW**: the name is unclear\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  forget(w); // these tests hold the way without a kept plan: the answer is a whole plan
  return w;
}
const LATER = { GIT_COMMITTER_DATE: '2030-01-02T00:00:00Z' };

/**
 * What 0.45.0 sent to Claude for a plan that is made whole: the way that has shown its care. This file is no golden
 * that a run may write again: it was made by the code of v0.45.0, unpacked from its tag, with
 *   GSDT_PLAN_PKG=<that folder> GSDT_SAVE_SENT=1 node --test --test-name-pattern='as 0.45.0 sent' tests/ts/p21-planner.test.ts
 * The plan file inside a reader's prompt is left out: how it is laid out has changed since, on purpose.
 */
const SENT = path.join(PKG, 'tests/golden/p21-planner/sent-0.45.0.json');
/** What the three readers of a first plan are sent since they share a start (after 0.48.0): this one a run may write again, with UPDATE_GOLDEN=1, and `git diff` shows what changed. */
const READERS_SENT = path.join(PKG, 'tests/golden/p21-planner/readers-sent.json');
test('a plan that is made whole: the planner is asked as 0.45.0 sent it, word for word; the readers as it is saved since they share a start', () => {
  const sent = (r: Any, name: string): Any[] => [['planner', r.calls], ...Object.entries(r.readers)].flatMap(([who, cs]) => (cs as Any[]).map((c, i) => ({
    call: `${name}: ${who} ${i + 1}`, argv: c.argv.join('\n'),
    stdin: c.stdin.replace(/===== \S+-PLAN\.md =====\n[\s\S]*?<\/output>\n+/g, '<the plan file>\n'),
  })));
  const one = agreedScreens();
  const two = KINDS.map((k) => ({ readers: { [k]: [found(k, `${k} one`, `${k} two`)] } }));
  const again = { readers: { promises: [{ ...found('promises', 'still open'), session: 'promises-1' }] } };
  const full = (o: Any = {}): Any => uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], ...o });
  const mended = (ids: string[], done: string[]): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: ids.map((finding) => ({ finding, real: true, how: 'the test names it now', task: '1.1' })) }), tasks: [full({ done })], drop_plans: [], drop_tasks: [] } });
  // a check that fails, six findings with high ones, a second look with one more
  const a = one.run(['2'], [{ out: good({ plans: [plan({ tasks: [full({ hard: [stored()] })] })] }) }, mended([], ['it works']), ...two, mended(['F1', 'F2', 'F3', 'F4', 'F5', 'F6'], ['ten counts']), again, mended(['F7'], ['ten counts', 'zero too'])]);
  const plain = world(), few = found('tests', 'small');
  few.out.findings[0].severity = 'low';
  const b = plain.run(['2'], [{ out: good() }, { readers: { tests: [few] } }, answer(['F1'], ['ten counts'], 0.6)]);
  const old = reviewed();
  const ans = ['F1', 'F2', 'F3'].map((finding) => ({ finding, real: finding !== 'F2', how: 'done as said', task: finding === 'F2' ? '' : '1.1' }));
  const c = old.run(['2', '--replan', '--decline', 'F2: later'], [{ out: good({ answers: ans }) }, { readers: { rules: [found('rules', 'late one')] } }, answer(['F4'], ['ten counts'], 0.6)], LATER);
  for (const r of [a, b, c]) assert.equal(r.rc, 0, r.err + r.out);
  if (PLAN_PKG === PKG) assert.deepEqual([a, b, c].map((r) => r.record.runs.map((x: Any) => x.reader).indexOf('last')), [a.record.runs.length - 1, -1, -1], 'one more look, the very last, only where the last answer changed something');
  // the look at the last answer is new since 0.45.0: it and its mend come after all that was there
  const order = (r: Any): string => r.record.runs.filter((x: Any) => x.reader !== 'last').map((x: Any) => `${x.role}${x.look ?? ''}`).join(' ');
  const now: Any[] = [{ call: 'the order of the calls', argv: '', stdin: [a, b, c].map(order).join('\n') }, ...sent(a, 'screens'), ...sent(b, 'plain'), ...sent(c, 'replan, nothing kept')];
  if (process.env.GSDT_SAVE_SENT === '1') {
    assert.notEqual(PLAN_PKG, PKG, 'only an older version may write this file');
    write(SENT, `${JSON.stringify(now, null, 1)}\n`);
  }
  const isReader = (x: Any): boolean => /(rules|promises|tests) \d$/.test(x.call), place = (t: string): string => t.replace(/\S*gsdt-plan-start-\w+/g, '<the run>');
  // their flags, form, files to read, facts and start; the plan's own layout is held elsewhere
  const readers = now.filter(isReader).map((x) => ({ call: x.call, argv: place(x.argv), stdin: place(x.stdin) }));
  if (process.env.UPDATE_GOLDEN === '1') write(READERS_SENT, `${JSON.stringify(readers, null, 1)}\n`);
  assert.deepEqual(readers, JSON.parse(readFileSync(READERS_SENT, 'utf8')));
  assert.ok(readers.length > 6 && readers.every((x) => x.argv.includes('"unread"') || x.argv.includes('--resume')));
  const was = JSON.parse(readFileSync(SENT, 'utf8')) as Any[];
  assert.deepEqual(now.map((x) => x.call), was.map((x) => x.call));
  for (const [i, x] of now.entries()) {
    const m = /(rules|promises|tests) (\d)$/.exec(x.call);
    if (m !== null) { // the readers share one start since the shared start of a first plan: the same words, in another place. Their job and its rules stay word for word, and so does the plan
      const [head, tail] = was[i].stdin.split('<the plan file>') as [string, string | undefined];
      if (tail !== undefined) for (const t of [head.slice(head.indexOf('Your job'), head.indexOf('\n\n', head.indexOf('None confirmed: an empty list.'))), '<the plan file>', tail.trim()]) assert.ok(x.stdin.includes(t), `${x.call}: says all that it said: ${t.slice(0, 200)}`);
      else assert.equal(x.stdin.slice(x.stdin.indexOf('The planner answered the findings')), was[i].stdin, `${x.call}: the second look`);
      continue;
    }
    assert.equal(x.argv, was[i].argv, `${x.call}: the flags and the form`);
    assert.equal(x.stdin, was[i].stdin, `${x.call}: the prompt`);
  }
});

test('answerEffort: low only for a few findings with no high one; the answers may make the plan longer', () => {
  const f = (n: number, severity: string): Any[] => Array.from({ length: n }, () => ({ severity }));
  assert.equal(answerEffort(f(5, 'medium')), 'low');
  assert.equal(answerEffort(f(6, 'low')), '');
  assert.equal(answerEffort([...f(1, 'low'), ...f(1, 'high')]), '');
  assert.doesNotMatch(answerPrompt([{ id: 'F1', severity: 'high', text: 'X' }]), /must not grow/);
});

test('packFiles: the code the plan names, whole and once; no secret, no link, nothing past the limit unsaid', { skip: process.platform === 'win32' }, () => {
  const dir = tmp();
  for (const [f, t] of Object.entries({ ...FILES, '.env': 'KEY=hush', 'config/secret.key': 'hush', 'ops/production.env': 'hush', '.pypirc': 'hush', '.yarnrc.yml': 'hush', '.mcp.json': 'hush', 'big.py': 'x = 1\n'.repeat(400) })) write(path.join(dir, f), t);
  symlinkSync('/etc/hosts', path.join(dir, 'link.py'));
  sh(dir, 'git', ['init', '-q']);
  sh(dir, 'git', ['add', '-A', '-f']);
  const d = withTask({ read_first: ['app/report.py', 'app/prices.py', '.env', 'config/secret.key', 'ops/production.env', '.pypirc', '.yarnrc.yml', '.mcp.json', 'link.py', 'big.py'] });
  const text = packFiles(dir, d, ['pyproject.toml'], 1200);
  assert.match(text, /===== pyproject\.toml =====\n1\t\[project\]/);
  assert.equal(text.split('===== app/prices.py =====').length, 2);
  assert.doesNotMatch(text, /hush|localhost/);
  assert.match(text, /Not here, open them when needed: [^\n]*big\.py/);
});

/** a phase with two tasks, planned and reviewed */
function reviewedTwo(): World {
  const w = world();
  const other = task({ id: '1.2', name: 'Words', files: [{ path: 'README.md', change: 'create', what: 'x' }], read_first: [], creates: [], test_first: 'none: only words', action: 'Write down in the readme what the clerk can do now and what stays as it was before.', proves: [{ ids: ['AC#1'], by: 'check_readme', start: 'the file', expect: 'the word Rebate' }], checks: [{ command: 'grep -q Rebate README.md', fails_when: 'exit code 1' }], done: ['the words are there'] });
  const r = w.run(['2'], [{ out: good({ plans: [plan({ tasks: [task(), other] })] }) }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: zero is not tested\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  return w;
}
const block = (text: string, nr: number): string => text.split(`<name>Task ${nr}:`)[1]!.split('</task>')[0]!;
const mend = (o: Any = {}): Any => ({ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '1.1' }], changes: [{ task: '1.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }], done: ['zero stays zero'] }], ...o }) });

test('gsdt-plan --replan: only what the review changes is asked for, read and written; the other task is the same', () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md'), before = readFileSync(file, 'utf8');
  const r = w.run(['2', '--replan'], [mend(), noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /The plan as it is now:\n\{"plans"/);
  assert.doesNotMatch(r.calls[0].stdin, /return the whole new plan/);
  const text = readFileSync(file, 'utf8');
  assert.match(block(text, 1), /gives 0 for 0/);
  assert.equal(block(text, 2), block(before, 2));
  for (const k of KINDS) {
    const c = r.readers[k][0].stdin;
    assert.match(c, /What changed:\n[\s\S]*gives 0 for 0/);
    assert.match(c, /02-SPEC\.md[\s\S]*02-01-PLAN\.md/);
    assert.match(c, /F1: zero is not tested\n {2}real, task 01\.1: zero is tested/);
    assert.ok(!c.includes('Write down in the readme'), 'a task that uses nothing of it is not sent');
  }
  assert.deepEqual(r.record.tasks, { changed: ['01.1'], uses: [], same: ['01.2'] });
  assert.match(r.out, /as before: 01\.2/);
});

test('gsdt-plan: at a first plan a reader whose session is lost gets a start with the plan as it is by then', () => {
  const w = world(), lost = { ...found('promises', 'zero is lost'), session: 'unknown' };
  const r = w.run(['2'], [{ out: good() }, { readers: { promises: [lost] } }, answer(['F1'], ['a line of the first mend'], 0.6)], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const [a, b] = r.readers.promises;
  assert.ok(!b.argv.includes('--resume'));
  assert.doesNotMatch(a.system, /a line of the first mend/);
  assert.match(b.system, /a line of the first mend[\s\S]*<\/output>/, 'the whole plan, as it is now');
});

test('gsdt-plan --replan: a reader whose session is lost gets a start with the plan as it is by then', () => {
  const lost = { ...found('promises', 'zero is lost'), session: 'unknown' };
  const w = reviewedTwo(), r = w.run(['2', '--replan'], [mend(), { readers: { promises: [lost] } }, answer(['F2'], ['a line of the second mend'], 0.6)], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const c = r.readers.promises[1];
  assert.ok(c !== undefined && !c.argv.includes('--resume'));
  assert.match(c.system, /a line of the second mend/, 'the start says what stands there now');
});

test('gsdt-plan: the readers of a first plan share one start too: the agreement, the code that the plan names and the plan, once', () => {
  const w = world(), r = w.run(['2'], [{ out: good() }, { readers: { promises: [{ ...found('promises'), wait: 1500 }] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const { promises: [p], tests: [t], rules: [u] } = r.readers;
  assert.ok(p.system !== '' && p.system === t.system && p.system === u.system, 'the same, byte for byte');
  assert.match(p.system, /EX-1: Ada[\s\S]*def price\(item\)[\s\S]*===== \S*02-01-PLAN\.md =====\n[\s\S]*<\/output>/);
  for (const c of [p, t, u]) {
    const own = c.stdin.slice(c.system.length);
    assert.doesNotMatch(own, /<\/output>/, 'the plan is not there a second time');
    assert.match(own, /The whole plan stands at the end of the text you began with/);
  }
  const form = (c: Any): string => c.argv[c.argv.indexOf('--json-schema') + 1];
  assert.equal(form(p), form(t), 'with another form they could not share it');
  assert.ok(t.at >= p.at && t.at - p.at < 1500, 'after the first sign of the other, not after its end');
});

test('gsdt-plan --replan: the two readers of one model share their start; the second waits for the sign of the first, or for the limit', () => {
  const w = reviewedTwo(), r = w.run(['2', '--replan'], [mend(), { readers: { promises: [{ ...found('promises'), wait: 1500 }] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const { promises: [p], tests: [t], rules: [u] } = r.readers;
  assert.ok(p.system !== '' && p.system === t.system && p.system === u.system, 'the same, byte for byte');
  assert.match(p.system, /EX-1: Ada[\s\S]*def price\(item\)/);
  // what is long and the same for all stands there too, once: the findings, what changed, each changed task whole
  assert.match(p.system, /F1: zero is not tested[\s\S]*What changed:[\s\S]*Each changed task as it is now, whole:\n\{"id":"01\.1"/);
  for (const c of [p, t, u]) {
    const own = c.stdin.slice(c.system.length);
    assert.doesNotMatch(own, /zero is not tested|What changed:/, 'not a second time in its own part');
    assert.match(own, /Open the old file only for words that went away/);
  }
  const form = (c: Any): string => c.argv[c.argv.indexOf('--json-schema') + 1];
  assert.equal(form(p), form(t));
  assert.ok(t.at >= p.at && t.at - p.at < 1500, 'after its first sign, not after its end');
  const v = reviewedTwo(), q = v.run(['2', '--replan'], [mend(), { readers: { promises: [{ ...found('promises'), wait: 3000 }] } }], { ...LATER, STUB_NO_SIGN: '1', GSDT_PLAN_SIGN_MS: '300' });
  assert.equal(q.rc, 0, q.err + q.out);
  const gap = q.readers.tests[0].at - q.readers.promises[0].at;
  assert.ok(gap > 100 && gap < 3000, `no sign: it starts after the limit, before the other one ends (${gap} ms)`);
});

test('gsdt-plan --replan: a few small findings are answered at low effort, a failed answer or a high finding at the normal one; who had nothing to say does not look again', () => {
  const w = reviewedTwo(), effort = (c: Any): string => (c.argv.includes('--effort') ? c.argv[c.argv.indexOf('--effort') + 1] : '');
  const one = found('rules', 'ten is left out');
  one.out.findings[0].severity = 'medium';
  const more = { out: rev({ answers: [{ finding: 'F2', real: true, how: 'ten counts', task: '1.1' }], changes: [{ task: '1.1', done: ['ten counts'] }] }) };
  const r = w.run(['2', '--replan'], [mend(), { readers: { rules: [one] } }, { out: rev({}) }, more], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map(effort), ['', 'low', '']);
  assert.match(r.calls[2].stdin, /finding F2 has no answer/);
  assert.deepEqual(r.record.second_look, ['rules', 'promises'], 'the reader of promises: a changed task has risk in it');
  assert.deepEqual(KINDS.map((k) => r.readers[k].length), [2, 2, 1]);
  const v = reviewedTwo(), q = v.run(['2', '--replan'], [mend(), { readers: { rules: [found('rules', 'ten is left out')] } }, more], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.calls.map(effort), ['', '']);
});

test('gsdt-plan --replan: an answer that fits only in part is not taken at all; sent again, it must be whole', () => {
  const bad = mend({ changes: [{ task: '1.1', edits: [{ field: 'action', old: 'words that are not there', new: 'x' }], done: ['half of it'] }] });
  const w = reviewedTwo(), r = w.run(['2', '--replan'], [bad, { out: rev({}) }, mend(), noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /not there[\s\S]*Nothing of your last answer was taken/);
  assert.match(r.calls[2].stdin, /finding F1 has no answer/);
  assert.doesNotMatch(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half of it/);
});

test('gsdt-plan --replan: kept data that was edited, or an agreement that says something else now: the whole plan is made again', () => {
  const whole = (w: World, why: string): void => {
    const r = w.run(['2', '--replan'], [{ out: good({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }] }) }, noFinding], LATER);
    assert.equal(r.rc, 0, r.err + r.out);
    assert.match(r.calls[0].stdin, /return the whole new plan/, why);
  };
  const w = reviewedTwo(), at = path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan/02-plan.json');
  writeFileSync(at, readFileSync(at, 'utf8').replace('Write down in the readme', 'Write nothing in the readme'));
  whole(w, 'edited data');
  const v = reviewedTwo(), spec = path.join(v.pd, '02-SPEC.md');
  writeFileSync(spec, `${readFileSync(spec, 'utf8')}\nThe price is never below 1.\n`);
  sh(v.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'spec'], { cwd: v.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2029-12-31T00:00:00Z' } });
  whole(v, 'another spec');
});

test('gsdt-plan --replan: a review that found nothing is noted once, and the flow moves on', () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-REVIEWS.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('- **HIGH**: zero is not tested', 'No findings.'));
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review 2'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T10:00:00Z' } });
  const r = w.run(['2', '--replan'], [{ out: rev({}) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /### Round 1 — [0-9a-f]{7,}\n\nThe review found nothing to change/);
});

test('gsdt-plan --replan: a plan file that changes while Claude works is not written over', async () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md');
  const run = w.start(['2', '--replan'], [{ ...mend(), wait: 1500 }, noFinding]);
  for (let i = 0; i < 600 && run.child.exitCode === null && !existsSync(path.join(w.stub, 'call-planner-1.json')); i++) await new Promise((ok) => setTimeout(ok, 30));
  appendFileSync(file, '\nby hand\n');
  assert.equal(await run.code, 1);
  assert.match(readFileSync(file, 'utf8'), /by hand\n$/);
});

test('gsdt-plan --replan: a reader that did the other one\'s job has not looked: it is asked again', () => {
  const wrong = { session: 'tests-1', cost: 0.1, out: { promises: [{ promise: 'x', rests_on: 'y', wrong_when: 'z', effects: [] }], proofs: [], findings: [] } };
  const w = reviewedTwo(), r = w.run(['2', '--replan'], [mend(), { readers: { tests: [wrong] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.readers.tests.length, 2);
});

// the plan that the code of v0.45.0 wrote for reviewedTwo()'s answers: it kept no data, and its layout was another
const OLD_PLAN = path.join(PKG, 'tests/golden/p21-planner/plan-0.45.0.md');
test('gsdt-plan --replan: a plan that 0.45.0 wrote, with no kept data or with data of another version, is made whole again', () => {
  for (const kept of [null, '{"schema":0,"files":{},"data":{}}', '{"schema":1', 'same files, no plan']) {
    const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md');
    if (process.env.GSDT_SAVE_SENT === '1') {
      assert.notEqual(PLAN_PKG, PKG, 'only an older version may write this file');
      write(OLD_PLAN, readFileSync(file, 'utf8'));
    }
    const old = readFileSync(OLD_PLAN, 'utf8');
    assert.match(old, /## What this plan proves/);
    writeFileSync(file, old);
    sh(w.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'the old plan'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2029-12-31T00:00:00Z' } });
    forget(w);
    const at = path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan/02-plan.json');
    if (kept !== null) write(at, kept.startsWith('{') ? kept : JSON.stringify({ schema: 1, files: { '02-01-PLAN.md': createHash('sha256').update(old).digest('hex') }, data: { plans: 'none' } }));
    const r = w.run(['2', '--replan'], [{ out: good({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }] }) }, noFinding], LATER);
    assert.equal(r.rc, 0, `${kept}: ${r.err}${r.out}`);
    assert.match(r.calls[0].stdin, /return the whole new plan/);
    assert.doesNotMatch(readFileSync(file, 'utf8'), /## What this plan proves/);
  }
});

test('gsdt-plan --replan: a plan file changed by hand, or none kept: the whole plan is made again', () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('rounds half up', 'rounds half down'));
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'by hand'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2029-12-31T00:00:00Z' } });
  const r = w.run(['2', '--replan'], [{ out: good({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /return the whole new plan/);
  assert.match(r.out, /the whole plan is made again/);
});

test('gsdt-plan --replan: a finding that is not real changes nothing: no reader runs, and the output says so; only a serious one is judged', () => {
  const small = reviewedScreens(), q = small.run(['2', '--replan'], [refuses('F1')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.out, /changed nothing in the plan: no reader/);
  assert.deepEqual(q.record.runs.filter((x: Any) => x.role === 'critic'), []);
  const w = reviewedTwo();
  const r = w.run(['2', '--replan'], [mend({ answers: [{ finding: 'F1', real: false, how: 'EX-2 tests zero already', task: '' }], changes: [] })], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(r.out, /no reader is needed/);
  assert.deepEqual(r.record.runs.filter((x: Any) => x.role === 'critic').map((x: Any) => x.reader), ['last'], 'the planner alone does not refuse a serious one');
});

const commitAll = (w: World, m: string, date: string): void => {
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', m], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: date } });
};
test('gsdt-plan --replan: the answers go to <P>-PLAN-LEDGER.md, committed with the plans; the next round finds them there', () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md'), ledger = path.join(w.pd, '02-PLAN-LEDGER.md');
  assert.ok(!existsSync(ledger), 'a first plan has none');
  assert.equal(w.run(['2', '--replan'], [mend(), noFinding], LATER).rc, 0);
  assert.equal(clean(w), '');
  const sha = sh(w.wt, 'git', ['log', '-1', '--abbrev=7', '--format=%h', '--', '.planning/phases/02-discounts/02-REVIEWS.md']).trim();
  assert.match(readFileSync(ledger, 'utf8'), new RegExp(`## 02-01-PLAN\\.md\\n\\n### Round 1 — ${sha}[\\s\\S]*F1: zero is not tested \\| HIGH \\| Plan 01, Task 1: zero is tested`));
  assert.match(readFileSync(file, 'utf8'), new RegExp(`^### Round 1 — ${sha}$`, 'm'));
  assert.doesNotMatch(readFileSync(file, 'utf8'), /Review Feedback/);
  // a second review: its reviewer is given the answers to the first
  rmSync(path.join(w.pd, '02-REVIEWS.md'));
  assert.match(w.flow(), /^step=review$[\s\S]*02-PLAN-LEDGER\.md/m);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: a hundred is not tested\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  commitAll(w, 'review 2', '2030-01-03T00:00:00Z');
  const second = mend({ answers: [{ finding: 'F1', real: true, how: 'a hundred is tested', task: '1.1' }], changes: [{ task: '1.1', edits: [], done: ['a hundred gives nothing to pay'] }] });
  const r = w.run(['2', '--replan'], [second, noFinding], { GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /02-PLAN-LEDGER\.md/);
  assert.match(readFileSync(ledger, 'utf8'), /### Round 1 — [\s\S]*zero is tested[\s\S]*### Round 2 — [\s\S]*a hundred is tested/);
  assert.equal(readFileSync(file, 'utf8').match(/^### Round/gm)!.length, 2);
  // a change nobody committed is not written over
  rmSync(path.join(w.pd, '02-REVIEWS.md'));
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **LOW**: a name\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  commitAll(w, 'review 3', '2030-01-05T00:00:00Z');
  appendFileSync(ledger, '\nby hand\n');
  const no = w.run(['2', '--replan'], []);
  assert.equal(no.rc, 1);
  assert.match(no.err, /uncommitted[\s\S]*02-PLAN-LEDGER\.md/);
  assert.match(readFileSync(ledger, 'utf8'), /by hand\n$/);
});

test('gsdt-plan --replan: a plan from before, with the ledger inside, gives it to the file', () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('<threat_model>', () => `${LEDGER}\n\n${ROUND1}\n\n<threat_model>`));
  commitAll(w, 'an older round', '2029-12-31T00:00:00Z');
  const r = w.run(['2', '--replan'], [{ out: good({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /### Round 1 — aaaaaaa[\s\S]*\| old \| HIGH \| x \|[\s\S]*### Round 2 — [\s\S]*EX-2 tests zero/);
  assert.match(readFileSync(file, 'utf8'), /^### Round 1 — aaaaaaa\n### Round 2 — /m);
  for (const k of KINDS) assert.match(r.readers[k][0].stdin, /\| old \| HIGH \| x \|/, 'the readers still see the answers');
});

test('gsdt-plan --replan: killed when the first plan is written: the answers that stood in it are in the ledger', { skip: process.platform === 'win32' }, () => {
  const w = reviewedTwo(), file = path.join(w.pd, '02-01-PLAN.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('<threat_model>', () => `${LEDGER}\n\n${ROUND1}\n\n<threat_model>`));
  commitAll(w, 'an older round', '2029-12-31T00:00:00Z');
  const kill = path.join(path.dirname(w.wt), 'kill.cjs');
  writeFileSync(kill, `const fs = require('node:fs'), write = fs.writeFileSync;
fs.writeFileSync = (f, ...a) => { write(f, ...a); if (String(f).startsWith(process.cwd()) && /-PLAN\\.md$/.test(String(f))) process.kill(process.pid, 'SIGKILL'); };
require('node:module').syncBuiltinESMExports();
`);
  const r = w.run(['2', '--replan'], [{ out: good({ answers: [{ finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }] }) }, noFinding], { ...LATER, NODE_OPTIONS: `--require ${kill}` });
  assert.notEqual(r.rc, 0);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /\| old \| HIGH \| x \|/, 'the old plan is gone');
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /\| old \| HIGH \| x \|/);
});

test('gsdt-plan --replan: a ledger that git ignores or nobody can read stops it before Claude is asked', () => {
  const w = reviewedTwo();
  appendFileSync(path.join(w.wt, '.gitignore'), '\n*-LEDGER.md\n*-REVIEWS.md\n');
  commitAll(w, 'ignore', '2030-01-01T12:00:00Z');
  const r = w.run(['2', '--replan'], [mend(), noFinding], LATER);
  assert.equal(r.rc, 1);
  assert.equal(r.calls.length, 0);
  assert.match(r.err, /02-PLAN-LEDGER\.md[\s\S]*ignore/);
  if (process.platform === 'win32' || process.getuid?.() === 0) return;
  const x = reviewedTwo(), ledger = path.join(x.pd, '02-PLAN-LEDGER.md');
  write(ledger, `## 02-01-PLAN.md\n\n${ROUND1}\n`);
  commitAll(x, 'a ledger', '2029-12-31T00:00:00Z');
  chmodSync(ledger, 0o000);
  const q = x.run(['2', '--replan', '--dry-run'], [mend(), noFinding], LATER); // without it git's own check stops it first
  chmodSync(ledger, 0o644);
  assert.equal(q.rc, 1);
  assert.equal(q.calls.length, 0);
  assert.match(q.err, /02-PLAN-LEDGER\.md[\s\S]*cannot be read/);
});

/** a plan of four tasks whose file has about this many words */
const wordy = (words: number): { whole: Any; split: Any } => {
  const long = (id: string, o: Any = {}): Any => task({ id, action: `${task().action} ${'a '.repeat(Math.round(words / 4) - 150)}`.trim(), ...o });
  const more = (id: string): Any => long(id, { files: [{ path: 'app/prices.py', change: 'modify', what: 'x' }], test_first: 'none: the first task tests it', creates: [] });
  return {
    whole: { out: good({ plans: [plan({ tasks: [long('1.1'), more('1.2'), more('1.3'), more('1.4')] })] }) },
    split: { out: { ...good({ plans: [plan({ tasks: [long('1.1'), more('1.2')] }), plan({ id: '2', title: 'The rest', depends_on: ['1'], tasks: [more('2.1'), more('2.2')] })] }), tasks: [], drop_plans: [], drop_tasks: [] } },
  };
};
/** no compact point from the session these tests run in */
const AT = (e: Record<string, string> = {}): Record<string, string> => ({ CLAUDECODE: '', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '', GSD_COMPACT_AT: '', ...e });

test('gsdt-plan: a plan far over the words its builder can hold goes back to be split; without a known or a workable limit it does not', () => {
  const { whole, split } = wordy(11_500);
  const a = world(), r = a.run(['2'], [whole, split, noFinding], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /plan 01: 1[01]\d{3} words[^\n]*8000/);
  assert.deepEqual(readdirSync(a.pd).filter((f) => f.endsWith('-PLAN.md')).sort(), ['02-01-PLAN.md', '02-02-PLAN.md']);
  assert.doesNotMatch(r.out, /words/, 'split: nothing to warn of');
  for (const e of [{ GSD_COMPACT_AT: 'default' }, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }]) {
    const w = world(), one = w.run(['2'], [whole, noFinding], AT(e));
    assert.equal(one.rc, 0, JSON.stringify(e) + one.err + one.out);
    assert.equal(one.calls.length, 1, JSON.stringify(e));
  }
});

test('gsdt-plan: each Claude it starts gets the compact point as gsdt-start gives it', () => {
  const windows = (e: Record<string, string>): string[] => {
    const r = world().run(['2'], [{ out: good() }, noFinding], AT(e));
    assert.equal(r.rc, 0, r.err + r.out);
    return [...r.calls, ...KINDS.flatMap((k) => r.readers[k])].map((c: Any) => c.window);
  };
  assert.deepEqual(windows({}), Array(4).fill('300000'), 'the project says nothing: the default');
  assert.deepEqual(windows({ GSD_COMPACT_AT: '400000', CLAUDECODE: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }), Array(4).fill('400000'), 'what this session was started with is no word of the user');
  assert.deepEqual(windows({ GSD_COMPACT_AT: 'default', CLAUDECODE: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }), Array(4).fill('its own'));
  assert.deepEqual(windows({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }), Array(4).fill('200000'), 'one the user exported wins');
  const bad = world().run(['2'], [{ out: good() }, noFinding], AT({ GSD_COMPACT_AT: '5' }));
  assert.notEqual(bad.rc, 0);
  assert.match(bad.err, /invalid compact_at '5'/);
  assert.equal(bad.calls.length, 0, 'nothing was paid');
});

/** three plans: 4 has three tasks, 5 waits for it and speaks of it, 6 does neither */
const toCut = (): PlanData => arrange(good({
  plans: [
    plan({ id: '4', title: 'Prices', truths: ['all is there'], tasks: [
      task({ id: '4.1', files: [{ path: 'app/a.py', change: 'create', what: 'a' }], action: 'Makes a. Task 4.3 calls it.', done: ['a is there', 'and works'] }),
      task({ id: '4.2', files: [{ path: 'app/b.py', change: 'create', what: 'b' }], action: 'Goes on after task 4.1, before tasks 4.2, 4.3 and 5.1. It costs 4.3 euros.' }),
      task({ id: '4.3', files: [{ path: 'app/a.py', change: 'modify', what: 'c' }], action: 'Uses app/b.py (task 04.2), not task 14.3 or tasks 4.2 to 4.3. Add task 4.3 to 2 lists; tasks 4.1–4.3, tasks 4.1 to 4.2 and task 4.1-4.1.' }),
    ], links: [{ from: 'app/b.py', to: 'app/a.py', via: 'b()' }] }),
    plan({ id: '5', depends_on: ['4'], links: [], objective: 'Goes on from plan 4.', tasks: [task({ id: '5.1', files: [{ path: 'app/d.py', change: 'create', what: 'd' }], action: 'Calls what task 4.3 makes.' })] }),
    plan({ id: '6', depends_on: [], links: [], objective: 'Its own.', tasks: [task({ id: '6.1', files: [{ path: 'app/e.py', change: 'create', what: 'e' }], action: 'Alone.' })] }),
  ],
  risks: [{ ...good().risks[0]!, id: 'R1', task: '4.3' }, { ...good().risks[0]!, id: 'R2', task: '4.1' }], threats: [], answers: [{ finding: 'F1', real: true, how: 'see task 4.2', task: '4.2' }],
})).data;

test('cutPlan: a plan in two between two tasks, word for word; what names a moved task gets its new number', () => {
  const d = toCut(), c = cutPlan([d], '04', 1) as Exclude<ReturnType<typeof cutPlan>, string>, [n] = c.parts as [PlanData], by = (id: string): Any => n.plans.find((p) => p.id === id);
  assert.deepEqual([c.into, c.tasks], ['07', [['04.2', '07.1'], ['04.3', '07.2']]]);
  assert.deepEqual(n.plans.map((p) => p.id), ['04', '07', '05', '06'], 'the second half stands beside the first');
  assert.deepEqual(n.plans.map((p) => p.wave), [1, 2, 3, 1]);
  assert.deepEqual([by('07').depends_on, by('05').depends_on, by('06').depends_on], [['04'], ['04', '07'], []]);
  assert.match(by('07').title, /^Prices \(goes on from plan 04\)$/);
  assert.match(by('07').objective, /goes on from plan 04[\s\S]*07\.1 was its task 04\.2, 07\.2 was its task 04\.3/);
  assert.match(by('04').objective, /goes on in plan 07/);
  // the texts of the tasks: only the numbers of moved tasks are others
  assert.equal(by('04').tasks[0].action, 'Makes a. Task 07.2 calls it.');
  assert.equal(by('07').tasks[0].action, 'Goes on after task 4.1, before tasks 07.1, 07.2 and 5.1. It costs 4.3 euros.');
  assert.equal(by('07').tasks[1].action, 'Uses app/b.py (task 07.1), not task 14.3 or tasks 07.1 to 07.2. Add task 07.2 to 2 lists; tasks 4.1 and 07.1–07.2, tasks 4.1 and 07.1 and task 4.1-4.1.');
  assert.equal(by('05').tasks[0].action, 'Calls what task 07.2 makes.');
  assert.match(by('05').objective, /^Goes on from plan 4\. Of plan 04, 04\.2 \(now 07\.1\), 04\.3 \(now 07\.2\) stand in plan 07: "plan 04" means that one too\.$/);
  assert.equal(by('06').objective, 'Its own.', 'it does not speak of plan 4');
  // true after the whole plan is true after its second half
  assert.deepEqual([by('04').truths, by('07').truths], [['a is there'], ['all is there']]);
  assert.deepEqual([by('04').links, by('07').links.length], [[], 1]);
  assert.deepEqual(n.risks.map((r) => r.task), ['07.2', '04.1']);
  assert.deepEqual(n.answers.map((a) => [a.task, a.how]), [['07.1', 'see task 07.1']]);
  // nothing is lost, and nothing is said twice
  const all = (x: PlanData): string[] => x.plans.flatMap((p) => p.tasks).map((t) => JSON.stringify({ ...t, id: '' }).replace(/Add task[^"]*/, '').replace(/\d+\.\d/g, '#')).sort();
  assert.deepEqual(all(n), all(d));
  assert.equal(cutPlan([d], '05', 1), 'it is one task');
  // a range that begins in another plan: nobody can say what it means after the cut
  const odd = structuredClone(d);
  odd.plans[2]!.objective = 'See tasks 4.2 to 5.1.';
  assert.match(cutPlan([odd], '04', 1) as string, /tasks 4\.2 to 5\.1/);
  assert.notEqual(typeof cutPlan([d], '04', 2), 'string');
});

test('cutPlan: a half that is cut once more: every sentence stays true', () => {
  const again = (first: number, id: string, keep: number): Any => { const a = cutPlan([toCut()], '04', first) as Any, b = cutPlan(a.parts, id, keep) as Any; return (x: string): Any => b.parts[0].plans.find((p: Any) => p.id === x); };
  const a = again(2, '04', 1); // 04 | 08 | 07
  assert.equal(a('05').objective, 'Goes on from plan 4. Of plan 04, 04.3 (now 07.1) stands in plan 07: "plan 04" means that one too. Of plan 04, 04.2 (now 08.1) stands in plan 08: "plan 04" means that one too.');
  assert.deepEqual([a('08').depends_on, a('07').depends_on, a('05').depends_on], [['04'], ['04', '08'], ['04', '07', '08']]);
  const b = again(1, '07', 1); // 04 | 07 | 08
  assert.equal(b('08').title, 'Prices (goes on from plan 07)');
  assert.match(b('08').objective, /^This plan goes on from plan 07, which is built before it: 08\.1 was its task 07\.2\. (?!This plan goes on)/);
  assert.deepEqual([b('08').depends_on, b('05').depends_on], [['04', '07'], ['04', '07', '08']]);
});

/** the same plans, with numbers that do not say "task" before them */
const bare = (six: string, own = 'Draws b, empty until 4.3.', five = 'Runs it as built in 4.2 and 4.3.'): PlanData => {
  const d = structuredClone(toCut()), at = (i: number, k: number): Any => d.plans[i]!.tasks[k];
  at(0, 0).action = own; at(1, 0).action = five; at(2, 0).action = six;
  return d;
};

test('cutPlan: a bare number stays as it is, and the head of its plan says which task it is now', () => {
  const cut = (d: PlanData): Any => cutPlan([d], '04', 1), by = (c: Any, id: string): Any => c.parts[0].plans.find((p: Any) => p.id === id);
  const c = cut(bare('The rows of 4.2 (see 04.3), as in 4.3.'));
  assert.deepEqual(['04', '05', '06'].map((id) => by(c, id).tasks[0].action), ['Draws b, empty until 4.3.', 'Runs it as built in 4.2 and 4.3.', 'The rows of 4.2 (see 04.3), as in 4.3.'], 'no word of a task changes');
  assert.equal(by(c, '06').objective, 'Its own. Where 4.2 or 4.3 stands here alone and means a task, read task 07.1 or 07.2.', 'also a plan that does not speak of plan 4');
  assert.match(by(c, '04').objective, /goes on in plan 07\. Where 4\.3 stands here alone and means a task, read task 07\.2\.$/, 'the first half: only the number it has');
  assert.match(by(c, '05').objective, /means that one too\. Where 4\.2 or 4\.3 stands here alone/);
  assert.deepEqual(c.left, [{ task: '04.1', numbers: ['4.3'] }, { task: '05.1', numbers: ['4.2', '4.3'] }, { task: '06.1', numbers: ['4.2', '4.3'] }]);
  // what is surely no task is not told
  for (const no of ['It costs 4.3 euros, or $4.2.', 'Node 4.2, version 4.3 and v4.3.', 'At 4.3px, 4.2 % and 4.3 seconds.', 'See 4.3.1, 14.3, 4.31 and section 4.2.', 'Goes on after task 4.2 and tasks 4.2 to 4.3.']) {
    const x = cut(bare(no, 'Makes a.', 'Calls it.'));
    assert.deepEqual([by(x, '06').objective, x.left], ['Its own.', []], no);
  }
});

test('cutPlan: the head stays true when the second half is cut once more, and is no pointer itself', () => {
  const a = cutPlan([bare('As in 4.3.', 'Makes a.')], '04', 1) as Any, b = cutPlan(a.parts, '07', 1) as Any, by = (id: string): Any => b.parts[0].plans.find((p: Any) => p.id === id);
  assert.equal(by('06').objective, 'Its own. Where 4.3 stands here alone and means a task, read task 08.1.');
  assert.match(by('05').objective, /read task 07\.1 or 08\.1\./);
  assert.deepEqual(b.left, [], 'the sentences that code wrote are not counted');
});

test('cutPlan: a bare number in a risk belongs to the plan of its task', () => {
  const d = bare('Alone.', 'Makes a.', 'Calls it.');
  d.risks = [{ ...d.risks[0]!, id: 'R1', task: '06.1', finding: 'What 4.2 draws is late.' }];
  const c = cutPlan([d], '04', 1) as Any;
  assert.match(c.parts[0].plans.find((p: Any) => p.id === '06').objective, /Where 4\.2 stands here alone and means a task, read task 07\.1\./);
  assert.deepEqual(c.left, [{ task: '06.1', numbers: ['4.2'] }]);
});

/** plan 4 cut before its second task, and what a later replan makes of it */
const later = (change: (d: Any, by: (id: string) => Any) => void): { parts: PlanData[]; by: (id: string) => Any; said: string[] } => {
  const cut = cutPlan([bare('As in 4.2, until 4.3.', 'Makes a.', 'Calls it.')], '04', 1) as Any, d = structuredClone(cut.parts[0]);
  change(d, (id) => d.plans.find((p: Any) => p.id === id));
  const t = trueHeads([d]);
  return { ...t, by: (id) => t.parts[0]!.plans.find((p) => p.id === id) };
};

test('trueHeads: a new task never takes the number of one that moved', () => {
  const t = later((d, by) => {
    by('04').tasks.push(task({ id: '04.2', files: [{ path: 'app/n.py', change: 'create', what: 'n' }], action: 'New. Runs after task 4.1.' }));
    by('05').tasks[0].action = 'Calls task 4.2 and tasks 4.1 and 4.2, then task 07.1.';
    d.risks.push({ ...good().risks[0]!, id: 'R9', task: '04.2' });
    d.answers = [{ finding: 'F9', real: true, how: 'see task 4.2', task: '04.2' }];
  });
  assert.deepEqual(t.by('04').tasks.map((x: Any) => x.id), ['04.1', '04.4'], 'after the last number that plan 4 ever had');
  assert.equal(t.by('05').tasks[0].action, 'Calls task 04.4 and tasks 4.1 and 04.4, then task 07.1.');
  assert.equal(t.parts[0]!.risks.find((r) => r.id === 'R9')!.task, '04.4');
  assert.deepEqual(t.parts[0]!.answers.map((a) => [a.task, a.how]), [['04.4', 'see task 04.4']]);
  // so every sentence of the cut is as true as before
  assert.equal(t.by('06').objective, 'Its own. Where 4.2 or 4.3 stands here alone and means a task, read task 07.1 or 07.2.');
  assert.match(t.by('05').objective, /04\.2 \(now 07\.1\), 04\.3 \(now 07\.2\) stand in plan 07/);
  assert.deepEqual(t.said, ['the new task 04.2 is task 04.4 now: 04.2 was the number of what is task 07.1']);
  assert.equal(trueHeads(t.parts).parts, t.parts, 'the next replan finds nothing to do');
});

test('trueHeads: the second half goes away: no sentence speaks of it, and its numbers are free', () => {
  const t = later((d, by) => {
    d.plans = d.plans.filter((p: Any) => p.id !== '07');
    by('05').depends_on = ['04'];
    by('04').tasks.push(task({ id: '04.2', files: [{ path: 'app/b.py', change: 'create', what: 'b' }] }));
  });
  assert.deepEqual(t.by('04').tasks.map((x: Any) => x.id), ['04.1', '04.2'], 'nothing else has that number');
  assert.deepEqual([t.by('04').objective.includes('plan 07'), t.by('05').objective, t.by('06').objective], [false, 'Goes on from plan 4.', 'Its own.']);
  const one = later((_d, by) => { by('07').tasks.shift(); });
  assert.equal(one.by('06').objective, 'Its own. Where 4.3 stands here alone and means a task, read task 07.2.');
  assert.match(one.by('05').objective, /^Goes on from plan 4\. Of plan 04, 04\.3 \(now 07\.2\) stands in plan 07: "plan 04" means that one too\.$/);
  assert.match(one.by('07').objective, /^This plan goes on from plan 04, which is built before it: 07\.2 was its task 04\.3\. /);
  // the first half goes away: the second is a plan like others
  const lone = later((d) => { d.plans = d.plans.filter((p: Any) => p.id !== '04'); });
  assert.deepEqual([lone.by('07').title, /goes on from plan 04/.test(lone.by('07').objective)], ['Prices', false]);
  assert.match(lone.by('06').objective, /read task 07\.1 or 07\.2\.$/, 'the old numbers still stand there');
});

test('trueHeads: nothing to mend: the very same plans, and the words of a planner are not touched', () => {
  const same = [toCut()], cut = (cutPlan([bare('As in 4.3.')], '04', 1) as Any).parts;
  assert.equal(trueHeads(same).parts, same);
  assert.equal(trueHeads(cut).parts, cut);
  const own = later((_d, by) => { by('06').objective = 'Where 4.9 stands, read task 9.9. Of plan 08 nothing is used.'; });
  assert.equal(own.by('06').objective, 'Where 4.9 stands, read task 9.9. Of plan 08 nothing is used.');
});

test('cutLong: the longer half is as short as it can be; what a check does not like stays whole', () => {
  const d = toCut(), words = (ps: PlanData[]): Map<string, number> => new Map(ps.flatMap((x) => x.plans).map((p) => [p.id, p.tasks.reduce((n, t) => n + ({ a: 50, b: 20, c: 60 }[t.files[0]!.what] ?? 10), 0)]));
  const c = cutLong([d], 100, words, () => []);
  assert.deepEqual(c.cuts.map((x) => [x.plan, x.into, x.words, x.now]), [['04', '07', 130, [70, 60]]]);
  // the next replan of the group could not keep more plans than a group may have
  assert.deepEqual(cutLong([d], 100, words, () => [], 3).whole, [{ plan: '04', why: 'its group has 3 plans, and that is the most' }]);
  assert.equal(cutLong([d], 100, words, () => [], 4).cuts.length, 1);
  assert.deepEqual(cutLong([bare('As in 4.3.')], 100, words, () => []).cuts[0]!.left.map((x) => x.task), ['04.1', '05.1', '06.1'], 'the warning knows the places');
  const no = cutLong([d], 100, words, () => ['a rule is broken']);
  assert.deepEqual([no.cuts, no.whole], [[], [{ plan: '04', why: 'a rule is broken' }]]);
  assert.equal(no.parts[0], d, 'untouched');
  assert.deepEqual(cutLong([d], 55, words, () => []).whole, [{ plan: '07', why: 'it is one task' }], 'cut as far as it goes');
  // two groups that are built one after the other must stay so
  const [p4, p5, p6] = d.plans as [Any, Any, Any], groups = [{ ...d, plans: [p4] }, { ...d, plans: [{ ...p6, wave: 2, depends_on: ['04'] }, p5], risks: [], answers: [] }] as PlanData[];
  assert.equal(cutLong(groups, 100, words, () => []).cuts.length, 1);
  const free = [{ ...d, plans: [p4] }, { ...d, plans: [{ ...p6, wave: 2 }], risks: [], answers: [] }] as PlanData[];
  assert.match(cutLong(free, 100, words, () => []).whole[0]!.why, /later group/);
});

test('gsdt-plan: a cut warns of old numbers that stand alone, and the plan says what they are now', () => {
  const whole = structuredClone(wordy(9_200).whole), t = whole.out.plans[0].tasks[0];
  t.action = `Empty until 1.3. ${t.action}`;
  const w = world(), r = w.run(['2'], [whole, noFinding], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /⚠ after the cut of plan 01, old numbers stand alone and stay \(a task, a version or a price\?\): 1\.3 in task 01\.1;/);
  assert.match(text(w, '02-01-PLAN.md'), /Where 1\.3 stands here alone and means a task, read task 02\.1\./);
  assert.match(text(w, '02-01-PLAN.md'), /Empty until 1\.3\./);
  assert.deepEqual(r.record.cut.cuts[0].left, [{ task: '01.1', numbers: ['1.3'] }]);
});

test('gsdt-plan: a plan over the limit is cut in two by code: no more Claude, the ROADMAP names both, the review comes next', () => {
  const w = world(), r = w.run(['2'], [wordy(9_200).whole, noFinding], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1, 'it does not go back');
  const files = readdirSync(w.pd).filter((f) => f.endsWith('-PLAN.md')).sort();
  assert.deepEqual(files, ['02-01-PLAN.md', '02-02-PLAN.md']);
  for (const f of files) assert.ok(wordCount(text(w, f)) < 8000, f);
  assert.deepEqual([r.record.too_long, r.record.cut.whole, r.record.cut.cuts.map((x: Any) => [x.plan, x.into, x.tasks])], [[], [], [['01', '02', [['01.3', '02.1'], ['01.4', '02.2']]]]]);
  assert.match(r.out, /plan 01 had \d{4} words: cut before task 01\.3, word for word; the rest is plan 02/);
  assert.match(readFileSync(path.join(w.wt, '.planning/ROADMAP.md'), 'utf8'), /02-01-PLAN\.md[\s\S]*02-02-PLAN\.md/);
  assert.match(w.flow(), /^step=review$/m);
});

test('gsdt-plan --replan in groups: a cut in the last replan makes no review old and starts no new round', () => {
  // the draft that the first plan wrote, as in a project with the test audit on
  const drafted = (x: World, status = '⬜ pending'): World => {
    write(path.join(x.pd, '02-VALIDATION.md'), `---\nstatus: draft\nnyquist_compliant: false\n---\n\n| Task ID | Plan | Wave |\n|---|---|---|\n${[1, 2, 3, 4].map((k) => `| 02-0${k}-01 | 0${k} | ${k} | — | — | N/A | automated | \`x\` | ✅ | ${k === 1 ? status : '⬜ pending'} |`).join('\n')}\n\nMy own note.\n`);
    sh(x.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'draft'], { cwd: x.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:01Z' } });
    return x;
  };
  const w = drafted(seamWorld()), filler = 'a '.repeat(1950).trim(), more = (t: number): Any => ({ ...partOf(2).out.plans[0].tasks[0], id: `2.${t}`, name: `More of part 2, ${t}`, action: `Go on in app/g2.py. ${filler}`, files: [{ path: 'app/g2.py', change: 'modify', what: 'x' }], test_first: 'none: the first task tests it', creates: [] });
  const grown: Any = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives 0 for 0', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: `gives 0 for 0. ${filler}` }] }], tasks: [more(2), more(3), more(4)] }) };
  const r = w.run(['2', '--replan'], [grown, FITS], { ...LATER, ...AT() });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.cut.cuts.map((x: Any) => [x.plan, x.into]), [['02', '05']]);
  assert.match(text(w, '02-GROUPS.md'), /plans: [^\n]*02-02-PLAN\.md[^\n]*02-05-PLAN\.md/);
  assert.match(text(w, '02-03-PLAN.md'), /depends_on: \[[^\]]*"02-02"[^\]]*"02-05"/);
  assert.match(text(w, '02-05-PLAN.md'), /goes on from plan 02/);
  assert.doesNotMatch(w.flow(), /^step=(review|replan|plan)$/m);
  assert.equal(r.together.length, 1, 'the look is not done again for a cut');
  // the draft of the checks follows the plans while nobody has worked in it
  const rows = (x: World): string[] => [...text(x, '02-VALIDATION.md').matchAll(/^\| (02-\d\d-\d\d) \| \d\d \| (\d+) \|/gm)].map((m) => `${m[1]} wave ${m[2]}`);
  assert.deepEqual(rows(w), ['02-01-01 wave 1', '02-02-01 wave 2', '02-02-02 wave 2', '02-05-01 wave 3', '02-05-02 wave 3', '02-03-01 wave 4', '02-04-01 wave 5']);
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: w.wt, encoding: 'utf8' }).stdout, '', 'and is committed with them');
  assert.match(text(w, '02-VALIDATION.md'), /My own note\./);
  const v = drafted(seamWorld(), '✅ green');
  const was = rows(v), q = v.run(['2', '--replan'], [grown, FITS], { ...LATER, ...AT() });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(rows(v), was);
  assert.match(q.out, /⚠ 02-VALIDATION\.md was worked in[^\n]*old numbers/);
});

test('gsdt-plan --replan after a cut: a new task gets a number of its own; a phase that is being built is left alone', () => {
  const w = world(), first = w.run(['2'], [wordy(9_200).whole, noFinding], AT()), file = (n: number): string => path.join(w.pd, `02-0${n}-PLAN.md`);
  assert.equal(first.rc, 0, first.err + first.out);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: zero is not tested\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  // plan 01 has the tasks 01.1 and 01.2 now, so the planner takes 1.3, the old number of 02.1
  const extra = task({ id: '1.3', name: 'Zero', files: [{ path: 'app/prices.py', change: 'modify', what: 'zero' }], creates: [], test_first: 'none: the first task tests it' });
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'see task 1.3', task: '1.3' }], tasks: [extra] }) }, noFinding, noFinding, noFinding], { ...LATER, ...AT() });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /the new task 01\.3 is task 01\.5 now: 01\.3 was the number of what is task 02\.1/);
  assert.deepEqual(r.record.plan.plans.map((p: Any) => p.tasks.map((t: Any) => t.id)), [['01.1', '01.2', '01.5'], ['02.1', '02.2']]);
  assert.match(readFileSync(file(2), 'utf8'), /02\.1 was its task 01\.3, 02\.2 was its task 01\.4/, 'still true');
  assert.deepEqual(r.record.answers.map((x: Any) => [x.task, x.how]).at(-1), ['01.5', 'see task 01.5']);
  // one plan is built: no replan, no cut, no new head
  write(path.join(w.pd, '02-01-SUMMARY.md'), '# built\n');
  const was = [file(1), file(2)].map((f) => readFileSync(f, 'utf8'));
  for (const args of [['2', '--replan'], ['2']]) {
    const no = w.run(args, [], AT());
    assert.deepEqual([no.rc === 0, no.calls.length], [false, 0], no.out);
  }
  assert.deepEqual([file(1), file(2)].map((f) => readFileSync(f, 'utf8')), was);
});

test('gsdt-plan: a plan of one task over the limit is saved whole with a warning', () => {
  const one = wordy(9_200).whole, p = one.out.plans[0];
  p.tasks = [{ ...p.tasks[0], proves: p.tasks[0].proves.map((x: Any) => ({ ...x, expect: `${x.expect} ${'b '.repeat(6000)}`.trim() })) }];
  const w = world(), r = w.run(['2'], [one, noFinding], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1, 'it does not go back');
  assert.match(r.out, /⚠ 02-01-PLAN\.md has [89]\d{3} words, 8000 is the most/);
  assert.deepEqual(r.record.too_long.map((x: Any) => x.file), ['02-01-PLAN.md']);
  assert.deepEqual(r.record.cut, { cuts: [], whole: [{ plan: '01', why: 'it is one task' }] });
  assert.match(r.out, /plan 01 is too long and stays whole: it is one task/);
});

test('gsdt-plan: a paid plan is never thrown away for its size; any other fault that is left stops as before', () => {
  const { whole } = wordy(11_500), same = { out: { ...whole.out, tasks: [], drop_plans: [], drop_tasks: [] } };
  const w = world(), r = w.run(['2'], [whole, same, same, { readers: { rules: [found('rules', 'ten is left out')] } }, answer(['F1'], ['ten counts as well'], 0.6)], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 4, 'two tries for the size, then not asked again after the answer');
  assert.ok(r.record.cut.cuts.length > 0, 'what the planner did not split, code cuts');
  assert.match(w.flow(), /^step=review$/m);
  // another fault beside the size, never mended
  const x = world(), h = head(x), bad = wordy(11_500).whole;
  bad.out.plans[0].tasks[0].done = [];
  const q = x.run(['2'], [bad, bad, bad], AT());
  assert.equal(q.rc, 1);
  assert.match(q.err, /done is empty/);
  assert.equal(head(x), h);
  // what the files say is found beside the size, not after its last try
  const y = world(), z = y.run(['2'], [whole, same, same], AT({ STUB_GSD_FAIL: 'structure' }));
  assert.equal(z.rc, 1);
  assert.match(z.calls[1].stdin, /words[\s\S]*Task 1 is odd/);
});

test('gsdt-plan --findings: the review findings with their ids, and no Claude', () => {
  const w = reviewed();
  const r = w.run(['2', '--findings'], []);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /^F1 \(HIGH\): zero is not tested$/m);
  assert.match(r.out, /^F2 \(LOW\): the total has no currency$/m);
  assert.equal(r.calls.length, 0);
});

test('lastCommit: at least 7 characters, also where git is set to shorter ids: the findings file takes no less', () => {
  const dir = tmp();
  sh(dir, 'git', ['init', '-q']);
  write(path.join(dir, 'a.md'), 'x\n');
  sh(dir, 'git', ['add', 'a.md']);
  sh(dir, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'a']);
  sh(dir, 'git', ['config', 'core.abbrev', '4']);
  assert.match(lastCommit(dir, 'a.md'), /^[0-9a-f]{7,40}$/);
  assert.equal(lastCommit(dir, 'b.md'), '');
});

test('gsdt-plan --replan: the owner\'s no and the owner\'s way win over the review', () => {
  const w = reviewed();
  const a3 = { finding: 'F3', real: true, how: 'renamed it as the owner says', task: '1.1' };
  const a1 = { finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' };
  const args = ['2', '--replan', '--decline', 'F2: leave the currency for later', '--owner', 'F3: call it "unit price"'];
  // the planner folds the declined one in: it goes back
  const r = w.run(args, [{ out: good({ answers: [a1, { finding: 'F2', real: true, how: 'added the currency', task: '1.1' }, a3] }) }, { out: good({ answers: [a1, { finding: 'F2', real: false, how: 'left out, as decided', task: '' }, a3] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /The owner decided[\s\S]*F2: no, leave it out\. "leave the currency for later"[\s\S]*F3: "call it "unit price""/);
  assert.match(r.calls[1].stdin, /F2[^\n]*owner declined/);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /Review Feedback Deferred[\s\S]*F2: [^\n]*Owner: leave the currency for later/);
  // each answer is a line of the findings file, committed with the plans, under the review's commit
  const answers = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(answers, /^## Plan review — [0-9a-f]{7,}\n\n- plan F1: fixed — task 01\.1: EX-2 tests zero\n- plan F2: declined — owner: "leave the currency for later"\n- plan F3: fixed — task 01\.1: /m);
  assert.deepEqual(r.record.owner, [{ finding: 'F2', declined: true, words: 'leave the currency for later' }, { finding: 'F3', declined: false, words: 'call it "unit price"' }]);
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
});

test('gsdt-plan --replan --said: words of the owner about no finding reach the planner beside what the foreman settled', () => {
  const w = reviewed(), no = (finding: string): object => ({ finding, real: false, how: 'left out, as decided', task: '' });
  const r = w.run(['2', '--replan', '--foreman-wrong', 'F1: no', '--foreman-wrong', 'F2: no', '--foreman-wrong', 'F3: no', '--said', 'keep it short'], [{ out: good({ answers: [no('F1'), no('F2'), no('F3')] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /The owner said this about no finding in particular[^\n]*\n"keep it short"/);
  assert.equal(world().run(['2', '--said', 'x'], []).rc, 64);
});

test('gsdt-plan: --owner and --decline need --replan, a finding that exists and words; without them the prompt has no owner part', () => {
  const w = reviewed();
  for (const [args, why] of [[['--decline', 'F9: no'], /F9/], [['--decline', 'F2'], /F2: <their words>/], [['--owner', 'F1: a', '--decline', 'F1: b'], /F1.*twice/]] as const) {
    const r = w.run(['2', '--replan', ...args], []);
    assert.equal(r.rc, 64, r.err);
    assert.match(r.err, why);
    assert.equal(r.calls.length, 0);
  }
  assert.equal(w.run(['2', '--decline', 'F2: no'], []).rc, 64);
  const ans = good({ answers: ['F1', 'F2', 'F3'].map((finding) => ({ finding, real: true, how: 'did what it asks', task: '1.1' })) });
  const r = w.run(['2', '--replan'], [{ out: ans }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err);
  assert.doesNotMatch(r.calls[0].stdin, /The owner decided/);
});

test('gsdt-plan: plans written but the step still open is exit 3, never 0 or 1', () => {
  const w = reviewed();
  const ans = good({ answers: ['F1', 'F2', 'F3'].map((finding) => ({ finding, real: true, how: 'did what it asks', task: '1.1' })) });
  // committed with a date before the review: gsdt-flow-next still says replan
  const r = w.run(['2', '--replan'], [{ out: ans }, noFinding], { GIT_COMMITTER_DATE: '2029-01-01T00:00:00Z' });
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.err, /still says step=replan/);
  assert.equal(r.record.outcome, 'planned-but-open');
});

test('gsdt-plan --no-ui: the flag reaches the flow, so an open screens question does not stop it', () => {
  const w = world();
  sh(w.wt, 'git', ['rm', '-q', '.planning/phases/02-discounts/02-SCREENS.md']);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'no answer yet']);
  const no = w.run(['2'], []);
  assert.equal(no.rc, 1);
  assert.match(no.err, /step=ui-decision/);
  const r = w.run(['2', '--no-ui'], [{ out: good() }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
});

test('gsdt-plan --help and the launcher', () => {
  const r = spawnSync(path.join(PKG, 'bin/gsdt-plan'), ['--help'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  for (const s of ['EXPERIMENTAL', '--replan', '--dry-run', '--record', '--timeout', '--allow-api-key', '--model']) assert.ok(r.stdout.includes(s), s);
});

test('gsdt-plan writes through no symbolic link: a committed one could lead out of the worktree', { skip: process.platform === 'win32' }, () => {
  const w = world();
  const out = path.join(path.dirname(w.wt), 'outside.md'), map = path.join(w.wt, '.planning/ROADMAP.md');
  const was = readFileSync(map, 'utf8');
  writeFileSync(out, was);
  spawnSync('rm', [map]);
  symlinkSync(out, map);
  for (const a of [['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'link']]) spawnSync('git', a, { cwd: w.wt });
  const r = w.run(['2'], [{ out: good() }, noFinding]);
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /symbolic link.*ROADMAP\.md/);
  assert.equal(readFileSync(out, 'utf8'), was);
});

test('gsdt-plan --replan: hand-written answers are not replaced, and two answers to one finding go back', () => {
  const w = reviewed();
  const own = path.join(w.pd, '02-FINDINGS.md');
  write(own, 'my own words\n');
  const no = w.run(['2', '--replan'], []);
  assert.notEqual(no.rc, 0);
  assert.match(no.err, /uncommitted changes[\s\S]*02-FINDINGS\.md/);
  assert.equal(readFileSync(own, 'utf8'), 'my own words\n');
  rmSync(own);
  const a = (finding: string, real: boolean, how: string) => ({ finding, real, how, task: real ? '1.1' : '' });
  const rest = [a('F2', false, 'the currency is on the page already'), a('F3', false, 'the name is the agreed one')];
  const two = good({ answers: [a('F1', true, 'EX-2 tests zero'), a('F1', false, 'it is tested already'), ...rest] });
  const r = w.run(['2', '--replan'], [{ out: two }, { out: good({ answers: [a('F1', true, 'EX-2 tests zero'), ...rest] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /F1 has two answers/);
  // the fix run answers one finding twice: seen again, not half kept
  const prev = good({ answers: [a('F1', false, 'it is tested already')] }), rev = { ...good(), answers: [a('F1', true, 'one'), a('F1', false, 'and another')] };
  assert.equal(mergePlan(prev as never, rev as never).answers.length, 2);
  // an ignored file is someone's own words too
  const v = reviewed();
  write(path.join(v.wt, '.planning', '.gitignore'), '*-FINDINGS.md\n');
  sh(v.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'ignore'], { cwd: v.wt });
  write(path.join(v.pd, '02-FINDINGS.md'), 'my own words\n');
  assert.match(v.run(['2', '--replan'], []).err, /uncommitted changes[\s\S]*02-FINDINGS\.md/);
  assert.equal(readFileSync(path.join(v.pd, '02-FINDINGS.md'), 'utf8'), 'my own words\n');
});

// ── the look at the planner's last answer (docs/plan-small-plan.md) ─────────

test('bothWays: every change of a plan stands there with its old and its new words; the same plan gives nothing', () => {
  const a = arrange(good({ plans: [plan(), plan({ id: '2', tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] })] })).data;
  const copy = (): PlanData => structuredClone(a);
  assert.equal(bothWays(a, copy()), '');
  assert.equal(bothWays(a, { ...copy(), answers: [{ finding: 'F1', real: false, how: 'no', task: '' }] }), '', 'answers alone are no change');
  const b = copy();
  b.plans[0]!.tasks[0]!.action = 'Add discount(price_cents, percent) to app/prices.py. It takes whole cents and rounds half up. Leave price() as it is.';
  const t = bothWays(a, b);
  assert.match(t, /- It takes whole cents, rounds half up and never returns less than 0\.\n\s*\+ It takes whole cents and rounds half up\./);
  // one sentence before and after a change says where it stands; the rest is not told again
  const far = copy();
  far.plans[0]!.tasks[0]!.action = `${a.plans[0]!.tasks[0]!.action} It is in one file. Say what it does.`;
  assert.doesNotMatch(bothWays(a, far), /Add discount/);
  // a move is told with its place: the same sentence somewhere else is another plan
  const act = (x: string): PlanData => { const d = copy(); d.plans[0]!.tasks[0]!.action = x; return d; };
  const moved = ['Charge. Validate. Send.', 'Charge. Send. Validate.'].map((x) => bothWays(act('Validate. Charge. Send.'), act(x)));
  assert.notEqual(moved[0], moved[1]);
  const twice = 'A. Lock. Save. Unlock. B. C. Lock. Save. Unlock. D.', put = (i: number): string => { const x = twice.split(' '); x.splice(i, 0, 'Validate.'); return bothWays(act(twice), act(x.join(' '))); };
  assert.notEqual(put(2), put(7), 'the same words around it: the number says where');
  const checks = (...c: string[]): PlanData => { const d = copy(); d.plans[0]!.tasks[0]!.checks = c.map((command) => ({ command, fails_when: 'exit 1' })); return d; };
  assert.notEqual(bothWays(checks('a', 'b', 'c'), checks('b', 'a', 'c')), bothWays(checks('a', 'b', 'c'), checks('b', 'c', 'a')));
  // the order of tasks and plans is told also when something else changed
  const two = copy(), swapped = copy();
  two.plans[0]!.tasks.push({ ...structuredClone(two.plans[0]!.tasks[0]!), id: '01.2' });
  swapped.plans = structuredClone(two.plans).reverse();
  swapped.plans[1]!.tasks.reverse();
  swapped.risks = [];
  assert.match(bothWays(two, swapped), /order of the plans: was 01, 02; now 02, 01/);
  assert.match(bothWays(two, swapped), /order of the tasks: was 01\.1, 01\.2, 02\.1; now 02\.1, 01\.2, 01\.1/);
  // each kind of change is seen: also an order, a doubled entry, a plan or task that came or went
  const flips: [string, (d: PlanData) => void][] = [
    ['a proof', (d) => { d.plans[0]!.tasks[0]!.proves[0]!.expect = 'discount() returns a number'; }],
    ['a hard case', (d) => { d.plans[0]!.tasks[0]!.hard = [{ kind: 'write', names: ['price'], cases: [{ case: 'late', by: 'x', why: '' }] }]; }],
    ['one of two equal entries', (d) => { d.plans[0]!.tasks[0]!.done.push(d.plans[0]!.tasks[0]!.done[0]!); }],
    ['an order', (d) => { d.plans[0]!.tasks[0]!.files.reverse(); }],
    ['a task gone', (d) => { d.plans[1]!.tasks = []; }],
    ['a plan gone', (d) => { d.plans.pop(); }],
    ['a plan more', (d) => { d.plans.push({ ...structuredClone(d.plans[0]!), id: '03', truths: ['a new truth'] }); }],
    ['who waits', (d) => { d.plans[1]!.depends_on = ['01']; }],
    ['a wave', (d) => { d.plans[1]!.wave = 7; }],
    ['a risk', (d) => { d.risks = []; }],
    ['a threat', (d) => { d.threats[0]!.mitigation = 'nothing'; }],
    ['what is left out', (d) => { d.out_of_scope = ['coupons', 'refunds']; }],
    ['a screen change', (d) => { d.screen_changes = [{ task: '01.1', was: 'a', now: 'b' }]; }],
  ];
  for (const [what, f] of flips) {
    const x = copy();
    f(x);
    assert.equal(samePlan(a, x), false, what);
    assert.notEqual(bothWays(a, x), '', what);
    assert.notEqual(bothWays(x, a), '', `${what}, the other way`);
  }
  const gone = copy();
  gone.plans[1]!.tasks = [];
  assert.match(bothWays(a, gone), /Task 02\.1[^\n]*went away[\s\S]*rounds half up/, 'what went away is told whole');
});

/** what the reader of the last answer says; `kind` '' = it found nothing */
const lastSays = (kind: string, what = 'an old name comes back', o: Any = {}): Any => ({ session: 'last-1', cost: 0.1, out: { compared: [{ old: 'ten counts', now: '', then: 'a wrong price' }], findings: kind === '' ? [] : [{ what, where: 'app/prices.py:1', kind, fix: 'say it again' }] }, ...o });
/** a first plan whose second look finds one more thing: its answer is the planner's last */
const toTheLast = (last: Any[], ...after: Any[]): Any[] => [{ out: good(), cost: 0.5 }, { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last } }, answer(['F1'], ['ten counts as well'], 0.6), answer(['F2'], ['ten is a price'], 0.7), ...after];

test('gsdt-plan: a fresh reader looks at the last answer, only at that; a clean one ends the run', () => {
  const w = world(), r = w.run(['2', '--model', 'model-x'], toTheLast([lastSays('')]));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.equal(r.calls.length, 3);
  const c = r.last[0];
  assert.equal(c.argv.includes('--resume'), false, 'fresh');
  assert.equal(c.argv[c.argv.indexOf('--model') + 1], 'model-x');
  assert.match(c.stdin, /- ten counts as well\n\s*\+ ten is a price/, 'the old words beside the new ones');
  assert.match(c.stdin, /F2: two[^\n]*\n {2}real, task 01\.1: the test names it now/);
  assert.match(c.stdin, /02-SPEC\.md[\s\S]*02-CONTEXT\.md/);
  assert.match(c.stdin, /===== 02-01-PLAN\.md =====[\s\S]*## Every proof/);
  assert.doesNotMatch(c.stdin, /F1: one/, 'an earlier finding was looked at already');
  assert.deepEqual(r.record.runs.at(-1).reader, 'last');
  assert.deepEqual(r.record.last_look, { looks: 1, open: [] });
  assert.deepEqual(planOpen(w.pd, '02'), []);
});

test('gsdt-plan: the last answer changed nothing, or there was none: no look at it, no cost, but for a serious finding that it refuses', () => {
  const none = world().run(['2'], [{ out: good() }, { readers: { rules: [found('rules', 'one')] } }, answer(['F1'], ['ten counts'], 0.6)]);
  assert.equal(none.rc, 0, none.err + none.out);
  assert.equal(none.last.length, 0, 'the readers looked at the only answer');
  const no = { cost: 0.7, out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding: 'F2', real: false, how: 'app/prices.py:1 does it already', task: '' }] }), tasks: [], drop_plans: [], drop_tasks: [] } };
  const run = (severity: string): Any => { const two = found('rules', 'two'); two.out.findings[0].severity = severity; const r = world().run(['2'], [{ out: good(), cost: 0.5 }, { readers: { rules: [found('rules', 'one'), two] } }, answer(['F1'], ['ten counts as well'], 0.6), no]); assert.equal(r.rc, 0, r.err + r.out); return r; };
  const same = run('medium');
  assert.equal(same.last.length, 0);
  assert.equal(same.record.last_look, undefined);
  assert.deepEqual(run('high').record.last_look, { looks: 1, open: [] });
});

for (const [kind, name] of [['fault', 'brings a new fault'], ['dropped', 'drops a condition the plan had']] as const) {
  test(`gsdt-plan: a last answer that ${name} is mended once, and the mend is looked at in the same session`, () => {
    const w = world(), r = w.run(['2'], toTheLast([lastSays(kind), lastSays('')], answer(['F3'], ['ten is a price, and an old one never wins'], 0.9)));
    assert.equal(r.rc, 0, r.err + r.out);
    assert.match(r.calls[3].stdin, /F3[^\n]*an old name comes back/);
    assert.equal(r.last.length, 2);
    assert.equal(r.last[1].argv[r.last[1].argv.indexOf('--resume') + 1], 'last-1');
    assert.match(r.last[1].stdin, /F3: [^\n]*an old name comes back[\s\S]*\+ ten is a price, and an old one never wins/);
    assert.doesNotMatch(r.last[1].stdin, /ten counts as well/, 'only the mend');
    assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /an old one never wins/);
    assert.deepEqual(r.record.last_look, { looks: 2, open: [] });
    assert.deepEqual(r.record.critic.at(-1).kind, kind);
  });
}

test('gsdt-plan: a serious finding behind three small ones counts', () => {
  const x = lastSays('small', 's1');
  x.out.findings.push(...['s2', 's3', 's4'].map((what) => ({ ...x.out.findings[0], what })), { ...x.out.findings[0], kind: 'dropped', what: 'the check is gone' });
  const r = world().run(['2'], toTheLast([x, lastSays('')], answer(['F3'], ['ten is mended'], 0.9)));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[3].stdin, /F3[^\n]*the check is gone/);
  assert.doesNotMatch(r.calls[3].stdin, /s1/);
});

test('changeHidden: an order or a doubled entry that changedText does not tell', () => {
  const a = arrange(good()).data;
  const flip = (f: (t: Any) => void): boolean => { const b = structuredClone(a); f(b.plans[0]!.tasks[0]); return changeHidden(a, b, true); };
  assert.equal(flip((t) => { t.done = ['other words']; }), false);
  assert.equal(flip((t) => { t.files.push({ path: 'app/report.py', change: 'modify', what: 'x' }); }), false);
  assert.equal(flip((t) => { t.files.reverse(); t.done = ['other words']; }), true);
  assert.equal(flip((t) => { t.done.push(t.done[0]); }), true);
  const k = (...c: string[]): PlanData => { const b = structuredClone(a); b.plans[0]!.tasks[0]!.checks = c.map((command) => ({ command, fails_when: 'exit 1' })); return b; };
  assert.equal(changeHidden(k('validate', 'charge'), k('charge', 'validate --strict'), true), true, 'the checks run in their order: the place of a new one counts');
  assert.equal(changeHidden(k('validate', 'charge'), k('validate --strict', 'charge', 'send'), true), false);
});

test('gsdt-plan: an order that the second look is not told goes to the last reader, also when that look found nothing', () => {
  const t = task({ checks: [...task().checks, { command: 'python -m pytest', fails_when: 'non-zero exit' }] });
  const turned = { cost: 0.6, out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding: 'F1', real: true, how: 'x', task: '1.1' }] }), tasks: [{ ...t, checks: [...t.checks].reverse(), done: ['ten counts'] }], drop_plans: [], drop_tasks: [] } };
  const r = world().run(['2'], [{ out: good({ plans: [plan({ tasks: [t] })] }), cost: 0.5 }, { readers: { rules: [found('rules', 'one')] } }, turned]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /, checks:/);
});

test('gsdt-plan --findings: a review that is not folded in yet is never dropped for what is open', () => {
  const w = world(), body = (x: string): string => `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: ${x}\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`;
  const same = { GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' };
  assert.equal(w.run(['2'], toTheLast([lastSays('fault'), lastSays('fault', 'still an old name')], answer(['F3'], ['ten is mended'], 0.9)), same).rc, 0);
  const file = path.join(w.pd, '02-REVIEWS.md');
  write(file, body('zero is not tested'));
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, ...same } });
  const ask = (): string => w.run(['2', '--findings'], []).out;
  assert.match(ask(), /^F1 \(high\): zero is not tested[\s\S]*^F104 \(high\): [^\n]*still an old name/mi, 'committed in the same second as the plan');
  // a word put right in the plan by hand does not fold a review in
  appendFileSync(path.join(w.pd, '02-01-PLAN.md'), '\nby hand\n');
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'words'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' } });
  assert.match(ask(), /zero is not tested[\s\S]*^F104 /m);
  const v = reviewedTwo();
  assert.equal(v.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  write(path.join(v.pd, '02-REVIEWS.md'), body('a new thing'));
  assert.match(v.run(['2', '--findings'], []).out, /^F1 \(high\): a new thing[\s\S]*^F105 /mi, 'changed since, not committed');
  const dirty = v.run(['2', '--replan'], []);
  assert.equal(dirty.rc, 1);
  assert.match(dirty.err, /02-REVIEWS\.md[\s\S]*commit/, 'its answers would take the place of those to the review before it');
});

test('gsdt-plan: a small remark on the last answer is written down, not mended', () => {
  const r = world().run(['2'], toTheLast([lastSays('small', 'a word is odd')]));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 3);
  assert.match(r.out, /a word is odd/);
  assert.deepEqual(r.record.last_look, { looks: 1, open: [] });
});

test('gsdt-plan: still a serious fault after the one mend: written, said to be not ready, and it goes on into the review and the replan', () => {
  const w = world(), r = w.run(['2'], toTheLast([lastSays('fault'), lastSays('fault', 'EX-1 gives 44.00 now')], answer(['F3'], ['ten is mended'], 0.9)));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 2, 'never a third look');
  assert.equal(r.calls.length, 4, 'never a second mend');
  assert.match(r.out, /NOT ready to build[\s\S]*44\.00 now/);
  assert.doesNotMatch(r.out, /✔ 1 plan/);
  assert.equal(r.record.outcome, 'planned-not-ready');
  assert.equal(r.record.last_look.open.length, 1);
  assert.equal(clean(w), '');
  const open = planOpen(w.pd, '02');
  assert.equal(open.length, 1);
  assert.match(open[0]!.text, /44\.00 now/);
  assert.match(w.flow(), /^step=review$/m);
  // the review found nothing: the fault goes to the planner all the same
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\nNo findings.\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  const list = w.run(['2', '--findings'], []);
  assert.match(list.out, /^F104 \(high\): [^\n]*44\.00 now/m, 'a number no review has');
  const q = w.run(['2', '--replan'], [mend({ answers: [{ finding: 'F104', real: true, how: 'done', task: '1.1' }] })], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.calls[0].stdin, /F104 \(high\): [^\n]*44\.00 now/);
  assert.deepEqual(planOpen(w.pd, '02'), [], 'closed: the mark is gone');
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
  const answers = path.join(w.pd, '02-FINDINGS.md');
  assert.ok(!existsSync(answers) || !readFileSync(answers, 'utf8').includes('plan F104'), 'FINDINGS.md answers the review, which has no F104');
});

/** a replan whose last look finds a serious fault twice */
const lastBad = (): Any[] => [mend(), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } },
  ...[['F2', 'a'], ['F3', 'b'], ['F4', 'c']].map(([f, x]) => ({ out: rev({ answers: [{ finding: f, real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', done: [`${x} counts`] }] }) }))];

test('gsdt-plan --replan: a serious fault left is exit 3, and gsdt-flow-next says replan until it is closed', () => {
  const w = reviewedTwo(), r = w.run(['2', '--replan'], lastBad(), LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.err, /NOT ready to build[\s\S]*still an old name[\s\S]*gsdt-plan 2 --replan/);
  assert.equal(r.record.outcome, 'planned-not-ready');
  assert.equal(clean(w), '');
  const flow = w.flow();
  assert.match(flow, /^step=replan$/m);
  assert.match(flow, /still an old name/);
  const answers = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  // the next round is about the open fault alone: the review is folded in already
  const list = w.run(['2', '--findings'], []);
  assert.match(list.out, /^F105 \(high\): [^\n]*still an old name/m);
  // the owner's no to F1 was about the review: it never lands on what is open now
  assert.equal(w.run(['2', '--replan', '--decline', 'F1: not now'], []).rc, 64);
  assert.doesNotMatch(list.out, /zero is not tested/);
  const again = { out: rev({ answers: [{ finding: 'F105', real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', done: ['an old name never wins'] }] }) };
  const q = w.run(['2', '--replan'], [again, noFinding], { GIT_COMMITTER_DATE: '2030-01-03T00:00:00Z' });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.doesNotMatch(q.calls[0].stdin, /zero is not tested/);
  assert.equal(readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8'), answers, 'the answers to the review stay');
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
});

test('gsdt-plan --replan: "not real" does not close an open fault by itself: the reader looks at the reason; the owner\'s no does', () => {
  const w = reviewedTwo();
  assert.equal(w.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  const no = (finding: string): Any => ({ out: rev({ answers: [{ finding, real: false, how: 'app/prices.py:1 stops it already', task: '' }] }) });
  const at = (d: number): Record<string, string> => ({ GIT_COMMITTER_DATE: `2030-01-0${d}T00:00:00Z` });
  const r = w.run(['2', '--replan'], [no('F105'), { readers: { last: [lastSays('fault', 'it does not stop it'), lastSays('fault', 'it does not stop it')] } }, no('F106')], at(3));
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.last[0].stdin, /not real: app\/prices\.py:1 stops it already/);
  const ok = w.run(['2', '--replan'], [no('F107'), { readers: { last: [{ session: 'last-1', cost: 0.1, out: { compared: [], findings: [] } }] } }], at(4));
  assert.equal(ok.rc, 0, ok.err + ok.out);
  assert.equal(ok.last.length, 1);
  // the foreman's "wrong" is not the owner's no: the reader still looks
  const f = reviewedTwo();
  assert.equal(f.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  const its = f.run(['2', '--replan', '--foreman-wrong', 'F105: the review is wrong'], [no('F105'), { readers: { last: [lastSays('fault', 'it does not stop it'), lastSays('fault', 'it does not stop it')] } }, no('F106')], at(3));
  assert.equal(its.rc, 3, its.err + its.out);
  assert.equal(its.last.length > 0, true);
  const v = reviewedTwo();
  assert.equal(v.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  const said = v.run(['2', '--replan', '--decline', 'F105: we live with it'], [no('F105')], at(3));
  assert.equal(said.rc, 0, said.err + said.out);
  assert.equal(said.last.length, 0);
  assert.match(readFileSync(path.join(v.pd, '02-PLAN-LEDGER.md'), 'utf8'), /Owner: we live with it/);
});

test('gsdt-plan: a look at the last answer that is cut, unreadable or compared nothing is asked once more; twice is a failed run', () => {
  const bad: [string, Any][] = [['no JSON', { raw: 'cut' }], ['no findings', { session: 'last-1', out: { compared: [{ old: 'a', now: 'a', then: '' }] } }], ['compared nothing', { session: 'last-1', out: { compared: [], findings: [] } }], ['a kind that does not exist', lastSays('odd')],
    ['compared empty words', { session: 'last-1', out: { compared: [{ old: ' ', now: '', then: 'x' }], findings: [] } }], ['compared no thing', { session: 'last-1', out: { compared: [null], findings: [] } }], ['compared things that are no words', { session: 'last-1', out: { compared: [{ old: 'a', now: 'a', then: '' }, { old: {}, now: '', then: '' }], findings: [] } }], ['no list of what it compared', { session: 'last-1', out: { findings: [] } }]];
  for (const [what, x] of bad) {
    const w = world(), h = head(w), r = w.run(['2'], toTheLast([x, x, lastSays('')]));
    assert.equal(r.rc, 1, `${what}: ${r.err}${r.out}`);
    assert.match(r.err, /last answer/, what);
    assert.equal(r.last.length, 2, what);
    assert.equal(head(w), h, what);
    assert.equal(clean(w), '', what);
    assert.notEqual(r.record.plan, undefined, 'the plan as it was is in the record');
  }
  const once = world().run(['2'], toTheLast([{ raw: 'cut' }, lastSays('')]));
  assert.equal(once.rc, 0, once.err + once.out);
  const late = world(), t = late.run(['2', '--timeout', '0.05'], toTheLast([{ sleep: 60_000 }]));
  assert.equal(t.rc, 1);
  assert.equal(t.last.length, 1, 'past its time it is not asked again');
});

test('gsdt-plan: stopped from outside during the last look (as a money stop does): nothing is written, no plan is called ready', { skip: process.platform === 'win32' }, async () => {
  const w = world(), h = head(w), p = w.start(['2'], toTheLast([{ sleep: 60_000 }]));
  const t0 = Date.now();
  while (!existsSync(path.join(w.stub, 'call-last-1.json'))) {
    assert.ok(Date.now() - t0 < 30_000, 'the last look began');
    await new Promise((ok) => setTimeout(ok, 30));
  }
  p.child.kill('SIGTERM');
  assert.equal(await p.code, 130);
  assert.equal(JSON.parse(readFileSync(w.rec, 'utf8')).outcome, 'stopped');
  assert.equal(head(w), h);
  assert.equal(clean(w), '');
});

test('gsdt-plan: a mend of the last answer that fails the checks goes back as every answer does', () => {
  const r = world().run(['2'], toTheLast([lastSays('fault'), lastSays('')], answer(['F3'], ['ten is a price'], 0.9), answer(['F3'], ['ten is mended'], 1)));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[4].stdin, /F3 is real, but task 01\.1 is as it was/);
});

test('gsdt-plan: a new plan that a first plan\'s answer brought is told whole to the last reader: the second look gets only its title', () => {
  const p2 = plan({ id: '2', title: 'Second', truths: ['a truth nobody read'], depends_on: ['1'], tasks: [task({ id: '2.1', test_first: 'none: only words change', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], creates: [] })] });
  const more = { cost: 0.6, out: { ...good({ plans: [p2], risks: [], threats: [], answers: [{ finding: 'F1', real: true, how: 'a second plan', task: '2.1' }] }), tasks: [], drop_plans: [], drop_tasks: [] } };
  const r = world().run(['2'], [{ out: good(), cost: 0.5 }, { readers: { rules: [found('rules', 'one')] } }, more]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /a truth nobody read/);
});

test('planOpen: the marks of the plans of this phase, and only those; once a plan ran nothing is open', () => {
  const d = tmp(), body = '# x\n\n## Open: not ready to build\n\nWords.\n\n- F3: one | two\n- F4: three\n\n## Other\n\n- F9: no\n';
  write(path.join(d, '02-01-PLAN.md'), body);
  write(path.join(d, '12-01-PLAN.md'), body);
  assert.deepEqual(planOpen(d, '02').map((x) => x.text), ['one | two', 'three']);
  write(path.join(d, '02-01-PLAN.md'), body.replace(/\n/g, '\r\n'));
  assert.equal(planOpen(d, '02').length, 2);
  write(path.join(d, '02-99-SUMMARY.md'), 'x');
  assert.equal(planOpen(d, '02').length, 2, 'a summary of no plan says nothing');
  write(path.join(d, '02-01-PLAN.md'), `<objective>\n## Open: not ready to build\n- none here\n</objective>\n\n<tasks>\n</tasks>\n\n${body}`);
  assert.deepEqual(planOpen(d, '02').map((x) => x.id), ['F3', 'F4'], 'words of the plan that look like it do not hide it');
  write(path.join(d, '02-01-PLAN.md'), `${body}\n<verification>\nx\n</tasks>\n</verification>\n`);
  assert.equal(planOpen(d, '02').length, 2, 'a tag after it does not hide it');
  mkdirSync(path.join(d, '02-01-SUMMARY.md'));
  assert.equal(planOpen(d, '02').length, 2, 'a folder is no summary');
  rmSync(path.join(d, '02-01-SUMMARY.md'), { recursive: true });
  write(path.join(d, '02-01-summary.md'), 'x');
  assert.deepEqual(planOpen(d, '02'), []);
  assert.deepEqual(planOpen(path.join(d, 'none'), '02'), []);
});

test('gsdt-plan --replan: what the foreman settled by itself is never written as the owner\'s word', () => {
  const w = reviewed();
  const a1 = { finding: 'F1', real: true, how: 'EX-2 tests zero', task: '1.1' }, no = (finding: string): object => ({ finding, real: false, how: 'left out, as decided', task: '' });
  const args = ['2', '--replan', '--foreman', 'F1: mend it: add the test', '--foreman-later', 'F2: nobody asked for a currency', '--foreman-wrong', 'F3: the name is right'];
  // the planner folds the one put to the end in: it goes back
  const r = w.run(args, [{ out: good({ answers: [a1, { finding: 'F2', real: true, how: 'added', task: '1.1' }, no('F3')] }) }, { out: good({ answers: [a1, no('F2'), no('F3')] }) }, noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /The foreman, a program, settled these[^\n]*\nF1: mend it: add the test\nF2: leave it out of this plan[^\n]*nobody asked for a currency[^\n]*\nF3: [^\n]*the name is right/);
  assert.doesNotMatch(r.calls[0].stdin, /The owner decided/);
  assert.doesNotMatch(r.calls[1].stdin, /owner declined/);
  const answers = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8'), ledger = readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8');
  assert.match(answers, /^- plan F1: fixed — task 01\.1: EX-2 tests zero \(foreman, brave: mended without asking\)$/m);
  assert.match(answers, /^- plan F3: wrong — foreman, brave: the name is right$/m);
  assert.doesNotMatch(answers, /plan F2|owner:/i);
  assert.match(ledger, /F2: [^\n]*Foreman, brave: nobody asked for a currency/);
  assert.doesNotMatch(ledger, /Owner:/);
});

// ── a phase planned in groups (src/plan-groups.ts) ──────────────────────────

const grp = (nr: number, ids: string[], o: Any = {}): Any => ({ nr, title: `Part ${nr}`, delivers: `A clerk can do part ${nr}.`, uses: nr > 1 ? [nr - 1] : [], creates: [`g${nr}(cents) in app/g${nr}.py`], pages: [], ids, plans: [], ...o });

test('GROUPS.md: written and read back the same; a line broken by hand and a section of a person stay', () => {
  const gs = [grp(1, ['DISC-01', 'AC#1'], { plans: ['02-01-PLAN.md'] }), grp(2, ['EX-1'], { creates: [], pages: ['/prices', '/a'] })];
  const text = renderGroups('02', 'Discounts', gs, '## Notes\n\nmine');
  assert.deepEqual(readGroups(text), { groups: gs, problems: [], tail: '## Notes\n\nmine' });
  assert.deepEqual(readGroups(text.replace('ids: DISC-01, ', 'ids: DISC-01,\n  ').replace(/\n/g, '\r\n')).groups, gs);
  assert.deepEqual(plannedGroups(text).map((g) => g.nr), [1]);
  assert.match(readGroups('# x\n').problems.join(), /Group 1/);
  assert.match(readGroups(text.replace('ids: EX-1', 'id: EX-1')).problems.join(), /group 2.*"ids:"/);
  assert.match(readGroups(text.replace('ids: EX-1', 'ids: EX-1\nids: EX-2')).problems.join(), /group 2.*twice/);
});

test('checkGroups: each id in exactly one group, only earlier ones used, every page somewhere, 2 to 8 groups', () => {
  const ids = ['A', 'B', 'C'].map((id) => ({ id })), is = (gs: Any[], pages: string[] = []): string => checkGroups(gs, ids, pages).join('\n');
  const ok = [grp(1, ['A']), grp(2, ['B', 'C'])];
  assert.equal(is(ok), '');
  assert.match(is([grp(1, ['A', 'B']), grp(2, ['B', 'C'])]), /^B is in 2 places \(group 1, 2\)/m);
  assert.match(is([grp(1, ['A']), grp(2, ['B'])]), /^C is in no group/m);
  assert.match(is([grp(1, ['A']), grp(2, ['B', 'C', 'D'])]), /^D \(group 2\) is not one of the ids/m);
  assert.match(is([grp(1, ['A'], { uses: [2] }), grp(2, ['B', 'C'])]), /group 1 uses group 2: only an earlier/);
  assert.match(is([grp(1, ['A'], { creates: [] }), grp(2, ['B', 'C'])]), /group 1 creates nothing/);
  assert.match(is([grp(1, ['A', 'B', 'C'])]), /1 groups: there must be 2 to 8/);
  assert.match(is([grp(2, ['A']), grp(1, ['B', 'C'], { uses: [] })]), /group 2 stands at place 1/);
  assert.match(is(ok, ['/prices']), /page \/prices of the layout is in no group/);
  assert.match(is([grp(1, ['A'], { pages: ['/x'] }), grp(2, ['B', 'C'])]), /\/x is no page of the layout/);
});

test('groupsFrom: when a phase needs groups, from the saved plans', () => {
  assert.deepEqual(groupLimits(8000, MAX.plans, MAX.tasks), { words: 427, time: 150, tasks: 540 });
  assert.equal(groupsFrom(8000, MAX.plans, MAX.tasks), 150, 'the lowest one decides: time');
  assert.equal(groupsFrom(0, MAX.plans, MAX.tasks), 150, 'no limit of words known');
  assert.equal(groupsFrom(2000, MAX.plans, MAX.tasks), 107, 'plans that must be small: words');
  assert.equal(idsIn(20), 180);
});

test('planProblems: in groups each problem has its group as data; the words can mislead', () => {
  const groups = [1, 2, 3].map((k) => grp(k, cut(k), { pages: k === 3 ? ['/c'] : [] })), its = (k: number, o: Any = {}, t: Any = {}): PlanData => arrange(partOf(k, o, t).out).data;
  const all = [...cut(1), ...cut(2), ...cut(3)].map((id) => ({ ...items().find((i) => i.id === 'EX-1')!, id }));
  const said = (parts: (PlanData | null)[], nr = 1, o: Any = {}): string[] => planProblems(arrange(joinParts(parts, nr - 1)).data, ctx({ items: all, exists: (f: string) => /^app\/(report|prices)\.py$/.test(f), group: { nr, groups, parts }, ...o })).map((x) => `${x.group} ${x.text.slice(0, 60)}`);
  assert.deepEqual(said([its(1), its(2), its(3)]), []);
  const risk = { id: 'R101', kind: 'caller', finding: 'part 3 is called', where: 'app/none.py', task: '3.1', dismissed: '' };
  const got = said([its(1), its(2), its(3, { risks: [risk], threats: [{ ...(good().threats as Any)[0], task: '9.1' }], new_packages: [{ name: 'left-pad', manager: 'pip', why: 'x', task: '9.1' }] }, { proves: [{ ids: cut(3).slice(1), by: 'test_g3', start: 'a price of 5000 cents', expect: 'g3() returns 4500' }], done: [] })], 1, { pages: ['/c'] });
  assert.deepEqual(got, ['3 task 03.1: done is empty', '3 page /c of the layout is in no screen entry of hard: add it ', `3 ${cut(3)[0]} (Ada gives 10% off 50.00 and sees 45.00 — not: 40.00):`, '3 risk R101: every risk needs its own id',
    '3 risk R101: where names app/none.py: there is no file app/non', '3 threat 3 (discount()): task 09.1 does not exist', '3 new package left-pad: name the task that installs it'], 'nothing of it is for group 1, though that one has a risk R101 too');
  // two make one file: the later one mends it, in whatever order the words name them
  const twice = { files: [{ path: 'app/same.py', change: 'create', what: 'x' }] }, alone = its(3, {}, twice);
  alone.plans[0]!.depends_on = [];
  assert.deepEqual(said([its(1), its(2, {}, twice), alone]).filter((x) => /same/.test(x)), ['3 app/same.py is created by task 02.1 and by task 03.1: only the '.slice(0, 62)]);
  // what the group in hand answers and has too much of is its own; without groups there is none
  assert.deepEqual(said([its(1), its(2), its(3)], 2, { ask: ['F1'] }), ['2 finding F1 has no answer']);
  assert.deepEqual([...new Set(planProblems(arrange({} as Any).data, ctx()).map((x) => x.group))], [0]);
});

test('oneAnswer: one line for a finding that two groups answered; one that says real makes it real', () => {
  const parts = [partOf(1), partOf(2)].map((p) => arrange(p.out).data);
  const a = (finding: string, real: boolean, how: string, task: string): Any => ({ finding, real, how, task });
  assert.deepEqual(oneAnswer([{ ...parts[0]!, answers: [a('F1', false, 'not mine', ''), a('F2', true, 'x', '1.1')] }, { ...parts[1]!, answers: [a('F1', true, 'takes cents', '2.1')] }]), [a('F1', true, 'group 1: not mine; group 2: takes cents', '2.1'), a('F2', true, 'x', '1.1')]);
});

/** 100 promises: the 9 of the small project, and 91 examples more */
const EXAMPLES = Array.from({ length: 91 }, (_x, i) => `EX-${i + 3}`);
function wide(more: string[] = EXAMPLES, w = world()): World {
  write(path.join(w.pd, '02-SPEC.md'), `${SPEC}${more.map((id, i) => `- ${id}: Ada takes ${i + 1} off 200.00 and sees ${199 - i}.00 — not: 200.00`).join('\n')}\n`);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'the whole spec']);
  return w;
}
const FIRST = ['DISC-01', 'DISC-02', 'EX-1', 'EX-2', 'D-01', 'AC#1', 'EDGE#1', 'EDGE#2', 'NOT#1'];
const cut = (k: number): string[] => [...(k === 1 ? FIRST : []), ...EXAMPLES.slice(k === 1 ? 0 : 16 + 25 * (k - 2), 16 + 25 * (k - 1))];
const FOUR = [1, 2, 3, 4].map((k) => grp(k, cut(k)));
const split4 = (gs: Any[] = FOUR): Any => ({ session: 'groups-1', cost: 0.2, out: { groups: gs.map(({ nr: _n, plans: _p, ...g }) => g) } });
/** the plan of group k: one plan, that uses what the group before makes */
const partOf = (k: number, o: Any = {}, t: Any = {}): Any => ({
  session: `part-${k}`, cost: 0.5,
  out: good({
    plans: [plan({
      id: String(k), title: `Part ${k}`, depends_on: k > 1 ? [String(k - 1)] : [], links: [{ from: `app/g${k}.py`, to: k > 1 ? `app/g${k - 1}.py` : 'app/prices.py', via: 'cents' }],
      tasks: [task({
        id: `${k}.1`, name: `Make part ${k}`, files: [{ path: `app/g${k}.py`, change: 'create', what: `g${k}()` }, { path: `tests/test_g${k}.py`, change: 'create', what: 'the examples' }], read_first: k > 1 ? [`app/g${k - 1}.py`] : ['app/report.py'],
        test_first: `test_g${k} fails: g${k}() does not exist yet`, action: `Add g${k}(cents) to app/g${k}.py. ${k > 1 ? `It calls g${k - 1}(cents) first. ` : ''}It takes whole cents, rounds half up and never returns less than 0.`, creates: [`g${k}(cents)`],
        proves: [{ ids: cut(k), by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }], checks: [{ command: `python -m pytest tests/test_g${k}.py`, fails_when: 'non-zero exit' }], done: [`g${k}(5000) is 4500`], ...t,
      })],
    })],
    risks: [{ id: `R${k}01`, kind: 'caller', finding: `part ${k} is called`, where: k > 1 ? `app/g${k - 1}.py` : 'app/report.py:1', task: `${k}.1`, dismissed: '' }],
    threats: [{ ...(good().threats as Any)[0], task: `${k}.1` }], ...o,
  }),
});
const plansOf = (w: World): string[] => readdirSync(w.pd).filter((f) => f.endsWith('-PLAN.md')).sort();
const groupsText = (w: World): string => readFileSync(path.join(w.pd, '02-GROUPS.md'), 'utf8');
const gitDir = (w: World, f: string): string => path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan', f);

test('gsdt-plan --groups: 100 promises in four groups, planned to the end; only then they are plans', () => {
  const w = wide(), h = head(w);
  const r = w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(clean(w), '');
  assert.deepEqual(plansOf(w), [1, 2, 3, 4].map((k) => `02-0${k}-PLAN.md`));
  assert.match(w.flow(), /^step=review$/m);
  // the split is saved by itself, the plans of all groups in one commit
  assert.deepEqual(sh(w.wt, 'git', ['log', '--format=%s', `${h.trim()}..HEAD`]).trim().split('\n'), ['docs(02): create phase plan', 'docs(02): split the phase into groups']);
  assert.deepEqual(readGroups(groupsText(w)).groups, FOUR.map((g, i) => ({ ...g, plans: [`02-0${i + 1}-PLAN.md`] })));
  // the split sees all ids and no plan is asked for; each group sees its own ids and what stands before it
  const [first, ...each] = r.calls.map((c) => c.stdin as string);
  assert.ok(first!.includes('EX-93') && first!.includes('NOT#1'));
  assert.equal(each.length, 4);
  each.forEach((p, i) => {
    const asked = new Set([...p.matchAll(/^([A-Z][A-Z0-9#-]*\d)(?::| \(|$)/gm)].map((m) => m[1]!));
    assert.deepEqual([...asked].sort(), cut(i + 1).sort(), `group ${i + 1} is asked for its own ids and no other`);
    assert.match(p, new RegExp(`from ${i + 1} on`));
    if (i > 0) assert.match(p, new RegExp(`NOT in the code yet[\\s\\S]*create app/g${i}\\.py[\\s\\S]*makes: g${i}\\(cents\\)`));
    assert.equal(r.calls[i + 1].argv.includes('--resume'), false, 'a session of its own');
  });
  for (const k of KINDS) assert.equal(r.readers[k].length, 4);
  assert.match(r.readers.promises[2].stdin, /group 3 only/);
  // the files: waves run on, threats have numbers of their own, only the first task of the phase is the thin slice
  const files = plansOf(w).map((f) => readFileSync(path.join(w.pd, f), 'utf8'));
  assert.deepEqual(files.map((t) => /^wave: (\d+)$/m.exec(t)?.[1]), ['1', '2', '3', '4']);
  assert.deepEqual(files.map((t) => /T-02-\d+/.exec(t)?.[0]), ['T-02-01', 'T-02-201', 'T-02-301', 'T-02-401']);
  const ex = exampleCoverage(w.wt, w.pd, '02');
  assert.deepEqual([ex.examples.length, ex.noPlan, ex.planMismatches], [93, [], []]);
  assert.deepEqual(r.record.groups.map((g: Any) => g.plans), plansOf(w).map((f) => [f]));
  assert.deepEqual(r.record.runs.map((x: Any) => x.group ?? 0), [0, ...[1, 2, 3, 4].flatMap((k) => [k, k, k, k])]);
  assert.equal(existsSync(gitDir(w, '02-groups.json')), false, 'nothing half done is left');
});

test('gsdt-plan --groups: the check of all groups together sees the files as they are then: the split this run saved, and one that went away', () => {
  const risk = (k: number, where: string): Any => partOf(k, { risks: [{ ...partOf(k).out.risks[0], where }] });
  const w = wide(), r = w.run(['2', '--groups'], [split4(), risk(1, '.planning/phases/02-discounts/02-GROUPS.md:3'), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 5, 'nothing went back');
  // a file that is not there is still a fault: here it goes away after the last group was checked
  const x = wide(), nothing = { session: 'rules-1', cost: 0.1, out: { findings: [] } };
  write(path.join(x.wt, 'notes.txt'), 'one\n');
  const q = x.run(['2', '--groups'], [split4(), risk(1, 'notes.txt:1'), { readers: { rules: [nothing, nothing, nothing, { ...nothing, remove: 'notes.txt' }] } }, partOf(2), partOf(3), partOf(4)]);
  assert.equal(q.rc, 1, q.err + q.out);
  assert.match(q.err, /the groups do not fit together:\n  - risk R101: where names notes\.txt:1: there is no file notes\.txt/);
  assert.deepEqual(plansOf(x), []);
});

test('gsdt-plan --groups: an id in two groups or in none goes back; still wrong: nothing is changed', () => {
  const two = [grp(1, cut(1)), grp(2, [...cut(2), 'EX-3']), FOUR[2], FOUR[3]], none = [FOUR[0], FOUR[1], FOUR[2], grp(4, cut(4).slice(1))];
  const w = wide(), h = head(w);
  const r = w.run(['2', '--groups'], [split4(two), split4(none), split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /EX-3 is in 2 places \(group 1, 2\)/);
  assert.match(r.calls[2].stdin, new RegExp(`${cut(4)[0]} is in no group`));
  assert.equal(r.calls[1].argv[r.calls[1].argv.indexOf('--resume') + 1], 'groups-1');
  const x = wide(), q = x.run(['2', '--groups'], [split4(two), split4(two), split4(two)]);
  assert.equal(q.rc, 1);
  assert.match(q.err, /no plan for phase 2: the groups still fail the checks/);
  assert.equal(clean(x), '');
  assert.equal(existsSync(path.join(x.pd, '02-GROUPS.md')), false);
  assert.notEqual(h, '');
});

test('gsdt-plan in groups: killed after group 2: the finished ones stay, nothing looks planned, and it goes on with group 3', { skip: process.platform === 'win32' }, async () => {
  const w = wide();
  const { child, code } = w.start(['2', '--groups'], [split4(), partOf(1), partOf(2), { sleep: 60_000 }]);
  for (let i = 0; i < 600 && !existsSync(path.join(w.stub, 'call-planner-4.json')); i++) await new Promise((ok) => setTimeout(ok, 50));
  child.kill('SIGTERM');
  assert.equal(await code, 130);
  assert.match(JSON.parse(readFileSync(w.rec, 'utf8')).reason, /02-GROUPS\.md stays; kept: group 1, 2 of 4/);
  assert.deepEqual(plansOf(w), []);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=plan$/m, 'the flow does not take it as planned');
  const r = w.run(['2'], [partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2, 'the file means groups, and no group is paid twice');
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.equal(plansOf(w).length, 4);
  assert.match(w.flow(), /^step=review$/m);
});

test('gsdt-plan in groups: one group fails: said in words that do not send the phase to gsd-core; a changed group is planned again', () => {
  const w = wide(), bad = partOf(2, {}, { done: [] });
  const r = w.run(['2', '--groups'], [split4(), partOf(1), bad, bad, bad]);
  assert.equal(r.rc, 1);
  assert.doesNotMatch(r.err, /no plan for phase/);
  assert.match(r.err, /phase 2 is not planned to the end \(02-GROUPS\.md stays; kept: group 1 of 4\)[\s\S]*gsdt-plan 2 goes on from there/);
  assert.deepEqual(plansOf(w), []);
  // a person changes group 1: what was planned for it no longer counts
  write(path.join(w.pd, '02-GROUPS.md'), groupsText(w).replace('A clerk can do part 1.', 'A clerk can do more in part 1.'));
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'groups']);
  const again = w.run(['2'], [partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(again.rc, 0, again.err + again.out);
  assert.equal(again.calls.length, 4);
});

test('gsdt-plan in groups: a hand-changed GROUPS.md is checked before any Claude; the flags', () => {
  const w = wide(), file = path.join(w.pd, '02-GROUPS.md');
  const save = (t: string): void => { write(file, t); sh(w.wt, 'git', ['add', '-A']); sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'groups']); };
  save(renderGroups('02', 'Discounts', FOUR).replace('EX-20, ', ''));
  const r = w.run(['2'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /02-GROUPS\.md does not fit the phase[\s\S]*EX-20 is in no group/);
  assert.equal(r.calls.length, 0);
  assert.match(w.run(['2', '--no-groups'], []).err, /02-GROUPS\.md is there[\s\S]*delete it/);
  assert.equal(w.run(['2', '--groups', '--replan'], []).rc, 64);
  write(file, renderGroups('02', 'Discounts', FOUR));
  assert.match(w.run(['2'], []).err, /02-GROUPS\.md/, 'not committed');
});

test('gsdt-plan in groups: a later group cannot take an id, a file or a number of an earlier one', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(), partOf(1),
    partOf(2, {}, { files: [{ path: 'app/g1.py', change: 'create', what: 'again' }, { path: 'tests/test_g2.py', change: 'create', what: 'x' }], proves: [{ ids: [...cut(2), 'EX-3', 'EX-93'], by: 'test_g2', start: 'a price of 5000 cents', expect: '4500' }] }),
    { out: { ...good({ plans: [{ ...partOf(2).out.plans[0], id: '1' }], risks: [], threats: [] }), tasks: [], drop_plans: ['2'], drop_tasks: [] } },
    { out: { ...partOf(2).out, tasks: [], drop_plans: ['1'], drop_tasks: [] } }, partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  const p = r.calls[2 + 1].stdin as string;
  assert.match(p, /EX-3, which belongs to group 1/);
  assert.match(p, /EX-93, which belongs to group 4/);
  assert.match(p, /app\/g1\.py is created (twice|by task)|app\/g1\.py.*already/);
  assert.match(r.calls[4].stdin, /plan 01: another group has this number/);
});

test('checkPlan: two groups that create one new file without knowing of each other', () => {
  // in one wave the order is set by code and the later one is told to modify; here nothing orders them
  const p2 = plan({ id: '2', tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] });
  one(good({ plans: [plan(), p2, plan({ id: '3', depends_on: ['2'], tasks: [task({ id: '3.1', files: [{ path: 'tests/test_discount.py', change: 'create', what: 'x' }] })] })] }), /tests\/test_discount\.py is created by task 01\.1 and by task 03\.1/, { group: { nr: 0, groups: [], parts: [] } });
});

test('checkPlan: a group answers the hard cases of its own pages itself, also when another group has the page too', () => {
  const two = uiGood({ plans: [plan({ tasks: [uiTask()] }), plan({ id: '2', depends_on: ['1'], tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] })] });
  const [p1, p2] = arrange(two).data.plans, part = (p: Any): Any => ({ ...arrange(two).data, plans: [p], risks: [], threats: [] });
  const group = (pages: string[]): Any => ({ group: { nr: 2, groups: [grp(1, [], { pages: ['/prices'] }), grp(2, [], { pages })], parts: [part(p1), part(p2)] } });
  assert.doesNotMatch(uiProblems(two, group([])), /page \/prices/);
  assert.match(uiProblems(two, group(['/prices'])), /page \/prices of the layout is in no screen entry of hard in this group/);
});

const many = (n: number): string[] => Array.from({ length: n - 9 }, (_x, i) => `EX-${i + 3}`);
test('gsdt-plan: 149 ids are one run with the same ask as ever, 150 are groups; a flag goes the other way', () => {
  const one = wide(many(149)), a = one.run(['2'], [{ out: good() }], AT());
  assert.match(a.out, /149 ids to prove/);
  assert.doesNotMatch(a.out, /groups/, 'nothing new is said');
  assert.match(a.calls[0].stdin, /^Plan phase 2/m);
  assert.equal(one.run(['2', '--no-groups'], [{ out: good() }], AT()).calls[0].stdin, a.calls[0].stdin, 'byte for byte');
  assert.doesNotMatch(a.calls[0].stdin, /in groups|other groups/);
  assert.match(one.run(['2', '--groups'], [{ out: { groups: [] } }], AT()).calls[0].stdin, /too big to be planned in one go/);
  const two = wide(many(150)), b = two.run(['2'], [{ out: { groups: [] } }], AT());
  assert.match(b.out, /splits the phase into groups/);
  assert.match(b.calls[0].stdin, /too big to be planned in one go/);
  // more time for one run does not move the start: who asks beforehand (the foreman) knows no --timeout
  assert.match(two.run(['2', '--timeout', '60'], [{ out: { groups: [] } }], AT()).out, /splits the phase into groups/);
  assert.doesNotMatch(two.run(['2', '--no-groups', '--timeout', '60'], [{ out: good() }], AT()).out, /splits the phase/);
});

test('gsdt-plan: a first plan that runs out of time names --groups; a group that does names its own way on', () => {
  const w = world(), r = w.run(['2', '--timeout', '0.05'], [{ sleep: 60_000 }]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /no plan for phase 2[^\n]*gsdt-plan 2 --groups plans it in parts, or --timeout <min>/);
  const x = wide(), q = x.run(['2', '--groups', '--timeout', '0.1'], [split4(), { sleep: 60_000 }]);
  assert.equal(q.rc, 1);
  assert.doesNotMatch(q.err, /--groups/);
  assert.match(q.err, /split group 1 in 02-GROUPS\.md, or --timeout <min>/);
});

test('groupsAhead: from what is on disk, will gsdt-plan plan this phase in groups? The same answer as gsdt-plan gives', () => {
  const ask = (w: World): Any => groupsAhead(w.wt, w.pd, '02', '2');
  const small = wide(many(149)), big = wide(many(150));
  assert.deepEqual(ask(small), { groups: false, ids: 149, from: 150 });
  assert.deepEqual(ask(big), { groups: true, ids: 150, from: 150 });
  // files as Windows saves them give the same ids
  const spec = path.join(big.pd, '02-SPEC.md'), was = readFileSync(spec, 'utf8'), ids = (): string[] => phaseItemsOn(big.wt, big.pd, '02', '2').map((i) => `${i.id} ${i.text}`), lines = ids();
  writeFileSync(spec, was.replace(/\n/g, '\r\n'));
  assert.deepEqual(ids(), lines);
  writeFileSync(spec, was);
  // a phase that has its plans is what they are
  const made = (w: World, f: string, t: string): World => (write(path.join(w.pd, f), t), w);
  assert.equal(ask(made(big, '02-01-PLAN.md', '# a plan of gsd-core\n')).groups, false, 'planned in one run');
  // a groups file means groups, whatever the number; one that names no plan beside plans is not what they came from
  const file = (plans: string[]): string => renderGroups('02', 'Discounts', [grp(1, ['DISC-01'], { plans }), grp(2, ['EX-1'])], '');
  assert.equal(ask(made(small, '02-GROUPS.md', file([]))).groups, true, 'split, not planned yet');
  assert.equal(ask(made(small, '02-01-PLAN.md', '# a plan\n')).groups, false);
  assert.equal(ask(made(small, '02-GROUPS.md', file(['02-01-PLAN.md']))).groups, true);
  // nothing to read: no guess, and no crash
  assert.deepEqual(groupsAhead(small.wt, path.join(small.pd, 'none'), '02', '2').groups, false);
});

/** four groups planned, and a review by group */
function reviewedGroups(by: Record<string, string>): World {
  const w = wide();
  const r = w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, by);
  return w;
}
const sections = (by: Record<string, string>): string => Object.entries(by).map(([k, v]) => `## Codex Review (${k})\n\n${v}\n`).join('\n');
function reviewIt(w: World, by: Record<string, string>): void {
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n${sections(by)}`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
}
const none = 'No findings.';

test('a review of a phase in groups counts only when every group and the seams are in it', () => {
  const w = reviewedGroups({ 'group 1': '- **HIGH**: zero is not tested', 'group 2': none, 'group 4': none });
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 3.*seams|seams.*group 3/);
  reviewIt(w, { 'group 1': '- **HIGH**: zero is not tested', 'group 2': none, 'group 3': none, 'group 4': none, seams: none });
  assert.match(w.flow(), /^step=replan$/m);
});

const allGood = { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: none };
const states = (w: World): string => groupReview(w.pd, '02')!.rounds.map((r) => `${r.part} ${r.state}`).join(', ');
const commit = (w: World, at: string, m = 'x'): void => { sh(w.wt, 'git', ['add', '-A']); const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', m], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: at } }); assert.equal(r.status, 0, r.stdout + r.stderr); };
const onlyPlan = (w: World, k: number): string => path.join(w.pd, `02-0${k}-PLAN.md`);

test('a review by group: a summary that belongs to no plan of the phase does not end it; one of a plan does', () => {
  const w = reviewedGroups({ 'group 1': none });
  write(path.join(w.pd, '02-99-SUMMARY.md'), '# old\n');
  write(path.join(w.pd, '01-01-SUMMARY.md'), '# of another phase\n');
  commit(w, '2030-01-01T00:00:01Z');
  assert.match(w.flow(), /^step=review$/m);
  assert.match(reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex') ?? '', /^group 2, group 3, group 4, seams: not reviewed yet$/);
  assert.equal(w.run(['2', '--replan'], []).rc, 1);
  write(path.join(w.pd, '02-01-summary.md'), '# built\n');
  assert.equal(reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex'), null, 'nobody is sent back once a plan ran');
  assert.equal(groupReview(w.pd, '02')?.begun, true);
  assert.match(states(w), /group 1 good, group 2 missing/);
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*group 2, group 3, group 4, seams: not reviewed yet$/m, 'the proof of the phase still says it, and names no step');
});

test('a review by group: a round with the words of a failure is none, however long it is; without groups the answer is as before', () => {
  const fail = `codex review failed or returned empty output. stderr:\n${Array.from({ length: 9 }, (_x, i) => `retry ${i + 1} after an error`).join('\n')}\nERROR: You've hit your usage limit.`;
  const w = reviewedGroups({ ...allGood, 'group 1': fail }), file = path.join(w.pd, '02-REVIEWS.md');
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (group 1) — usage limit hit');
  assert.match(w.flow(), /^step=review$/m);
  // behind a line and a heading of its own it is still the same round
  reviewIt(w, { ...allGood, seams: `${none}\n\n---\n\n## Overall Review\n\nreviewer returned empty content` });
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (seams) — reviewer failed');
  reviewIt(w, { ...allGood, 'group 2': '' });
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 2\)\n)[\s\S]*?(?=## Codex)/, '$1\n'));
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (group 2) is empty');
  // a failed copy beside a good one: not sure, so it does not count
  reviewIt(w, allGood);
  appendFileSync(file, `\n## Codex Review (group 3)\n\n${fail}\n`);
  assert.match(reviewsProblem(file, 'codex') ?? '', /group 3\) — usage limit hit/);
  const lone = path.join(tmp(), '02-REVIEWS.md');
  write(lone, `## Codex Review\n\n${fail}\n`);
  assert.equal(reviewsProblem(lone, 'codex'), null);
});

test('the flow of a phase in groups: the last look comes right before the build, once', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  assert.match(w.flow(), /^step=replan$/m, 'the review comes first');
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(w.flow(), /^step=last-look$/m);
  assert.match(w.flow(), /^run=gsdt-plan 2 --last-look$/m);
  assert.match(w.flow(), /minutes/, 'what it costs in time');
  const put = (left: Left[]): void => write(path.join(w.pd, '02-LAST-LOOK.md'), lastLookText('02', 'done', plansHash(w.pd, '02'), left));
  const hole = (id: string, owner = ''): Left => ({ id, plan: '2', task: '', what: `${id}: a failed save closes the form`, test: '', hand: '', screen: { lost: 'the text they wrote', change: 'the form stays open', owner } });
  put([hole('L1'), hole('L2'), hole('L3', 'as it is: "rare"')]);
  const asks = w.flow();
  assert.match(asks, /^step=last-look$/m);
  assert.doesNotMatch(asks, /^run=/m, 'nothing is looked at again');
  assert.match(asks, /L1[^\n]*the text they wrote[^\n]*the form stays open[^\n]*L2/, 'both in one question, with the loss and the smallest change');
  assert.doesNotMatch(asks, /L3/, 'that one is answered');
  assert.match(asks, /--add "L1: [^\n]*--as-is "L1: /);
  put([]);
  assert.match(w.flow(), /^step=execute$/m);
});

test('a review by group: a round is old when its plans were changed after it by hand; a replan that folds it in is no such change', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  // the normal way: the review, the replan, the build
  const test0 = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) };
  const r = w.run(['2', '--replan'], [test0], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(onlyPlan(w, 2), 'utf8'), /zero stays zero/);
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  assert.match(w.flow(), /^step=last-look$/m);
  // the same history with other commit names, as after a rebase
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'rebase', '-q', '--force-rebase', '--committer-date-is-author-date', '--root']);
  assert.match(states(w), /^(?!.*old)/);
  // somebody changes a plan: its round and the seams saw another one, also before it is committed
  const file = onlyPlan(w, 3), was = readFileSync(file, 'utf8');
  write(file, was.replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  commit(w, '2030-01-03T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 3, seams: the plans changed after the review, and not by gsdt-plan --replan/);
  // reviewed again: these two take the place of the old ones
  const again = readFileSync(path.join(w.pd, '02-REVIEWS.md'), 'utf8').replace(/## Codex Review \(group 3\)[\s\S]*?(?=## Codex Review)/, '').replace(/## Codex Review \(seams\)[\s\S]*$/, '');
  write(path.join(w.pd, '02-REVIEWS.md'), `${again}\n## Codex Review (group 3)\n\nReviewed again.\n\n${none}\n\n## Codex Review (seams)\n\nReviewed again.\n\n${none}\n`);
  commit(w, '2030-01-04T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  // what a group is asked for changed in the groups file
  write(path.join(w.pd, '02-GROUPS.md'), groupsText(w).replace('A clerk can do part 4.', 'A clerk can do more in part 4.'));
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 old, seams old');
});

test('a review by group: a round that only quotes the words of a failure is a review; one that ends with them is none', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x'), state = (text: string): string => { write(path.join(pd, '02-REVIEWS.md'), `## Codex Review (group 1)\n\n${text}\n\n## Codex Review (group 2)\n\n${none}\n\n## Codex Review (seams)\n\n${none}\n`); return groupReview(pd, '02')!.rounds[0]!.state; };
  for (const k of [1, 2]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [grp(1, ['A'], { plans: ['02-01-PLAN.md'] }), grp(2, ['B'], { plans: ['02-02-PLAN.md'] })]));
  const more = '\n- **LOW**: the names are long', limit = "You've hit your usage limit. Upgrade to Pro or try again at 5pm.";
  for (const text of [
    `- **HIGH**: nobody says what a clerk sees after "usage limit reached"`, '- **HIGH**: `usage limit reached` is never tested', "- **HIGH**: the words 'usage limit reached' are never tested",
    'The plan shows the words “usage limit reached” to the clerk.\n\nNo findings.', `### HIGH: the words\n\nThe page never says \`usage limit reached\`.\n\n### LOW: the names are long\n\nMake them short.`, `| Finding | Severity |\n|---|---|\n| the text "failed or returned empty" is lost | HIGH |`,
  ]) assert.equal(state(text), 'good', text);
  for (const text of [
    // the failure of finding 2 of the review of this code, and shorter ones
    `codex review failed or returned empty output. stderr:\nretry 1\nretry 2\nretry 3\nretry 4\nretry 5\nERROR: ${limit}`, limit, `ERROR: ${limit}\nexit code 1`,
    // cut off half way
    `- **HIGH**: zero is not tested\n\n${limit}`, `- **HIGH**: zero is not tested\n  ${limit}`, `- **HIGH**: the plan does not ${limit}`, `### Concerns\n\n- **HIGH**: zero is not tested\n\nstream error: usage limit reached\nexit status 1`,
    `- **HIGH**: nobody says "usage limit reached"\n\n${limit}`,
    `- **HIGH**: the plan does not ${limit}\n\n### Diagnosis\n\ncodex ran at effort=high`,
    // nobody can tell: it costs one more round
    `- **HIGH**: usage limit reached is never tested${more}`, 'The plan shows the words usage limit reached to the clerk.\n\nNo findings.', `- **MEDIUM**: the job says it failed or returned empty, both at once${more}`,
    '- **HIGH**: nobody handles usage limit reached', `${limit}\n\n- **HIGH**: zero is not tested`, `2026-12-27 ERROR request failed: usage limit reached\n\n### Concerns\n\nNone.`,
  ]) assert.equal(state(text), 'failed', text);
});

test('a review by group: the line that says which plans it read counts, also when the new words are the old ones', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-REVIEWS.md');
  const mark = (part: string): string => new RegExp(`Review \\(${part}\\)", first line "(Plans read: [0-9a-f]{12})"`).exec(w.flow())?.[1] ?? '';
  const put = (part: string, line: string): void => { const t = readFileSync(file, 'utf8'), h = `## Codex Review (${part})\n\n`; assert.ok(t.includes(h)); write(file, t.replace(new RegExp(`(## Codex Review \\(${part}\\)\\n\\n)(Plans read:[^\\n]*\\n\\n)?`), `$1${line}\n\n`)); };
  const plan3 = onlyPlan(w, 3), was = readFileSync(plan3, 'utf8');
  write(plan3, was.replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  commit(w, '2030-01-02T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  // reviewed again, and it says the same: only the line is another one
  const old3 = mark('group 3'), old0 = mark('seams');
  assert.notEqual(old3, '');
  assert.notEqual(old3, old0);
  put('group 3', old3);
  put('seams', old0);
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  commit(w, '2030-01-03T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  assert.equal(readRounds(readFileSync(file, 'utf8')).flatMap((r) => [...r.findings, ...r.dark]).length, 0, 'the line is no word of the reviewer');
  // the plans change once more, by hand: the line names the ones before, committed or not
  write(plan3, was.replace('g3(5000) is 4500', 'g3(5000) is 4300'));
  assert.match(states(w), /group 3 old.*seams old/);
  commit(w, '2030-01-04T00:00:00Z');
  assert.match(states(w), /group 3 old.*seams old/);
  // a wrong line, and one that is no such line, change nothing: git tells, and the words are the old ones
  for (const line of ['Plans read: 0123456789ab', 'Plans read: all of them', `Plans read: ${mark('group 4').slice(12)}`]) { put('group 3', line); assert.match(states(w), /group 3 old/, line); }
  commit(w, '2030-01-05T00:00:00Z');
  assert.match(states(w), /group 3 old/, 'nor when it is committed');
  // a new round that nobody committed, about plans that are nowhere: not sure
  write(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 3\)\n\n)[^\n]*\n\n[^\n]*/, '$1Plans read: 0123456789ab\n\nSound. No findings.\n\nNo findings.'));
  assert.match(states(w), /group 3 old/);
  // only the line, and nothing under it
  write(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 4\)\n)[\s\S]*?(?=## Codex)/, `$1\n${mark('group 4')}\n\n`));
  assert.match(reviewsProblem(file, 'codex') ?? '', /group 4\) is empty/);
});

test('a review by group: with its line a round stays good through the replan that folds it in, also one that adds a plan', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  const flow = w.flow(), by = Object.fromEntries(Object.keys(allGood).map((k) => [k, `${new RegExp(`\\(${k}\\)", first line "([^"]+)"`).exec(flow)![1]}\n\n${k === 'group 4' ? '- **HIGH**: zero is not tested' : none}`]));
  reviewIt(w, by);
  assert.match(w.flow(), /^step=replan$/m);
  const five = { ...partOf(4).out.plans[0], id: '5', title: 'Zero', depends_on: ['4'], links: [], tasks: [{ ...partOf(4).out.plans[0].tasks[0], id: '5.1', name: 'Zero', files: [{ path: 'tests/test_zero.py', change: 'create', what: 'zero' }], read_first: ['app/g4.py'], proves: [{ ids: cut(4).slice(0, 1), by: 'test_zero', start: 'a price of 0 cents', expect: 'g4() returns 0' }], checks: [{ command: 'python -m pytest tests/test_zero.py', fails_when: 'non-zero exit' }] }] };
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'a plan of its own', task: '5.1' }], plans: [five] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(plansOf(w).length, 5);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('a review by group: a group whose plans nobody knows any more is not reviewed', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-GROUPS.md'), was = groupsText(w), why = (): string => reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex') ?? '';
  write(file, was.replace('plans: 02-03-PLAN.md', 'plans: none yet'));
  assert.match(why(), /group 3 names no plans; 02-GROUPS\.md: 02-03-PLAN\.md is not in the plans: line of exactly one group/);
  write(file, was);
  write(path.join(w.pd, '02-05-PLAN.md'), readFileSync(onlyPlan(w, 4), 'utf8'));
  assert.match(why(), /02-05-PLAN\.md is not in the plans: line/);
  // a plan that closes a gap is made after the build began: no group has it, and the proof does not hold it against the review
  const gap = path.join(w.pd, '02-06-PLAN.md'), odd = (): string => groupReview(w.pd, '02')!.odd.join();
  write(gap, '---\nphase: 02\ngap_closure: true # Flag for tracking\n---\n');
  assert.match(odd(), /02-05[\s\S]*02-06/, 'before the build it is one plan too many');
  write(path.join(w.pd, '02-01-SUMMARY.md'), '# done\n');
  assert.match(odd(), /02-05/);
  assert.doesNotMatch(odd(), /02-06/);
});

test('a phase in groups goes back to gsdt-plan for its replan, also where the project plans with gsd-core', () => {
  const w = reviewedGroups({ ...allGood, 'group 1': '- **HIGH**: zero is not tested' }), flow = w.flow();
  assert.match(flow, /^step=replan$/m);
  assert.match(flow, /^run=gsdt-plan 2 --replan/m);
  assert.doesNotMatch(flow, /^run=\/gsd-plan-phase/m);
});

/**
 * What one round of gsd-core's review leaves in its folder: from its real lane with a fake codex where gsd-core is here,
 * else the same two files as it wrote them on 2026-12-27. A failed one
 * says ok all the same, with stubbed; one that never started ('') says not ok, and is not stubbed.
 */
function lane(w: World, dir: string, said: string | null): void {
  if (said === '') return write(path.join(dir, 'gsd-review-lane-result-codex.json'), JSON.stringify({ slug: 'codex', stubbed: false, ok: false, reason: 'cli_missing', detail: 'codex not found' }));
  const bin = path.join(path.dirname(w.wt), 'reviewer'), md = path.join(dir, 'gsd-review-codex.md');
  if (gsdCli() === null || process.platform === 'win32') {
    write(md, said ?? "codex review failed or returned empty output. stderr:\nERROR: You've hit your usage limit.\n\nDiagnosis: codex ran at effort=high and exited with status 1.\n");
    write(path.join(dir, 'gsd-review-lane-result-codex.json'), JSON.stringify({ slug: 'codex', ok: true, stubbed: said === null, reviewPath: md }));
    return;
  }
  write(path.join(bin, 'codex'), `#!/usr/bin/env node\nconst a = process.argv.slice(2), said = ${JSON.stringify(said)};\nif (a.includes('--version')) console.log('codex-cli 0.99.0');\nelse if (said === null) { process.stderr.write("ERROR: You've hit your usage limit."); process.exit(1); }\nelse require('fs').writeFileSync(a[a.indexOf('-o') + 1], said);\n`, 0o755);
  const home = path.dirname(w.wt);
  const r = spawnSync(gsdCli() as string, ['query', 'review-lane', 'invoke', '--slug', 'codex', '--run-dir', dir, '--repo-root', w.wt, '--explicit', '--json'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home, CODEX_HOME: path.join(home, '.codex') } });
  write(path.join(dir, 'gsd-review-lane-result-codex.json'), r.stdout);
}
/** a report as a reviewer writes it to gsd-core's prompt: a section for each plan, and headings of its own that end in "Review" */
const report = (plans: string[], what: string): string => `# Cross-AI Plan Review\n\n${plans.map((p) => `## ${p}\n\n### Summary\n\nThe plan is sound.\n\n### Concerns\n\n${what}\n`).join('\n')}\n---\n\n## Overall Review\n\n- **LOW**: the names are long\n\n### Risk Assessment\n\nLOW. The work is small.\n`;

const row1 = (...x: string[]): string => `| # | Finding | Severity | Verdict |\n|---|---|---|---|\n${x.map((t, i) => `| ${i + 1} | ${t} | HIGH | real |\n`).join('')}`;

/** what the planner of a group is asked, and the step after the replan */
const askedOf = (w: World): string[] => w.run(['2', '--findings'], []).out.trim().split('\n').filter((l) => /^F\d/.test(l));

/** every word of the reviewer that a planner of this group is asked about */
const toldTo = (w: World, k: number, calls: Any[]): string => calls.filter((c) => c.stdin.includes(`You plan group ${k} only`)).map((c) => c.stdin).join('\n');
/** an answer of a group that has nothing to mend */
const notMine = (...ids: string[]): Any => ({ out: rev({ answers: ids.map((finding) => ({ finding, real: false, how: 'the plans of this group cover it already', task: '' })) }) });

test('a review by group: each part is read by itself, by the reader of any review; all but a clear "nothing found" goes on word for word', () => {
  const lost = 'A refund\n   can be charged twice.', of = (text: string): string[] => readRounds(text).map((r) => `${r.part}: ${r.findings.map((f) => f.id).join()} | ${r.dark.map((f) => `${f.id}${f.text.includes(lost) ? ' refund' : ''}`).join()}`);
  // nothing found, in the shapes of ordinary reviewers
  for (const text of [none, '### Summary\n\nSound.\n\n### Strengths\n\n- Good names.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW. The work is small.', '## 02-01\n\n**Summary.** It covers all.\n\n### Concerns\n\nNo concerns found.\n\n**Risk:** LOW']) assert.deepEqual([of(`# Cross-AI Plan Review — Phase 2\n\n<!-- gsd:x:begin -->\n## Plan-Revision Conflicts\n\n<!-- gsd:x:end -->\n\n## Codex Review (group 1)\n\n${text}\n`), roundsRead(`## Codex Review (group 1)\n\n${text}\n`).state], [[':  | ', 'group 1:  | '], 'nothing'], text);
  // all else: the findings with a number, and the whole part when more stands there
  for (const [text, want] of [
    ['- **HIGH**: zero is lost', 'F1 | '], [`- **HIGH**: zero is lost\n\n${lost}`, 'F1 | F2 refund'], [lost, ' | F1 refund'], [`${none}\n\n## Overall Review\n\n${lost}`, ' | F1 refund'], [`${row1('zero is lost')}\n${lost}`, 'F1 | F2 refund'],
    [`- **HIGH**: zero is lost\n\n## Consensus Summary\n\n${lost}`, 'F1 | F2 refund'], [`### HIGH: ${'long '.repeat(700)}\n\n${lost}`, 'F1 | F2 refund'], [`${'The plan goes on. '.repeat(400)}${lost}`, ' | F1 refund'],
  ] as const) assert.deepEqual(of(`## Codex Review (group 1)\n\n${text}\n`), [`group 1: ${want}`], text);
  assert.deepEqual(of(`## Findings checked against the plans\n\n${row1('Plan 3 skips the refund check')}\n${sections({ 'group 1': none })}`), [': F1 | F2', 'group 1:  | '], 'a table before the first round');
  // one part says nothing about another one, and the numbers go on through the text
  assert.deepEqual(of(`${lost}\n\n${sections({ 'group 1': row1('zero is lost'), 'group 2': none, 'group 3': `- **HIGH**: ten is lost\n- **LOW**: one is lost`, seams: none })}\n## Checked findings\n\n${row1('Plan 1: zero is lost')}\n## Overall Review\n\n- **HIGH**: two is lost\n`), [':  | F5 refund', 'group 1: F1 | F6', 'group 2:  | ', 'group 3: F2,F3 | ', 'seams:  | ', ': F4 | F7']);
});

test('a review by group: a severity in a form that nobody knows is never "nothing found": the whole part reaches the planner', () => {
  const forms = ['- **Severity: HIGH** — the column is dropped before it is copied', '- **Severity:** high — the column is dropped before it is copied', '- **Concern — HIGH.** The column is dropped before it is copied', '- Severity: _Medium_, the column is dropped before it is copied', '- Two Blockers: the column is dropped before it is copied'];
  for (const f of forms) {
    const mixed = `## 02-01\n\nNo findings.\n\n## 02-02\n\n${f}`, parts = readRounds(`# Review\n\nNo findings.\n\n${f}\n\n${sections({ 'group 1': mixed, 'group 2': none, seams: mixed })}\n## Findings checked\n\nNo findings.\n\n${f}\n`);
    assert.deepEqual(parts.map((r) => `${r.part}: ${r.dark.map((d) => d.text.includes(f)).join()}`), [': true', 'group 1: true', 'group 2: ', 'seams: true', ': true'], f);
    assert.equal(roundsRead(sections({ 'group 1': mixed })).state, 'unread', f);
  }
  // a low risk, and the same words in a sentence, are none
  assert.equal(roundsRead(sections({ 'group 1': '### Strengths\n\n- A critical path has a high share of tests.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW.' })).state, 'nothing');
  const w = reviewedGroups({ ...allGood, 'group 2': `## 02-01\n\nNo findings.\n\n## 02-02\n\n${forms[0]}` });
  const r = w.run(['2', '--replan'], [notMine('F1')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['2']);
  assert.ok(toldTo(w, 2, r.calls).includes(forms[0]!));
  assert.ok(!existsSync(path.join(w.pd, '02-FINDINGS.md')), 'only a word of the owner gives a whole part its line');
});

test('a review by group: a failure after the table at the end is one of the last round', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x'), file = path.join(pd, '02-REVIEWS.md'), limit = "ERROR: You've hit your usage limit.\n";
  for (const k of [1, 2, 3, 4]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [1, 2, 3, 4].map((k) => grp(k, [], { plans: [`02-0${k}-PLAN.md`] }))));
  const table = `${sections(allGood)}\n## Checked findings\n\n${row1('plan 2 has no refund')}\n`;
  write(file, `${table}\n## Overall Review\n\n- **HIGH**: plan 1 takes expired cards\n`);
  assert.equal(reviewsProblem(file, 'codex'), null);
  for (const tail of [`\n## Overall Review\n\n- **HIGH**: plan 1 takes expired cards\n\n${limit}`, limit, `\n## Overall Review\n\n${limit}`]) { write(file, table + tail); assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (seams) — usage limit hit', tail); }
});

test('gsdt-plan --replan in groups: the seams go whole to every group; who has nothing to mend keeps its files, its round stays good, and the build comes next', () => {
  const seams = '- **HIGH**: plan 02-02 gives what plan 02-04 does not take\n\nThe name of the\n   last field differs too.', w = reviewedGroups({ ...allGood, seams });
  assert.match(w.flow(), /^step=replan$/m);
  assert.doesNotMatch(w.flow(), /--group/);
  const list = w.run(['2', '--findings'], []).out;
  assert.match(list, /^F1 \(HIGH\): plan 02-02 gives[^\n]*\nF2: [^\n]*seams[^\n]*\n+- \*\*HIGH\*\*: plan 02-02[\s\S]*The name of the\n {3}last field differs too\.$/m);
  assert.equal(w.run(['2', '--replan', '--group', 'F1=2'], []).rc, 64);
  const files = (): Record<string, string> => Object.fromEntries(plansOf(w).map((f) => [f, readFileSync(path.join(w.pd, f), 'utf8')])), before = files();
  const two = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives cents', task: '2.1' }, { finding: 'F2', real: true, how: 'one name now', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['whole cents come out'] }] }) };
  // group 3 leaves one out: it counts only when each group has answered it
  const r = w.run(['2', '--replan'], [notMine('F1', 'F2'), two, notMine('F1'), notMine('F1', 'F2'), notMine('F1', 'F2')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['1', '2', '3', 'fix', '4']);
  assert.match(r.calls[3].stdin, /finding F2 has no answer/);
  for (const k of [1, 2, 3, 4]) assert.ok(toldTo(w, k, r.calls).includes(seams), `group ${k} gets it word for word`);
  // the cheap form, over the plan that is kept: small changes, never the whole plan again
  for (const c of r.calls) assert.ok('changes' in JSON.parse(c.argv[c.argv.indexOf('--json-schema') + 1]).properties);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /The plan as it is now:\n\{"plans"/);
  const now = files();
  for (const k of [1, 3, 4]) assert.equal(now[`02-0${k}-PLAN.md`], before[`02-0${k}-PLAN.md`], `group ${k}, byte for byte`);
  assert.match(now['02-02-PLAN.md']!, /whole cents come out/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /plan F1: fixed — task 02\.1: group 1: the plans of this group cover it already; group 2: it gives cents; group 3: the plans of this group cover it already; group 4: /);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /## 02-04-PLAN\.md\n\n### Round 1 — [0-9a-f]{7,}\n[\s\S]*the plans of this group cover it already/);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: every group says "not mine", or the review found nothing: no plan changes, and it does not come back', () => {
  const w = reviewedGroups({ ...allGood, seams: '- **LOW**: the names are long' }), files = (): string[] => plansOf(w).map((f) => readFileSync(path.join(w.pd, f), 'utf8')), before = files();
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 4);
  assert.deepEqual(files(), before);
  assert.match(w.flow(), /^step=last-look$/m);
  // a new review asks for a new replan, also before it is committed; one with nothing in it costs no Claude
  write(path.join(w.pd, '02-REVIEWS.md'), `# Cross-AI Plan Review — Phase 2\n\n${sections(allGood)}`);
  assert.match(w.flow(), /^step=(replan|review)$/m);
  commit(w, '2031-01-01T00:00:00Z');
  assert.match(w.flow(), /^step=replan$/m);
  const q = w.run(['2', '--replan'], [], { GIT_COMMITTER_DATE: '2031-01-02T00:00:00Z' });
  assert.deepEqual([q.rc, q.calls.length], [0, 0], q.err + q.out);
  assert.deepEqual(files(), before);
  assert.match(w.flow(), /^step=last-look$/m);
  // and the one after it, with a finding for one group: the others are still as they were
  reviewIt(w, { ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2032-01-01T00:00:00Z' } });
  assert.equal(w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], { GIT_COMMITTER_DATE: '2032-01-02T00:00:00Z' }).rc, 0);
  assert.deepEqual(files().map((x, i) => x === before[i]), [true, false, true, true]);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: what stands outside the rounds goes to every group, and the owner\'s no holds for each', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-REVIEWS.md');
  appendFileSync(file, `\n## Checked findings\n\n${row1('Plan 1: Missing check for expired cards')}`);
  commit(w, '2030-01-01T00:00:01Z');
  const no = (f: string): Any => ({ finding: f, real: false, how: 'the owner says no', task: '' });
  const r = w.run(['2', '--replan', '--decline', 'F1: cards never expire here', '--decline', 'F2: no'], [1, 2, 3, 4].map(() => ({ out: rev({ answers: [no('F1'), no('F2')] }) })), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /Missing check for expired cards[\s\S]*F1: no, leave it out\. "cards never expire here"/);
  assert.match(readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8'), /plan F1: declined — owner: "cards never expire here"\n- plan F2: declined — owner: "no"/);
  assert.equal(unanswered(w.wt, w.pd, '02'), '', 'the line of a whole part answers something the review has');
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: what the foreman settled and the owner\'s general words go to every group that gets the finding', () => {
  const w = reviewedGroups({ ...allGood, seams: '- **HIGH**: the names differ' });
  const r = w.run(['2', '--replan', '--foreman-wrong', 'F1: one name is meant', '--said', 'keep it short'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /"keep it short"[\s\S]*The foreman, a program[\s\S]*F1: leave it out[^\n]*one name is meant/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /^- plan F1: wrong — foreman, brave: one name is meant$/m);
  assert.doesNotMatch(said, /owner:/i);
});

test('a review by group: a failure in a consensus or in the words of a finding is one; only words in quotes inside a sentence are none', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x');
  for (const k of [1, 2]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [grp(1, ['A'], { plans: ['02-01-PLAN.md'] }), grp(2, ['B'], { plans: ['02-02-PLAN.md'] })]));
  const state = (text: string): string => { write(path.join(pd, '02-REVIEWS.md'), `## Codex Review (group 1)\n\n${text}\n\n## Codex Review (group 2)\n\n${none}\n\n## Codex Review (seams)\n\n${none}\n`); return groupReview(pd, '02')!.rounds[0]!.state; };
  for (const text of [`${none}\n\n## Consensus\n\nERROR: You've hit your usage limit.`, `## 02-01\n\n- **HIGH**: codex review failed or returned empty output. stderr:\n\n## 02-02\n\n${none}`, '## Consensus\n\nSound.', `"You've hit your usage limit."`, `{"type": "error", "message": "usage limit reached"}`, `stream error: "usage limit reached" after 5 tries of codex`]) assert.equal(state(text), 'failed', text);
  assert.equal(state(`${none}\n\n## Consensus\n\nThe page says "usage limit reached" to the clerk.`), 'good');
});

test('a review by group: a line in the ledger is a replan only when it names the review and came in with the plans', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' }), ledger = path.join(w.pd, '02-PLAN-LEDGER.md'), sha = sh(w.wt, 'git', ['log', '-1', '--format=%h', '--', path.join(w.pd, '02-REVIEWS.md')]).trim();
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(states(w), /old/);
  const four = onlyPlan(w, 4), was = readFileSync(four, 'utf8'), book = readFileSync(ledger, 'utf8'), old = 'group 1 good, group 2 good, group 3 good, group 4 old, seams old';
  write(four, was.replace('g4(5000) is 4500', 'g4(5000) is 4400'));
  assert.notEqual(readFileSync(four, 'utf8'), was);
  for (const line of ['### Round 2 — 0123456', `### Round 2 — ${sha}`]) { write(ledger, `${book}\n${line}\n`); assert.equal(states(w), old, `${line}, not committed`); }
  // committed with the plans, but it names no review
  write(ledger, `${book}\n### Round 2 — 0123456\n`);
  commit(w, '2030-01-05T00:00:00Z');
  assert.equal(states(w), old);
  // the right line, a commit later
  write(ledger, `${book}\n### Round 2 — ${sha}\n`);
  commit(w, '2030-01-06T00:00:00Z');
  assert.equal(states(w), old);
});

test('gsdt-plan --replan in groups: a review that is not in git stops it before Claude is asked: nobody could tell later what was folded in', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' }), file = path.join(w.pd, '02-REVIEWS.md');
  appendFileSync(file, '\n');
  const r = w.run(['2', '--replan'], []);
  assert.deepEqual([r.rc, r.calls.length], [1, 0], r.err);
  assert.match(r.err, /02-REVIEWS\.md changed and is not committed: commit it first/);
  sh(w.wt, 'git', ['rm', '-q', '--cached', file]);
  write(path.join(w.wt, '.gitignore'), '*-REVIEWS.md\n');
  commit(w, '2030-01-02T00:00:00Z');
  const q = w.run(['2', '--replan'], []);
  assert.deepEqual([q.rc, q.calls.length], [1, 0], q.err);
  assert.match(q.err, /git ignores \S*02-REVIEWS\.md[\s\S]*take the rule out of \.gitignore/);
});

/** three groups: the first one of 50 promises, over the 40 from which on a group is read twice; the others of 40 and 10 */
const BIG = [[...FIRST, ...EXAMPLES.slice(0, 41)], EXAMPLES.slice(41, 81), EXAMPLES.slice(81)];
function bigReviewed(by: Record<string, string>): World {
  const w = wide(), t = (k: number): Any => ({ proves: [{ ids: BIG[k - 1], by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const r = w.run(['2', '--groups'], [split4([1, 2, 3].map((k) => grp(k, BIG[k - 1]!))), partOf(1, {}, t(1)), partOf(2, {}, t(2)), partOf(3, {}, t(3))]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, by);
  return w;
}
const ONE = 'group 1, round 1 of 2', TWO = 'group 1, round 2 of 2', rest = { 'group 2': none, 'group 3': none, seams: none };
const said2 = (w: World): string | null => reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex');

test('a review by group: a group over 40 promises wants two first rounds; one of 40 wants one', () => {
  const w = bigReviewed({ 'group 3': none });
  assert.equal(said2(w), 'group 1, group 2, seams: not reviewed yet');
  const note = /^note=(.*)$/m.exec(w.flow())?.[1] ?? '';
  assert.match(note, /group 1 \(02-01-PLAN\.md\), read twice at the same time, each time by a fresh reviewer that does not see the other round, under "## Codex Review \(group 1, round 1 of 2\)" and "## Codex Review \(group 1, round 2 of 2\)", first line of both "Plans read: [0-9a-f]{12}"; group 2 \(02-02-PLAN\.md\) under "## Codex Review \(group 2\)", first line "/);
  assert.match(note, /seams \(where the groups meet\) under "## Codex Review \(seams\)"/);
  reviewIt(w, { [ONE]: '- **HIGH**: zero is not said', ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /not complete \(group 1: second round missing \(round 2 of 2\)\)/);
  // only what is missing is asked for
  assert.match(flow, /group 1 \(02-01-PLAN\.md\), by a fresh reviewer that does not see the other round \(that one stands in the file: take it out before and put it back after, as the step text of review says\), under "## Codex Review \(group 1, round 2 of 2\)", first line "/);
  assert.doesNotMatch(flow, /\(group 1, round 1 of 2\)|\(group 2\)|\(seams\)/);
  const no = w.run(['2', '--replan'], []);
  assert.equal(no.rc, 1);
  assert.match(no.err + no.out, /says step=review, not step=replan/);
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*group 1: second round missing/);
  for (const d of [w.wt, path.join(path.dirname(w.wt), 'main')]) appendFileSync(path.join(d, '.gsd.conf'), 'flow = strict\n');
  const g = guardArgv(['--command', 'gsd-execute-phase', '--args', '2', '--repo', w.wt], { env: { ...process.env, GSD_SKIP_GUARD: '' }, cwd: w.wt, reads: true });
  assert.match(g.stderr, /second round missing/);
  sh(w.wt, 'git', ['checkout', '-q', '--', '.']);
  // a round that failed or was cut short is none of the two
  reviewIt(w, { [ONE]: none, [TWO]: "ERROR: You've hit your usage limit.", ...rest });
  assert.match(said2(w) ?? '', /^Codex Review \(group 1, round 2 of 2\) — usage limit hit$/);
  // one answer put in under both headings is one round
  const long = `- **HIGH**: zero is not said\n\n${'The plan says nothing of it. '.repeat(20)}`;
  reviewIt(w, { [ONE]: long, [TWO]: long, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2 has the same words as the other one)');
  reviewIt(w, { [ONE]: '- **HIGH**: zero is not said', ...rest, [TWO]: '- **HIGH**: ten is not said' });
  assert.equal(said2(w), null);
  assert.match(w.flow(), /^step=replan$/m);
  // the plans changed between the two: only the first one is old
  const mark = (): string => roundMark(w.pd, '02', 'group 1'), was = mark();
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-01T00:00:02Z');
  reviewIt(w, { [ONE]: `${was}\n\n- **HIGH**: zero is not said`, ...rest, seams: `${roundMark(w.pd, '02', 'seams')}\n\nNo findings.`, [TWO]: `${mark()}\n\n- **HIGH**: ten is not said` });
  assert.match(said2(w) ?? '', /^group 1 \(round 1 of 2\): the plans changed after the review/);
  // once a plan ran nobody is sent back
  reviewIt(w, { [ONE]: none, ...rest });
  write(path.join(w.pd, '02-01-SUMMARY.md'), '# built\n');
  assert.equal(said2(w), null);
});

test('the second round is made alone: the first one is out of the file meanwhile, and a stop in between does not lose it', () => {
  const home = (w: World): string => path.dirname(w.wt), w = bigReviewed({});
  const folder = (): string => {
    const r = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2', '--fresh-review-run-dir'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: home(w), USERPROFILE: home(w), GSD_CLI: path.join(home(w), 'bin/gsd_run'), STUB_DIR: w.stub, GSDT_FLOW_FRESH: '0' } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const first = folder(), answer = '- **HIGH**: zero is not said';
  lane(w, first, answer);
  // gsd-core may put a line of its own above the answer
  const kept = readFileSync(path.join(first, 'gsd-review-codex.md'), 'utf8');
  assert.ok(kept.includes(answer), kept);
  reviewIt(w, { [ONE]: answer, ...rest });
  assert.match(w.flow(), /that one stands in the file: take it out before/);
  // its part is taken out and committed; here the session is stopped
  reviewIt(w, rest);
  assert.match(w.flow(), /under "## Codex Review \(group 1, round 1 of 2\)" and "## Codex Review \(group 1, round 2 of 2\)"/);
  // the step text sends the next session to the folders beside its new one: the answer waits there
  const beside = path.dirname(folder());
  assert.equal(beside, path.dirname(first));
  assert.equal(readFileSync(path.join(beside, path.basename(first), 'gsd-review-codex.md'), 'utf8'), kept);
  // the first one goes back word for word beside the second
  reviewIt(w, { [ONE]: answer, [TWO]: '- **HIGH**: ten is not said', ...rest });
  assert.equal(said2(w), null);
  // a folder of other plans is not among them
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-01T00:00:02Z');
  assert.notEqual(path.dirname(folder()), beside);
});

test('a review by group: one round from before the two rounds is enough where an older version planned the phase', () => {
  const w = bigReviewed({ 'group 1': none, ...rest }), f = path.join(w.pd, '02-GROUPS.md');
  // planned by this version, the plain heading is a slip: it is the first round, and the second one is asked for
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  reviewIt(w, { 'group 1': none, ...rest, [TWO]: none });
  assert.equal(said2(w), null);
  // the head may be wrapped anew, and the number may be another one some day
  const text = readFileSync(f, 'utf8'), old = text.replace(/<!-- gsdt:[^>]*-->\n/, '');
  assert.notEqual(old, text);
  writeFileSync(f, text.replace(/A group over 40 ids is read twice/, 'A group over 45 ids\nis read twice').replace(/<!-- gsdt: *(.*?) *-->/, '<!--\n gsdt:  $1\n-->'));
  reviewIt(w, { 'group 1': none, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  const mark = roundMark(w.pd, '02', 'group 1');
  writeFileSync(f, old);
  assert.equal(roundMark(w.pd, '02', 'group 1'), mark, 'the sentence makes no round old');
  reviewIt(w, { 'group 1': none, ...rest });
  assert.equal(said2(w), null, 'reviewed before: stays reviewed');
  assert.match(w.flow(), /^step=replan$/m);
  // half reviewed: the good round of group 1 is not asked for again
  reviewIt(w, { 'group 1': none, 'group 3': none, seams: none });
  assert.match(w.flow(), /under "## Codex Review \(group 2\)"/);
  assert.doesNotMatch(w.flow(), /round \d of 2|\(group 1\)|read twice/);
  // a failed one beside it has to go, and nothing is made again
  reviewIt(w, { 'group 1': none, ...rest, [TWO]: "ERROR: You've hit your usage limit." });
  assert.match(w.flow(), /round 2 of 2\) — usage limit hit.*No round has to be made: take the named part out\./);
  assert.doesNotMatch(w.flow(), /under "## Codex/);
  // not reviewed yet: it gets the two rounds too, and half of them is not enough
  reviewIt(w, { ...rest });
  assert.match(w.flow(), /round 1 of 2.*round 2 of 2/);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
});

test('gsdt-plan --replan in groups: both first rounds go into one replan, and after it no pair is asked for', () => {
  const w = bigReviewed({ [ONE]: '- **HIGH**: zero is not said', 'group 2': '- **HIGH**: the name is long', 'group 3': none, seams: none, [TWO]: '- **HIGH**: nobody says what zero gives' });
  assert.match(w.run(['2', '--findings'], []).out, /^F1 \(HIGH\): zero is not said\nF2 \(HIGH\): the name is long\nF3 \(HIGH\): nobody says what zero gives$/m);
  const a = (finding: string, how: string, real = true): Any => ({ finding, real, how, task: real ? '1.1' : '' }), both = (...answers: Any[]): Any => ({ out: rev({ answers, changes: [{ task: '1.1', edits: [], done: ['zero gives zero'] }] }) });
  const r = w.run(['2', '--replan'], [both(a('F1', 'it says zero'), a('F3', 'the same as F9')), both(a('F1', 'it says zero'), a('F3', 'the same as F1')), notMine('F2')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => c.stdin.includes('You plan group 1 only')).length, 1, 'one replan');
  assert.match(toldTo(w, 1, r.calls), /zero is not said[\s\S]*nobody says what zero gives/);
  assert.match(toldTo(w, 1, r.calls), /read this group twice[\s\S]*the same as F/);
  assert.doesNotMatch(toldTo(w, 2, r.calls), /read this group twice/);
  assert.match(r.calls[1].stdin, /finding F3 points to F9, which is no finding/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /plan F1: fixed[^\n]*it says zero/);
  assert.match(said, /plan F3: fixed[^\n]*the same as F1/);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
  // somebody changes a plan by hand after the replan: one round, as before
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-03T00:00:00Z');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 1 \(02-01-PLAN\.md\) under "## Codex Review \(group 1\)", first line/);
  assert.doesNotMatch(flow, /Review \(group 1, round/);
  // the heading asked for is another one than those that are there: both are named
  assert.match(flow, /group 1 \(round 1 of 2 and round 2 of 2\), seams: the plans changed after the review/);
  reviewIt(w, { ...rest, 'group 1': `${roundMark(w.pd, '02', 'group 1')}\n\nNo findings.`, seams: `${roundMark(w.pd, '02', 'seams')}\n\nNo findings.` });
  assert.equal(said2(w), null);
});

test('a review by group: a phase that is planned again from the start wants two rounds again, also beside the ledger of the old plans', () => {
  const w = bigReviewed({ [ONE]: '- **HIGH**: zero is not said', ...rest, [TWO]: none }), t = (k: number): Any => ({ proves: [{ ids: BIG[k - 1], by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const mend = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it says zero', task: '1.1' }], changes: [{ task: '1.1', edits: [], done: ['zero gives zero'] }] }) };
  const q = w.run(['2', '--replan'], [mend], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.doesNotMatch(said2(w) ?? '', /second round/, 'after a replan');
  for (const f of plansOf(w)) rmSync(path.join(w.pd, f));
  rmSync(path.join(w.pd, '02-REVIEWS.md'));
  commit(w, '2030-01-04T00:00:00Z');
  const r = w.run(['2'], [partOf(1, {}, t(1)), partOf(2, {}, t(2)), partOf(3, {}, t(3))], { GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.ok(existsSync(path.join(w.pd, '02-PLAN-LEDGER.md')), 'the old answers stay');
  assert.match(w.flow(), /round 1 of 2.*round 2 of 2/);
  reviewIt(w, { [ONE]: '- **HIGH**: ten is not said', ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  // and its own replan ends that, as the first one did
  reviewIt(w, { [ONE]: '- **HIGH**: ten is not said', ...rest, [TWO]: none });
  appendFileSync(path.join(w.pd, '02-REVIEWS.md'), '\n');
  commit(w, '2030-01-05T12:00:00Z');
  const z = w.run(['2', '--replan'], [mend], { GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(z.rc, 0, z.err + z.out);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.doesNotMatch(said2(w) ?? '', /second round/);
});

test('planProblems: "the same as" a finding that weighs less is no reason to drop one that weighs more', () => {
  const said = (from: string, to: string, how: string, real = false): string => problems(good({ answers: [{ finding: 'F1', real, how: 'the code does it already', task: real ? '1.1' : '' }, { finding: 'F2', real, how, task: real ? '1.1' : '' }] }), { ask: ['F1', 'F2'], severity: { F1: to, F2: from } }).join('\n');
  for (const [from, to] of [['high', 'low'], ['blocker', 'high'], ['', 'medium']] as const) assert.match(said(from, to, 'the same as F1'), /F2 points to F1, which weighs less/);
  assert.match(said('high', 'low', 'the same as F1.  '), /weighs less/);
  assert.doesNotMatch(said('high', 'low', 'the same as F1: the form refuses it before that'), /F2/);
  for (const [from, to] of [['low', 'high'], ['high', 'high']] as const) assert.doesNotMatch(said(from, to, 'the same as F1'), /F2/);
  // what is real is mended once, whatever each reader called it
  assert.doesNotMatch(said('high', 'low', 'the same as F1', true), /F2/);
});

test('planProblems: an answer that is "the same as" another one points to an answer that says something, and says the same', () => {
  const said = (answers: Any[]): string => problems(good({ answers }), { ask: answers.map((x) => x.finding) }).join('\n');
  const a = (finding: string, how: string, real = true): Any => ({ finding, real, how, task: real ? '1.1' : '' });
  assert.doesNotMatch(said([a('F1', 'zero is said'), a('F2', 'The same as F1: zero is said')]), /F2/);
  assert.doesNotMatch(said([a('F1', 'zero is said'), a('F2', 'the same as f1')]), /F2/);
  assert.match(said([a('F1', 'zero is said'), a('F2', 'the same as F7')]), /F2 points to F7, which is no finding/);
  assert.match(said([a('F1', 'the code does it already', false), a('F2', 'the same as F1')]), /F2 points to F1, but one is real and the other is not/);
  assert.match(said([a('F1', 'the same as F2'), a('F2', 'the same as F1')]), /F2 points to F1, which points on: say there what was done/);
});

test('the headings of a review by group mean nothing where the phase has no groups', () => {
  const pd = path.join(tmp(), '02-x'), text = `## Codex Review (group 1)\n\n${none}\n\n## Overall Review\n\nA refund can be charged twice.\n`;
  assert.deepEqual([reviewRead(text).state, reviewFindings(text).map((f) => f.text)], ['unread', ['## Codex Review (group 1) No findings. ## Overall Review A refund can be charged twice.']]);
});

test('the review of a phase in groups, walked by the words of the flow: every round, one that fails and is run again', () => {
  const w = wide(), go = (...a: string[]): Any => spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2', ...a], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt), GSD_CLI: path.join(path.dirname(w.wt), 'bin/gsd_run'), STUB_DIR: w.stub, GSDT_FLOW_FRESH: '0' } });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  const line = (k: string, out: string): string => new RegExp(`^${k}=(.*)$`, 'm').exec(out)?.[1] ?? '';
  // the step text names the parts of gsd-core's review that are followed, and the two that are not
  const steps = readFileSync(path.join(PKG, 'skills/gsdt-flow/steps.md'), 'utf8').split(/^## /m).find((x) => x.startsWith('`review`'))!;
  for (const s of ['--fresh-review-run-dir', 'gather_context', 'build_prompt', 'invoke_reviewers', 'write_reviews', 'present_results', 'both `"ok": true` and `"stubbed": false`', 'gsd-review-<slug>.md', '# Cross-AI Plan Review — Phase <N>', 'round 1 of 2', 'take out both', 'Do not open or look for another review of this phase', 'start both at the same time', 'add neither to the file before both are good', 'ls "$RUN_DIR/.."', '.plans-manifest.md']) assert.ok(steps.includes(s), s);
  const flow = go().stdout as string, note = line('note', flow);
  assert.equal(line('step', flow), 'review');
  assert.doesNotMatch(line('run', flow), /^\/gsd-review/, 'run as it is, it writes over the parts that are there');
  // the rounds as the note names them: the files of each, and the heading word for word
  const rounds = [...note.matchAll(/(group \d+|seams) \(([^)]*)\) under "(## [^"]+)", first line "(Plans read: [0-9a-f]{12})"/g)].map((m) => ({ files: m[2]!.match(/02-\d\d-PLAN\.md/g) ?? [], head: m[3]!, line: m[4]! }));
  assert.equal(new Set(rounds.map((r) => r.line)).size, 5);
  assert.deepEqual(rounds.map(({ files, head }) => ({ files, head })), [...[1, 2, 3, 4].map((k) => ({ files: [`02-0${k}-PLAN.md`], head: `## Codex Review (group ${k})` })), { files: [], head: '## Codex Review (seams)' }]);
  const file = path.join(w.pd, '02-REVIEWS.md'), folders: string[] = [];
  /** the four points of the step text, done as they stand there */
  const round = (r: { files: string[]; head: string; line: string }, said: string | null): void => {
    const dir = go('--fresh-review-run-dir').stdout.trim() as string;
    folders.push(dir);
    write(path.join(dir, 'gsd-review-prompt.md'), `# Cross-AI Plan Review Request\n\n### Plans to Review\n\n${r.files.map((f) => `#### .planning/phases/02-discounts/${f}\n${readFileSync(path.join(w.pd, f), 'utf8')}`).join('\n')}\n${groupsText(w)}`);
    lane(w, dir, said);
    const result = JSON.parse(readFileSync(path.join(dir, 'gsd-review-lane-result-codex.json'), 'utf8')) as Any;
    if (result.ok !== true || result.stubbed !== false) return;
    if (!existsSync(file)) write(file, '# Cross-AI Plan Review — Phase 2\n');
    appendFileSync(file, `\n${r.head}\n\n${r.line}\n\n${readFileSync(path.join(dir, 'gsd-review-codex.md'), 'utf8')}`);
    sh(w.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  };
  const what = ['- **HIGH**: zero is not tested', 'None.', '- **HIGH**: ten is not tested', 'None.', '- **HIGH**: plan 02-04 calls g3 with a price'];
  const plansIn = (r: { files: string[] }): string[] => (r.files.length > 0 ? r.files.map((f) => f.replace('-PLAN.md', '')) : ['Where the groups meet']);
  rounds.forEach((r, i) => round(r, i === 1 ? null : i === 2 ? '' : report(plansIn(r), what[i]!)));
  assert.equal(new Set(folders).size, 5, 'a folder for each round');
  const then = go().stdout as string;
  assert.equal(line('step', then), 'review');
  assert.match(line('note', then), /02-REVIEWS\.md is not complete \(group 2, group 3: not reviewed yet\)/);
  assert.doesNotMatch(then, /--recover-review/);
  for (const i of [1, 2]) round(rounds[i]!, report(plansIn(rounds[i]!), what[i]!));
  assert.equal(reviewsProblem(file, 'codex'), null);
  assert.equal(line('step', go().stdout), 'replan');
  // no part was lost, and each finding is of its own round, also one under a heading of the reviewer's own
  assert.deepEqual([...readFileSync(file, 'utf8').matchAll(/^## Codex Review \((.*)\)$/gm)].map((m) => m[1]), ['group 1', 'group 4', 'seams', 'group 2', 'group 3']);
  assert.deepEqual(readRounds(readFileSync(file, 'utf8')).flatMap((r) => r.findings.map((f) => `${r.part}: ${f.text}`)), ['group 1: zero is not tested', 'group 1: the names are long', 'group 4: the names are long', 'seams: plan 02-04 calls g3 with a price', 'seams: the names are long', 'group 2: the names are long', 'group 3: ten is not tested', 'group 3: the names are long']);
  // nobody is told to run what writes over the good parts, or to delete them
  writeFileSync(file, readFileSync(file, 'utf8').replace('(seams)', '(later)'));
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*seams: not reviewed yet → gsdt-flow-next 2$/m);
  for (const d of [w.wt, path.join(path.dirname(w.wt), 'main')]) appendFileSync(path.join(d, '.gsd.conf'), 'flow = strict\n');
  const g = guardArgv(['--command', 'gsd-execute-phase', '--args', '2', '--repo', w.wt], { env: { ...process.env, GSD_SKIP_GUARD: '' }, cwd: w.wt, reads: true });
  assert.match(g.stderr, /seams: not reviewed yet[\s\S]*Keep the parts that are good[\s\S]*gsdt-flow-next 2/);
  assert.doesNotMatch(g.stderr, /\/gsd-review|delete/);
  sh(w.wt, 'git', ['checkout', '-q', '--', '.']);
  // a failed part that somebody put in all the same: said by name, and the good ones stay
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 3\)\n\n)[\s\S]*?(?=\n## Codex Review|$(?![\s\S]))/, "$1codex review failed or returned empty output. stderr:\nERROR: You've hit your usage limit.\n"));
  assert.match(line('note', go().stdout), /not complete \(Codex Review \(group 3\)[^)]*usage limit hit[\s\S]*keep the good parts/);
});

test('gsdt-plan --replan in groups: only the group with a finding is asked; one that uses what changed is asked too, the others are not', () => {
  const all = { 'group 1': none, 'group 3': none, 'group 4': none, seams: none };
  const w = reviewedGroups({ ...all, 'group 2': '- **HIGH**: zero is not tested' });
  const before = Object.fromEntries(plansOf(w).map((f) => [f, readFileSync(path.join(w.pd, f), 'utf8')]));
  const test0 = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) };
  const r = w.run(['2', '--replan'], [test0], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1, 'only a test changed: group 3, which calls g2, has nothing to look at');
  assert.match(r.calls[0].stdin, /You plan group 2 only/);
  const now = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  assert.match(now('02-02-PLAN.md'), /zero stays zero/);
  for (const f of ['02-01-PLAN.md', '02-03-PLAN.md', '02-04-PLAN.md']) assert.equal(now(f), before[f], f);
  assert.match(now('02-FINDINGS.md'), /plan F1: fixed/);
  assert.doesNotMatch(w.flow(), /^step=(review|replan|plan)$/m);
  // the next review: what group 2 makes changes, so group 3 is asked whether it still fits; group 4 is not
  reviewIt(w, { ...all, 'group 2': '- **HIGH**: the name says nothing' });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2031-01-01T00:00:00Z' } });
  const shape = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it is named net', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }] }] }) };
  const fits = { out: rev({ answers: [{ finding: 'F350', real: false, how: 'g2 keeps its name and its result', task: '' }] }) };
  const q = w.run(['2', '--replan'], [shape, fits], { GIT_COMMITTER_DATE: '2031-01-02T00:00:00Z' });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 2);
  assert.match(q.calls[1].stdin, /You plan group 3 only/);
  assert.match(q.calls[1].stdin, /F350[^\n]*earlier group changed[\s\S]*gives 0 for 0/);
  assert.doesNotMatch(now('02-FINDINGS.md'), /F350/, 'a question of the program is no finding of the review');
  assert.match(q.out, /Group 4 of 4: Part 4 — nothing to change/);
});

test('gsdt-plan in groups: a serious fault left in one group stands in its plan, and the replan asks that group alone', () => {
  const w = wide();
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...partOf(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  const r = w.run(['2', '--groups'], [split4(), partOf(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /NOT ready to build[\s\S]*still an old name/);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => [x.file, x.id]), [['02-01-PLAN.md', 'F104']]);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: none });
  assert.match(w.flow(), /^step=replan$/m);
  const q = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F104', real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', edits: [], done: ['no old name is left'] }] }) }], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 1);
  assert.deepEqual(planOpen(w.pd, '02'), []);
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
});

test('gsdt-plan --replan in groups: the owner\'s no to a changed screen goes to each group that changes one, and none can wave it away', () => {
  const ui = [...UI_IDS, 'UI#4', 'T1'], w = wide(EXAMPLES, agreedScreens());
  const file = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  const save = (at: string): void => { sh(w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: at } }); };
  const agree = (...x: string[]): void => { const r = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', ...x], { cwd: w.wt, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  const groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? ui : [])], { pages: k === 1 ? ['/prices'] : [] }));
  // the pages are in group 1; group 3 changes a word of them too
  const one = partOf(1, { screen_changes: [change()] }, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const three = partOf(3, { screen_changes: [change({ task: '3.1', was: 'The total stands below', now: 'The total stands on top' })] });
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), three, partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  assert.equal(w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER).rc, 0);
  assert.match(w.flow(), /^step=ui-agree$/m);
  agree('--no', 'the owner: no, leave my screens as they were');
  save('2030-01-04T00:00:00Z');
  assert.match(w.flow(), /^step=replan$/m);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => x.id), ['F201']);
  const before = ['02-02-PLAN.md', '02-04-PLAN.md'].map(file);
  const back = (k: number, was: string, real: boolean): Any => ({ out: rev({ screen_changes: [{ task: `${k}.1`, was, now: '' }], answers: [{ finding: 'F201', real, how: real ? 'taken back' : 'it is needed', task: real ? `${k}.1` : '' }], changes: real ? [{ task: `${k}.1`, edits: [], done: ['the screens stay as agreed'] }] : [] }) });
  const q = w.run(['2', '--replan'], [back(1, 'The keyboard never waits', true), back(3, 'The total stands below', false), back(3, 'The total stands below', true)], AFTER_NO);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['1', '3', 'fix']);
  for (const c of q.calls.slice(0, 2)) assert.match(c.stdin, /F201[\s\S]*leave my screens as they were/);
  assert.match(q.calls[2].stdin, /F201[^\n]*refused/, 'real: false is no answer to a no');
  assert.deepEqual(['02-02-PLAN.md', '02-04-PLAN.md'].map(file), before);
  for (const f of ['02-01-PLAN.md', '02-03-PLAN.md']) assert.doesNotMatch(file(f), /ui_deviation_from|Changes to the agreed screens/);
  assert.match(file('02-PLAN-LEDGER.md'), /F201[\s\S]*leave my screens as they were/, 'kept in the owner\'s words');
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan|ui-agree)$/m);
});

test('gsdt-plan in groups: a hole that one group leaves outlives a stop, and the owner\'s "add it" goes to that group only', () => {
  const ui = [...UI_IDS, 'UI#4', 'T1'], w = wide(EXAMPLES, agreedScreens()), ledger = (): string => readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8');
  const save = (at: string): void => { sh(w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: at } }); };
  const groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? ui : [])], { pages: k === 1 ? ['/prices'] : [] }));
  const one = partOf(1, {}, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const top = { task: '3.1', was: 'The total stands below', now: 'The total stands on top' }, t3 = partOf(3).out.plans[0].tasks[0];
  const row: Any = { out: rev({ screen_changes: [top], answers: [{ finding: 'F1', real: true, how: 'it stands on top', task: '3.1' }], tasks: [{ ...t3, done: [...t3.done, 'it stands on top'] }] }) };
  const back: Any = { out: rev({ screen_changes: [{ ...top, now: '' }], answers: [{ finding: 'F1', real: false, how: 'left for the owner: on a phone the total is out of sight', task: '' }], tasks: [t3] }) };
  // nothing is found in groups 1 and 2: two looks of the reader of promises before the one that finds something
  const quiet: Any = { session: 'promises-1', cost: 0.1, out: { findings: [] } };
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), partOf(3), { readers: { promises: [quiet, quiet, mild('promises', 'the total is out of sight')] } }, row, back]);
  assert.equal(r.rc, 1, 'group 4 gets no answer here');
  const s = w.run(['2'], [partOf(4)]);
  assert.equal(s.rc, 0, s.err + s.out);
  assert.match(ledger(), /^- L1 \(plan 03\): on a phone the total is out of sight — agreed: "The total stands below"$/m);
  assert.match(w.flow(), /^step=review$/m);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  assert.match(w.flow(), /^note=.*L1: on a phone the total is out of sight/m, 'where the owner sees the findings');
  assert.equal(w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER).rc, 0);
  assert.match(ledger(), /^- L1 /m, 'a round later it stands there still');
  assert.match(w.flow(), /^step=last-look$/m);
  const no = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--no', 'the owner: add L1'], { cwd: w.wt, encoding: 'utf8' });
  assert.equal(no.status, 0, no.stdout + no.stderr);
  save('2030-01-04T00:00:00Z');
  const q = w.run(['2', '--replan'], [{ out: rev({ screen_changes: [{ ...top, for: 'F201' }], answers: [{ finding: 'F201', real: true, how: 'it stands on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) }], AFTER_NO);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['3']);
  assert.doesNotMatch(ledger(), /^- L1 /m);
  assert.match(w.flow(), /^step=ui-agree$/m, 'and the owner is asked about the change, as always');
});

/** four groups with agreed screens, reviewed and folded in: the last look is next */
const screensWorld = (changed = false): { w: World; top: Any; row: (finding: string, o?: Any) => Any } => {
  const w = wide(EXAMPLES, agreedScreens()), groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? [...UI_IDS, 'UI#4', 'T1'] : [])], { pages: k === 1 ? ['/prices'] : [] }));
  const one = partOf(1, {}, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const top = { task: '3.1', was: 'The total stands below', now: 'The total stands on top' };
  const q = w.run(['2', '--replan', ...(changed ? ['--owner', 'F1: yes, the total on top'] : [])], [1, 2, 3, 4].map((k) => (changed && k === 3 ? { out: rev({ screen_changes: [{ ...top, for: 'F1' }], answers: [{ finding: 'F1', real: true, how: 'on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) } : notMine('F1'))), logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  if (changed) {
    const spec = path.join(w.pd, '02-UI-SPEC.md');
    write(spec, `${readFileSync(spec, 'utf8')}\nThe total stands on top.\n`);
    const yes = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes'], { cwd: w.wt, encoding: 'utf8' });
    assert.equal(yes.status, 0, yes.stdout + yes.stderr);
    commit(w, '2030-01-05T00:00:00Z');
  }
  assert.match(w.flow(), /^step=last-look$/m);
  return { w, top, row: (finding, o = {}) => ({ out: rev({ screen_changes: [{ ...top, ...o }], answers: [{ finding, real: true, how: 'it stands on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) }) };
};

test('gsdt-plan --last-look: a mend that changes an agreed screen is not taken; the owner says what happens, and only then it is built', () => {
  const { w, row } = screensWorld(), hole = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
  const open = looked('look-3', 0, [{ ...hole, test: '', hand: '', screen_change: 'the total stands on top', screen_lost: 'they do not see what they pay' }]);
  const r = w.run(['2', '--last-look'], [{ readers: { together: [...two([hole]), open] } }, row('F360'), row('F360')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/, 'the plan is as it was');
  assert.match(r.together[2].stdin, /not mended: it was tried only with a change of an agreed screen/);
  assert.match(w.flow(), /^step=last-look$/m, 'no yes to a screen is asked for, but this question');
  assert.match(w.flow(), /they do not see what they pay/);

  const no = w.run(['2', '--last-look', '--add', 'L7: yes'], [], logs(w));
  assert.notEqual(no.rc, 0);
  assert.match(no.err, /L7/, 'there is no such question');

  const kept = w.run(['2', '--last-look', '--as-is', 'L1: rare, build it'], [], logs(w));
  assert.equal(kept.rc, 0, kept.err + kept.out);
  assert.equal(kept.together.length + kept.calls.length, 0, 'no AI for that');
  assert.match(text(w, '02-LAST-LOOK.md'), /^owner: as it is: "rare, build it"$/m);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/);
});

test('gsdt-plan --last-look: the agreed screens got the new words after the last replan, as the flow does it: the plans are still the ones of the program, and are looked at', () => {
  const { w } = screensWorld(), spec = path.join(w.pd, '02-UI-SPEC.md');
  write(spec, `${readFileSync(spec, 'utf8')}\nThe total is bold.\n`);
  const yes = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes'], { cwd: w.wt, encoding: 'utf8' });
  assert.equal(yes.status, 0, yes.stdout + yes.stderr);
  commit(w, '2030-01-05T00:00:00Z');
  assert.match(w.flow(), /^step=last-look$/m);
  const r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [3, 2, 1]);
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: done$/m);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look --add: one small mend for that finding alone, with that screen; no reader looks again', () => {
  const { w, row } = screensWorld(), hole = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
  const open = looked('look-3', 0, [{ ...hole, test: '', hand: '', screen_change: 'the total stands on top', screen_lost: 'they do not see what they pay' }]);
  assert.equal(w.run(['2', '--last-look'], [{ readers: { together: [...two([hole]), open] } }, mended('F360', 3, 'nothing')], logs(w)).rc, 0);
  const r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], [row('F360', { for: 'F360' })], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [0, 0, 1]);
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.match(r.calls[0].stdin, /the total stands on top[\s\S]*yes, on top/, 'what is wanted, and their words');
  assert.match(text(w, '02-03-PLAN.md'), /The total stands on top/);
  assert.doesNotMatch(text(w, '02-LAST-LOOK.md'), /^## L1/m);
  assert.match(w.flow(), /^step=ui-agree$/m, 'they see the change as it is written, as always');
  assert.doesNotMatch(states(w), /old|missing|failed/);
});

test('gsdt-plan in groups: every plan over the limit is cut, by the words of its saved file', () => {
  const w = wide(), more = (k: number, t: number): Any => ({ ...partOf(k).out.plans[0].tasks[0], id: `${k}.${t}`, name: `More of part ${k}`, action: `Go on in app/g${k}.py. ${'a '.repeat(1950)}`.trim(), files: [{ path: `app/g${k}.py`, change: 'modify', what: 'x' }], test_first: 'none: the first task tests it', creates: [] });
  const long = (k: number): Any => { const p = partOf(k), x = p.out.plans[0]; x.tasks = [{ ...x.tasks[0], action: `${x.tasks[0].action} ${'a '.repeat(1950)}`.trim() }, more(k, 2), more(k, 3), more(k, 4)]; return p; };
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...long(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  // what the last look leaves open in group 1 stands in its file, and counts
  const r = w.run(['2', '--groups'], [split4(), long(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), long(3), partOf(4)], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  const saved = (f: string): Any => ({ file: f, words: wordCount(readFileSync(path.join(w.pd, f), 'utf8')) });
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /Open: not ready to build[\s\S]*still an old name/);
  assert.deepEqual([r.record.cut.cuts.map((x: Any) => [x.plan, x.into]), r.record.too_long], [[['01', '05'], ['03', '06']], []], 'each is cut by what its saved file holds');
  for (const f of ['02-01-PLAN.md', '02-05-PLAN.md', '02-03-PLAN.md', '02-06-PLAN.md']) assert.ok(saved(f).words <= 8000, f);
  assert.deepEqual(r.record.cut.cuts[0].now, [saved('02-01-PLAN.md').words, saved('02-05-PLAN.md').words]);
});

test('openId: what is left open in a group has a number that no review, no other group and no no of the owner has', () => {
  assert.equal(openId('F4'), 'F104');
  assert.equal(openId('F104'), 'F104', 'it keeps its number');
  assert.equal(openId('F4', 2), 'F2004', 'a no counts from F201 on');
  assert.equal(openId('F251', 2), 'F2251');
  assert.equal(openId('F2004', 2), 'F2004');
});

test('gsdt-plan --replan in groups: a plan changed by hand, or none kept: only what is not kept is made again whole', () => {
  const w = reviewedGroups({ 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const file = path.join(w.pd, '02-03-PLAN.md');
  write(file, readFileSync(file, 'utf8').replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'by hand'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2029-12-31T00:00:00Z' } });
  reviewIt(w, { ...allGood, 'group 3': `### Summary\n\nIt read them again.\n\n${none}`, 'group 4': '- **HIGH**: plan 02-04 calls g3 with a price' }); // the rounds are about the plans as they are now
  const fix = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives cents', task: '4.1' }], changes: [{ task: '4.1', edits: [], done: ['g3 gets cents'] }] }) };
  const r = w.run(['2', '--replan'], [{ ...partOf(3), session: 'part-3' }, fix], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2);
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.match(r.calls[1].stdin, /You plan group 4 only[\s\S]*plan 02-04 calls g3 with a price/);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /is 4400/);
});

test('gsdt-plan --replan in groups: a stop in the middle keeps the group that is done, and no answer is lost', () => {
  const w = reviewedGroups({ 'group 1': none, 'group 2': '- **HIGH**: zero is not tested', 'group 3': '- **HIGH**: ten is not tested', 'group 4': none, seams: none });
  const fix = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is tested`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [`${x} stays ${x}`] }] }) });
  const h = head(w), r = w.run(['2', '--replan'], [fix('F1', 2, 'zero')], LATER);
  assert.equal(r.rc, 1);
  assert.match(r.err, /not replanned to the end[\s\S]*kept: group 1, 2 of 4[\s\S]*gsdt-plan 2 --replan goes on/);
  assert.equal(head(w), h);
  assert.equal(clean(w), '');
  const q = w.run(['2', '--replan'], [fix('F2', 3, 'ten')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 1);
  assert.match(q.calls[0].stdin, /You plan group 3 only/);
  const now = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  assert.match(now('02-02-PLAN.md'), /zero stays zero/);
  assert.match(now('02-03-PLAN.md'), /ten stays ten/);
  assert.match(now('02-FINDINGS.md'), /plan F1: fixed[\s\S]*plan F2: fixed/);
  assert.match(now('02-PLAN-LEDGER.md'), /## 02-02-PLAN\.md[\s\S]*zero is tested[\s\S]*## 02-03-PLAN\.md[\s\S]*ten is tested/);
});

test('gsdt-plan --replan in groups: a run resumed with new --said plans the finished groups again, so that they hear it', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested', 'group 3': '- **HIGH**: ten is not tested' });
  const fix = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is tested`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [`${x} stays ${x}`] }] }) });
  assert.equal(w.run(['2', '--replan'], [fix('F1', 2, 'zero')], LATER).rc, 1);
  const q = w.run(['2', '--replan', '--said', 'keep it short'], [fix('F1', 2, 'zero'), fix('F2', 3, 'ten')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.calls[0].stdin, /You plan group 2 only[\s\S]*"keep it short"/);
});

test('a plan of a group that proves no requirement is one the real gsd-core can read', { skip: gsdCli() === null ? 'no gsd-core here' : false }, () => {
  const dir = path.join(tmp(), 'r'), pd = path.join(dir, '.planning/phases/02-discounts');
  for (const [f, t] of Object.entries({ ...FILES, '.planning/ROADMAP.md': ROADMAP, '.planning/STATE.md': '# State\n', '.planning/config.json': '{}' })) write(path.join(dir, f), t);
  const ids: Item[] = cut(2).map((id) => ({ ...items().find((i) => i.id === 'EX-1')!, id }));
  for (const [f, t] of renderPlans(arrange(partOf(2).out).data, ids, { ...META, group: 2 })) write(path.join(pd, f), t);
  sh(dir, 'git', ['init', '-q']);
  const file = path.join(pd, '02-02-PLAN.md');
  assert.match(readFileSync(file, 'utf8'), /^requirements: \[\]$/m);
  const ask = (...a: string[]): Any => JSON.parse(spawnSync(gsdCli() as string, a, { cwd: dir, encoding: 'utf8' }).stdout);
  const s = ask('query', 'verify.plan-structure', file), m = ask('query', 'frontmatter.validate', file, '--schema', 'plan');
  assert.deepEqual([s.valid, m.valid], [true, true], JSON.stringify([s, m]));
});

test('gsdt-plan --findings in groups: no two findings have one number, however many there are', () => {
  const w = wide();
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...partOf(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), partOf(3), partOf(4)]).rc, 0);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => x.id), ['F104']);
  reviewIt(w, { ...allGood, 'group 4': Array.from({ length: 106 }, (_x, i) => `- **LOW**: small thing ${i + 1}`).join('\n') });
  const lines = w.run(['2', '--findings'], []).out.trim().split('\n'), ids = lines.map((l) => /^F\d+/.exec(l)![0]);
  assert.equal(new Set(ids).size, 107);
  assert.deepEqual([ids[103], ids[106]], ['F104', 'F107'], 'the review keeps its numbers: its answers are counted by them');
  assert.match(lines[106]!, /still an old name/);
});

test('gsdt-plan --replan in groups: a renamed file is mended by the group that uses it, in its own turn', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: the name of the file says nothing' });
  const net = JSON.parse(JSON.stringify(partOf(2).out.plans[0].tasks[0]).replaceAll('app/g2.py', 'app/net.py'));
  const two = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it is app/net.py', task: '2.1' }], tasks: [net], plan_changes: [{ id: '2', title: '', objective: '', truths: [], links: [{ from: 'app/net.py', to: 'app/g1.py', via: 'cents' }] }] }) };
  const three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'it reads app/net.py', task: '3.1' }], changes: [{ task: '3.1', edits: [], read_first: ['app/net.py'], drop: [{ field: 'read_first', name: 'app/g2.py' }] }],
    plan_changes: [{ id: '3', title: '', objective: '', truths: [], links: [{ from: 'app/g3.py', to: 'app/net.py', via: 'cents' }] }], risks: [{ id: 'R301', kind: 'caller', finding: 'part 3 is called', where: 'app/net.py', task: '3.1', dismissed: '' }] }) };
  const r = w.run(['2', '--replan'], [two, three], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['2', '3']);
  assert.match(r.calls[1].stdin, /F350[^\n]*the checks find in this one now, so it is real: [^\n]*app\/g2\.py/);
  assert.match(readFileSync(onlyPlan(w, 3), 'utf8'), /app\/net\.py/);
  assert.doesNotMatch(readFileSync(onlyPlan(w, 3), 'utf8'), /app\/g2\.py/);
});

test('gsdt-plan in groups: killed while it saves a finished group: the ones before it stay', { skip: process.platform === 'win32' }, () => {
  const w = wide(), hook = path.join(path.dirname(w.wt), 'kill.mjs');
  write(hook, `import fs from 'node:fs';\nimport { syncBuiltinESMExports } from 'node:module';\nconst real = fs.writeFileSync;\nlet n = 0;\nfs.writeFileSync = (f, d, ...x) => {\n  if (/02-groups\\.json/.test(String(f)) && ++n === 2) { real(f, String(d).slice(0, 300)); process.kill(process.pid, 'SIGKILL'); }\n  return real(f, d, ...x);\n};\nsyncBuiltinESMExports();\n`);
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2)], { NODE_OPTIONS: `--import=${hook}` }).rc, -1);
  const r = w.run(['2'], [partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /You plan group 2 only/);
  assert.equal(r.calls.length, 3);
});

test('gsdt-plan in groups: a group that is not planned yet is split in two: the finished ones stay', () => {
  const w = wide(), bad = partOf(3, {}, { done: [] });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), bad, bad, bad]).rc, 1);
  const half = [cut(4).slice(0, 12), cut(4).slice(12)];
  write(path.join(w.pd, '02-GROUPS.md'), renderGroups('02', 'Discounts', [...FOUR.slice(0, 3), grp(4, half[0]!), grp(5, half[1]!)]));
  commit(w, '2030-01-01T00:00:00Z', 'five groups');
  const ids = (k: number, xs: string[]): Any => partOf(k, {}, { proves: [{ ids: xs, by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const r = w.run(['2'], [partOf(3), ids(4, half[0]!), ids(5, half[1]!)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['3', '4', '5']);
  assert.equal(plansOf(w).length, 5);
});

// ── all plans together after a replan in groups ────────────────────────────────────────
const SHAPED: Any = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives 0 for 0', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }] }] }) };
const FITS: Any = { out: rev({ answers: [{ finding: 'F350', real: false, how: 'g2 keeps its name', task: '' }] }) };
const clash = (o: Any = {}): Any => ({ session: 'together-1', cost: 0.1, out: { pairs: [{ name: 'g2', made: 'gives 0 for 0', used: 'g2 refuses 0' }], findings: [{ kind: 'contradiction', one: '2: gives 0 for 0', other: '4: g2 refuses 0', what: 'plan 4 waits for a refusal that never comes', change: '4', fix: 'wait for 0', ...o }] } });
const mended = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is said`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [x] }] }) });
/** a reader's room that holds two of these plans in their short form, not four */
const roomForTwo = (): string => {
  const long = (n: number): string => (plansTogether(partOf(1).out, () => 1, n) as Any)[0].text;
  return String(Math.ceil((long(long(1e9).length - 1).length * 2.6 * 7) / 8));
};
const seamWorld = (): World => reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not said' });
const text = (w: World, f: string): string => readFileSync(path.join(w.pd, f), 'utf8');

// ── the last look right before the build ──
const lastWorld = (): World => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(w.flow(), /^step=last-look$/m);
  for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f));
  return w;
};
const two = (...found: Any[][]): Any[] => [0, 1].map((i) => looked(`look-${i + 1}`, 0, found[i] ?? []));

test('gsdt-plan --last-look: two fresh readers, none knows of the other, each asked for the rules in a session of its own; nothing found: build', () => {
  const w = lastWorld(), before = [1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), r = w.run(['2', '--last-look'], [{ readers: { together: two() } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [2, 2, 0]);
  assert.equal(r.together[1].stdin, r.together[0].stdin);
  for (const c of [...r.together, ...r.forgot]) {
    assert.doesNotMatch(JSON.stringify(c.argv), /--resume/);
    assert.equal(c.window, '600000');
    assert.match(JSON.stringify(c.argv), /--disallowedTools[^\]]*projects/);
    for (const k of [1, 2, 3, 4]) assert.match(c.stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`));
  }
  assert.match(r.together[0].stdin, /This is the last look before they are built/);
  assert.deepEqual([1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), before, 'no plan is touched');
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: done$/m);
  assert.equal(sh(w.wt, 'git', ['status', '--porcelain']).toString().trim(), '', 'all is committed');
  assert.match(w.flow(), /^step=execute$/m);
  assert.equal(w.run(['2', '--last-look'], [], logs(w)).together.length, 0, 'once: no reader is asked again');
});

const seam = (o: Any = {}): Any => ({ ...clash().out.findings[0], ...o });
const lastLooks = (more: Any[], found: Any[][] = [[seam()]]): Any => ({ readers: { together: [...two(...found), ...more] } });
const still = (o: Any = {}): Any => looked('look-3', 0, [seam({ what: 'plan 4 still waits for a refusal', test: 'g2 of zero gives 0 and no error', hand: '', screen_change: '', screen_lost: '', ...o })]);

test('gsdt-plan --last-look: a finding is mended by its group and a fresh reader looks at the mend; closed: build, and no earlier step opens again', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.calls.length], [3, 1]);
  assert.match(r.calls[0].stdin, /You plan group 4 only/);
  assert.match(r.together[2].stdin, /===== plan 01[\s\S]*F460[\s\S]*g2 gives 0/, 'all plans, the finding and the answer');
  assert.equal(r.together[2].window, '600000');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.match(text(w, '02-LAST-LOOK.md'), /Nothing serious is left/);
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/, 'the review still counts');
  write(path.join(w.pd, '02-04-PLAN.md'), `${text(w, '02-04-PLAN.md')}\nby hand\n`);
  commit(w, '2030-01-03T00:00:00Z');
  assert.match(states(w), /group 4 old/, "somebody's hand after it is seen as before");
});

test('gsdt-plan --last-look: what is open after the mend gets one last mend, and is a must-have of its plan with a test; then the build', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still()]), mended('F460', 4, 'g2 gives 0'), mended('F461', 4, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.calls.length], [3, 2], 'nobody looks a third time');
  assert.match(text(w, '02-04-PLAN.md'), /no refusal/);
  assert.match(text(w, '02-04-PLAN.md'), /a test that g2 of zero gives 0 and no error/);
  assert.match(text(w, '02-LAST-LOOK.md'), /^## L1 — plan 0?4[^\n]*\n\nwhat: [^\n]*still waits[^\n]*\ntest: g2 of zero gives 0 and no error$/m);
  assert.match(w.flow(), /^step=execute$/m, 'never back to the replan');
});

test('gsdt-plan --last-look: the must-have goes to the plan of the clash that is built last: before it the test cannot be written', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still({ change: '2' })]), mended('F460', 4, 'g2 gives 0'), mended('F260', 2, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /You plan group 2 only/, 'the plan that is wrong is mended');
  assert.match(text(w, '02-LAST-LOOK.md'), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /a test that g2 of zero gives 0/);
  assert.doesNotMatch(text(w, '02-02-PLAN.md'), /last look L1/);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: what only a change of an agreed screen mends is a question to the owner, and no planner writes it', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still({ test: '', screen_change: 'the form stays open', screen_lost: 'the text they wrote' })]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1);
  assert.doesNotMatch(text(w, '02-04-PLAN.md'), /the form stays open/);
  assert.match(w.flow(), /^step=last-look$/m);
  assert.match(w.flow(), /L1[^\n]*the text they wrote[^\n]*the form stays open/);
});

const LIMIT: Any = { raw: JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit · resets 3pm", session_id: 'plan-1' }) };
test('gsdt-plan --last-look: stopped at the mend, the next run goes on there and pays no reader again', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([]), LIMIT], logs(w));
  assert.notEqual(r.rc, 0, 'a usage limit is no answer about the mend: nothing is given up, it goes on later');
  assert.equal(r.together.length, 2);
  assert.equal(existsSync(path.join(w.pd, '02-LAST-LOOK.md')), false);
  const q = w.run(['2', '--last-look'], [{ readers: { together: [looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual([q.together.length, q.forgot.length, q.calls.length], [1, 0, 1]);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: one reader without a good answer: it goes on and says "not looked at"; both: nothing is written', () => {
  const w = lastWorld(), bad = { ...looked('bad', 0), out: { pairs: [], findings: [] } };
  const none = w.run(['2', '--last-look'], [{ readers: { together: [bad, bad, bad, bad] } }], logs(w));
  assert.notEqual(none.rc, 0);
  assert.equal(existsSync(path.join(w.pd, '02-LAST-LOOK.md')), false);
  assert.match(w.flow(), /^step=last-look$/m);
  const r = w.run(['2', '--last-look'], [{ readers: { together: [bad, bad, looked('good', 0)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out + r.err, /not looked at/);
  assert.equal(r.record.together.unsure, 'not looked at');
});

test('gsdt-plan --last-look: plans that are not kept as data here are never planned anew; it says that nobody looked, and the build goes on', () => {
  const w = lastWorld(), before = [1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`));
  rmSync(path.join(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).toString().trim()), 'gsdt-plan'), { recursive: true });
  const r = w.run(['2', '--last-look'], [], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length + r.forgot.length + r.calls.length, 0, 'no AI');
  assert.match(r.out + r.err, /nobody looked at all plans together/);
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: skipped$/m);
  assert.deepEqual([1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), before);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
});

// a reader whose memory was squeezed (compacted) on the way no longer holds the plans
const looked = (session: string, squeezed: number | null, findings: Any[] = []): Any => ({ session, squeezed, cost: 0.1, out: { pairs: [{ name: 'g2', made: 'g2', used: 'g2' }], findings } });
const logs = (w: World): Record<string, string> => ({ ...LATER, CLAUDE_CONFIG_DIR: path.join(w.stub, 'claude') });

// what nobody saw is never "nothing is left"
const lookText = (w: World): string => text(w, '02-LAST-LOOK.md');
const notWhole = (w: World, how: string): void => {
  assert.match(lookText(w), new RegExp(`^whole: ${how}$`, 'm'));
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
  assert.match(w.flow(), /^step=execute$/m, 'an extra check holds nothing up');
};
const shown = { rules: [{ rule: 'every price is whole cents', said_in: '1.1', tasks: [{ task: '2.1', words: '', why: '', fault: false }] }] };
const broke = { rules: [{ rule: 'every price is whole cents', said_in: '1.1', tasks: [{ task: '4.1', words: '', why: 'it takes half a cent', fault: true, weight: 'serious' }] }] };
for (const [name, readers, how] of [
  ['one reader gives no good answer twice', { together: [{ ...looked('bad', 0), out: { pairs: [], findings: [] } }, { ...looked('bad', 0), out: { pairs: [], findings: [] } }, looked('good', 0)] }, 'not looked at'],
  ['a reader is squeezed twice', { together: [looked('one', 1), looked('two', 1), looked('good', 0)] }, 'not looked at'],
  ['a rule stays without an answer', { together: two(), forgot: [{ session: 'f-1', cost: 0.1, out: shown }, { session: 'f-1', cost: 0.1, out: shown }] }, 'not looked at'],
  ['the log of a reader cannot be read', { together: [looked('one', null), looked('good', 0)] }, 'not known'],
] as [string, Any, string][]) test(`gsdt-plan --last-look: ${name}: the file holds "${how}", and never that nothing is left`, () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  notWhole(w, how);
});

test('gsdt-plan --last-look: the first answer of a squeezed reader counts beside the one of the fresh reader', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), looked('one-b', 0), looked('two', 0), looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.match(lookText(w), /^whole: yes$/m, 'the fresh one held all of it');
});

test('gsdt-plan --last-look: squeezed twice: what each of the two answers found counts', () => {
  const w = lastWorld(), other = seam({ one: '1: whole cents', other: '3: half cents', change: '3', what: 'plan 3 takes half cents' });
  const r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), looked('one-b', 1, [other]), looked('two', 0), looked('look-3', 0)] } }, mended('F360', 3, 'whole cents'), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id).sort(), ['F360', 'F460']);
  notWhole(w, 'not looked at');
});

test('gsdt-plan --last-look: squeezed, and the fresh one gives no good answer: what the first found stays', () => {
  const w = lastWorld(), bad = { ...looked('bad', 0), out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), bad, bad, looked('two', 0), looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  notWhole(w, 'not looked at');
});

test('gsdt-plan --last-look: squeezed while it reads the rules: the broken rule of the first answer counts', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [...two(), looked('look-3', 0)], forgot: [{ session: 'f-1', squeezed: 1, cost: 0.1, out: broke }, { session: 'f-2', squeezed: 0, cost: 0.1, out: { rules: [] } }] } }, mended('F460', 4, 'whole cents')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(JSON.stringify(r.record.together.found), /half a cent/);
});

test('the look after a replan: what a squeezed reader found is not lost when the fresh one finds nothing', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1, [seam()]), looked('two', 0), looked('two', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

// a mend that is not taken: the code keeps its findings, whatever the next reader says
const HOLE = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
const SILENT = looked('look-3', 0);
test('gsdt-plan --last-look: a mend is not taken for a screen, twice, and the reader between says nothing: the owner is asked', () => {
  const { w, row } = screensWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [...two([HOLE]), SILENT] } }, row('F360'), row('F360'), row('F361'), row('F361')], logs(w)); // each is asked once to take the screen back
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
  assert.deepEqual(r.record.together.open.length, 1);
  assert.match(r.calls[2].stdin, /Mend it without a change of an agreed screen/, 'the last mend knows why the first one was not taken');
  assert.match(lookText(w), /^## L1 — plan 03\n\nwhat: on a phone the total is out of sight[^\n]*\nscreen: [^\n]*The total stands on top[^\n]*\nlost: [^\n]*out of sight[^\n]*\nowner: not asked yet$/m);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/);
  assert.match(w.flow(), /^step=last-look$/m);
});
for (const [name, bad] of [['gives no answer that can be used', [{ raw: 'no', code: 9 }]], ['fails the checks to the end', [1, 2, 3].map(() => ({ out: rev({}) }))]] as [string, Any[]][]) for (const again of [false, true]) test(`gsdt-plan --last-look: the mend ${name}, and the reader after it says nothing: the finding stays${again ? '; the last mend ends the same way: a must-have' : ''}`, () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([SILENT]), ...bad, ...(again ? bad : [mended('F461', 4, 'g2 gives 0')])], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.together[2].stdin, /not mended: /);
  assert.match(lookText(w), /^## L1 — plan 0?4\n\nwhat: plan 4 waits for a refusal[^\n]*\nby hand: /m);
  assert.match(text(w, '02-04-PLAN.md'), /last look L1/);
  (again ? assert.doesNotMatch : assert.match)(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/);
});
test('gsdt-plan --last-look: a mend that a later group cannot follow: with it the plans do not fit together, so the whole round is undone and its finding stays', () => {
  const w = lastWorld(), before = [2, 3].map((k) => text(w, `02-0${k}-PLAN.md`)), o = { change: '2', one: '2: gives 0', other: '1: refuses 0', what: 'plan 2 gives 0 where plan 1 refuses' };
  const t = JSON.parse(JSON.stringify(partOf(2).out.plans[0].tasks[0]).replaceAll('app/g2.py', 'app/h2.py'));
  const moved = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'it is another file now', task: '2.1' }], plans: [{ ...JSON.parse(JSON.stringify(partOf(2).out.plans[0]).replaceAll('app/g2.py', 'app/h2.py')), tasks: [t] }] }) };
  const r = w.run(['2', '--last-look'], [lastLooks([SILENT], [[seam(o)]]), moved, { raw: 'no', code: 9 }, mended('F261', 2, 'g2 refuses 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /the mends are not taken, for with them the plans do not fit together/);
  assert.equal(r.calls.length, 3);
  assert.match(text(w, '02-02-PLAN.md'), /g2 refuses 0/, 'the last mend starts from the plans before that round');
  assert.doesNotMatch(text(w, '02-02-PLAN.md'), /app\/h2\.py/);
  assert.equal(text(w, '02-03-PLAN.md'), before[1]);
  assert.equal((lookText(w).match(/^## L/gm) ?? []).length, 1, 'no question is left about a change that is gone');
  assert.match(lookText(w), /^## L1 — plan 0?2\n\nwhat: plan 2 gives 0 where plan 1 refuses/m);
  assert.match(w.flow(), /^step=execute$/m);
});
test('gsdt-plan --last-look: two findings in one mend that is not taken for a screen: each is tried alone, so only the one that needs the screen is a question', () => {
  const { w, row } = screensWorld(), cents = seam({ change: '3', one: '3: half cents', other: '1: whole cents', what: 'plan 3 takes half cents' });
  const both = row('F360');
  both.out.answers.push({ finding: 'F361', real: true, how: 'whole cents', task: '3.1' });
  const r = w.run(['2', '--last-look'], [{ readers: { together: [...two([HOLE, cents]), SILENT] } }, both, both, row('F362'), row('F362'), mended('F363', 3, 'whole cents')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 5);
  assert.match(text(w, '02-03-PLAN.md'), /whole cents/);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/);
  assert.match(lookText(w), /^what: on a phone[^\n]*\nscreen: /m);
  assert.match(lookText(w), /^what: plan 3 takes half cents[^\n]*\nby hand: /m);
  assert.match(w.flow(), /^step=last-look$/m);
});
for (const [name, says] of [['says that it did, but changes no screen', [{ out: rev({ answers: [{ finding: 'F360', real: true, how: 'the total is fine', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['the total is said'] }] }) }]], ['refuses to the end', [1, 2, 3].map(() => ({ out: rev({ answers: [{ finding: 'F360', real: false, how: 'the total is fine', task: '' }] }) }))], ['gives no answer that can be used', [{ raw: 'no', code: 9 }]]] as [string, Any[]][]) test(`gsdt-plan --last-look --add, and the planner ${name}: it is not added, and the question stays`, () => {
  const { w } = screensWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED, DUTY]));
  commit(w, '2030-01-04T00:00:00Z');
  const before = lookText(w), r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], says, logs(w));
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /L1 is not added/);
  assert.equal(lookText(w), before);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=last-look$/m);
});

const ASKED: Left = { id: 'L1', plan: '03', task: '', what: 'on a phone the total is out of sight', test: '', hand: '', screen: { lost: 'they do not see what they pay', change: 'the total stands on top', owner: '' } };
const DUTY: Left = { id: 'L2', plan: '04', task: '', what: 'plan 4 waits for a refusal', test: 'g2 of zero gives 0', hand: '' };
const keptDir = (w: World): string => path.join(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).toString().trim()), 'gsdt-plan');
for (const how of ['gone', 'others']) test(`gsdt-plan --last-look --add, and the kept plans are ${how}: nothing of the look is lost, it says what it could not do, and the question stays`, () => {
  const w = lastWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED, DUTY, { ...ASKED, id: 'L3', what: 'the name is cut' }], ''));
  commit(w, '2030-01-04T00:00:00Z');
  if (how === 'gone') rmSync(keptDir(w), { recursive: true });
  else for (const x of readdirSync(keptDir(w)).filter((y) => /plan\.json$/.test(y))) write(path.join(keptDir(w), x), '{}\n');
  const before = lookText(w), r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], [], logs(w));
  assert.equal(lookText(w), before, 'every entry stays');
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /L1[\s\S]*not added[\s\S]*--as-is/);
  assert.equal(r.together.length + r.calls.length, 0);
  assert.match(w.flow(), /^step=last-look$/m);
  // the owner's word to another one in the same breath is kept
  const q = w.run(['2', '--last-look', '--add', 'L1: yes, on top', '--as-is', 'L3: rare'], [], logs(w));
  assert.notEqual(q.rc, 0);
  assert.match(lookText(w), /^owner: as it is: "rare"$/m);
  assert.match(lookText(w), /^owner: not asked yet$/m);
  assert.match(lookText(w), /^## L2 — plan 04$/m);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=last-look$/m);
  // and "as it is" settles it, without the kept plans
  assert.equal(w.run(['2', '--last-look', '--as-is', 'L1: then so'], [], logs(w)).rc, 0);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: an entry that cannot be read, and no kept plans: the file is not written over, it says which one', () => {
  const w = lastWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [DUTY, { ...ASKED, screen: { ...ASKED.screen!, owner: 'as it is: "rare"' } }]).replace(/^test: .*$/m, ''));
  commit(w, '2030-01-04T00:00:00Z');
  rmSync(keptDir(w), { recursive: true });
  const before = lookText(w), r = w.run(['2', '--last-look'], [], logs(w));
  assert.notEqual(r.rc, 0);
  assert.equal(lookText(w), before);
  assert.match(r.err, /L2 cannot be read/);
});
for (const word of ['--as-is', '--add']) test(`gsdt-plan --last-look ${word}: what the look did not see stays written down`, () => {
  const { w, row } = screensWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED], 'not looked at'));
  commit(w, '2030-01-04T00:00:00Z');
  const r = w.run(['2', '--last-look', word, 'L1: on top'], word === '--add' ? [row('F360', { for: 'F360' })] : [], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^whole: not looked at$/m);
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
});

/** a phase in groups whose plans are these, reviewed and folded in: the last look is next */
const lookWorld = (ps: Any[]): World => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(), ...ps], AT());
  assert.equal(r.rc, 0, r.err + r.out + (r.calls.at(-1)?.stdin.slice(0, 1500) ?? ''));
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const q = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), { ...logs(w), ...AT() });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(w.flow(), /^step=last-look$/m);
  return w;
};
const waveIn = (w: World, k: number): number => Number(/^wave: (\d+)$/m.exec(text(w, `02-0${k}-PLAN.md`))?.[1]);
test('gsdt-plan --last-look: "built last" goes by the waves, not by the numbers: plan 4 waits for plan 5', () => {
  const four = partOf(4), p = four.out.plans[0], t = p.tasks[0];
  p.depends_on = ['5'];
  four.out.plans.push({ ...p, id: '5', title: 'Before part 4', depends_on: ['3'], links: [], tasks: [{ ...t, id: '5.1', name: 'Make h5', files: [{ path: 'app/h5.py', change: 'create', what: 'h5()' }, { path: 'tests/test_h5.py', change: 'create', what: 'the examples' }], read_first: ['app/g3.py'], test_first: 'test_h5 fails: h5() does not exist yet', action: 'Add h5(cents) to app/h5.py. It takes whole cents, rounds half up and never returns less than 0.', creates: ['h5(cents)'], proves: [], hard: [], checks: JSON.parse(JSON.stringify(t.checks).replaceAll('test_g4', 'test_h5')) }] });
  const w = lookWorld([partOf(1), partOf(2), partOf(3), four]);
  assert.ok(waveIn(w, 5) < waveIn(w, 4), 'the numbers and the build order differ');
  const o = { one: '4: gives 0', other: '5: refuses 0', change: '5' };
  const r = w.run(['2', '--last-look'], [lastLooks([still(o)], [[seam(o)]]), mended('F460', 5, 'h5 gives 0'), mended('F461', 5, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /last look L1/);
  assert.doesNotMatch(text(w, '02-05-PLAN.md'), /last look L1/);
});
test('gsdt-plan --last-look: two plans of one wave: the one with the must-have waits for the other one', () => {
  const four = partOf(4, {}, { read_first: ['app/g2.py'], action: 'Add g4(cents) to app/g4.py. It calls g2(cents) first. It takes whole cents, rounds half up and never returns less than 0.' });
  Object.assign(four.out.plans[0], { depends_on: ['2'], links: [{ from: 'app/g4.py', to: 'app/g2.py', via: 'cents' }] });
  const w = lookWorld([partOf(1), partOf(2), partOf(3), four]);
  assert.equal(waveIn(w, 3), waveIn(w, 4), 'side by side');
  const r = w.run(['2', '--last-look'], [lastLooks([still({ one: '3: gives 0', other: '4: refuses 0' })], [[seam({ one: '3: gives 0', other: '4: refuses 0' })]]), mended('F460', 4, 'g3 gives 0'), mended('F461', 4, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /^depends_on: \[[^\]]*"02-03"/m);
  assert.ok(waveIn(w, 4) > waveIn(w, 3));
  assert.match(w.flow(), /^step=execute$/m);
});

for (const [name, rows] of [['other words for it', (top: Any): Any[] => [{ ...top, now: 'The total stands on top, in bold' }]], ['taken back', (top: Any): Any[] => [{ ...top, now: '' }]]] as [string, (top: Any) => Any[]][]) test(`gsdt-plan --last-look: a mend that gives a change of the screens which the owner agreed ${name}: it is not taken, and their yes stays`, () => {
  const { w, top } = screensWorld(true), r = w.run(['2', '--last-look'], [{ readers: { together: [...two([seam({ change: '3', one: '3: below', other: '4: on top', what: 'the total' })]), looked('look-3', 0)] } }, { out: rev({ screen_changes: rows(top), answers: [{ finding: 'F360', real: true, how: 'said', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['the total is said'] }] }) }], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /changed an agreed screen that nobody asked for: it is not taken/);
  assert.match(text(w, '02-03-PLAN.md'), /The total stands on top/);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /in bold/);
  assert.match(w.flow(), /^step=execute$/m, 'the owner is not asked for the screens again');
});

test('gsdt-plan --last-look: killed between the look file and the commit: it is not taken for looked at; undone, the next run lands it and pays nobody', { skip: process.platform === 'win32' }, () => {
  const w = lastWorld(), kill = path.join(path.dirname(w.wt), 'kill.cjs');
  writeFileSync(kill, `const fs = require('node:fs'), write = fs.writeFileSync;
fs.writeFileSync = (f, ...a) => { write(f, ...a); if (/-LAST-LOOK\\.md$/.test(String(f))) process.kill(process.pid, 'SIGKILL'); };
require('node:module').syncBuiltinESMExports();
`);
  const r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], { ...logs(w), NODE_OPTIONS: `--require ${kill}` });
  assert.notEqual(r.rc, 0);
  assert.notEqual(clean(w), '', 'it was killed with the files written');
  assert.match(readdirSync(w.pd).join(), /02-LAST-LOOK\.md/);
  assert.doesNotMatch(w.flow(), /^step=execute$/m, 'nothing is built from files that no commit holds');
  sh(w.wt, 'git', ['checkout', '--', '.']);
  sh(w.wt, 'git', ['clean', '-fdq', '.planning']);
  assert.match(w.flow(), /^step=last-look$/m);
  const q = w.run(['2', '--last-look'], [], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.together.length + q.forgot.length + q.calls.length, 0, 'all of it was kept');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
});

test('a squeezed reader of all plans is asked once more, in a fresh session with the whole text', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1), looked('two', 0)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'once more');
  assert.equal(r.together[1].stdin, r.together[0].stdin, 'the whole text again');
  assert.doesNotMatch(JSON.stringify(r.together[1].args ?? r.together[1].argv), /resume/, 'a fresh session');
  assert.match(r.out + r.err, /the plans fit together/);
  assert.equal(r.record.together.unsure, '');
});

test('a reader of all plans that is squeezed twice: what it found counts, but the plans are not looked at, never "fit"', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1), looked('two', 2)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'not a third time');
  assert.doesNotMatch(r.out + r.err, /the plans fit together/);
  assert.match(r.out + r.err, /not looked at/);
  assert.equal(r.record.together.unsure, 'not looked at');
});

test('squeezed while it looks at the mend: a fresh reader gets the whole text, the findings and the answers', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [{ ...clash(), session: 'one', squeezed: 0 }, looked('one', 1), looked('two', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 3);
  assert.match(JSON.stringify(r.together[1].args ?? r.together[1].argv), /resume/);
  assert.doesNotMatch(JSON.stringify(r.together[2].args ?? r.together[2].argv), /resume/);
  for (const k of [1, 2, 3, 4]) assert.match(r.together[2].stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`));
  assert.match(r.together[2].stdin, /F460/);
  assert.match(r.together[2].stdin, /g2 gives 0/);
  assert.equal(r.record.together.unsure, '');
});

test('no log of the reader of all plans: it is said that nobody knows, and nothing stops', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', null)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 1);
  assert.match(r.out + r.err, /not known whether the reader held all plans to the end/);
  assert.equal(r.record.together.unsure, 'not known');
});

test('gsdt-plan --replan in groups: afterwards one reader compares all plans, and only the group it names is asked again', () => {
  const w = seamWorld();
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash()] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'the look, and the same reader once more at the mend');
  for (const k of [1, 2, 3, 4]) assert.match(r.together[0].stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`), `plan ${k} is there whole`);
  assert.match(r.together[0].stdin, /gives 0 for 0/);
  assert.match(r.together[0].stdin, /Changed in this replan: 02\./);
  assert.equal(r.calls.length, 3);
  assert.match(r.calls[2].stdin, /You plan group 4 only/);
  assert.match(r.calls[2].stdin, /F460[^\n]*plan 4 waits for a refusal/);
  assert.equal(r.last.length, 0, 'the reader that found it looks at the mend');
  assert.match(r.together[1].stdin, /g2 gives 0/);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(r.record.together.looks, 2);
  assert.deepEqual(r.record.together.open, []);
  assert.doesNotMatch(w.flow(), /^step=(review|replan|plan)$/m);
});

test('gsdt-plan --replan in groups: what the plans still say against each other after the mend stays open, and nothing is built', () => {
  const w = seamWorld();
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), clash({ what: 'plan 4 still waits' })] } }, mended('F460', 4, 'something else')], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(text(w, '02-04-PLAN.md'), /plan 4 still waits/);
  assert.match(w.flow(), /^step=replan$[\s\S]*plan 4 still waits/m);
});

test('gsdt-plan --replan in groups: no look when no plan changed, and a small remark changes nothing', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not said' });
  const no = { out: rev({ answers: [{ finding: 'F1', real: false, how: 'it stands in the action', task: '' }] }) };
  assert.equal(w.run(['2', '--replan'], [no], LATER).together.length, 0);
  const v = seamWorld(), r = v.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ kind: 'small' })] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2);
  assert.match(r.out, /small, not changed: plan 4 waits/);
});

test('gsdt-plan --replan in groups: a look that compared nothing or names no plan is asked once more, then the run fails and the groups are kept', () => {
  const w = seamWorld(), empty = { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [empty, clash({ change: '9' })] } }], LATER);
  assert.equal(r.rc, 1);
  assert.match(r.err, /kept: group 1, 2, 3, 4 of 4[\s\S]*nobody compared the plans/);
  const q = w.run(['2', '--replan'], [], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 0, 'only the look is done again');
  assert.equal(q.together.length, 1);
});

test('gsdt-plan --replan in groups: a look without a good answer is asked once more in a new session, not on top of the long text it was given', () => {
  const w = seamWorld(), blank = { session: 'together-1', cost: 0.1, out: { pairs: [{ name: '', made: ' ', used: '' }], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [blank] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'a pair with no words is nothing compared');
  assert.ok(!r.together[1].argv.includes('--resume'), 'the first answer was no good one');
  assert.match(r.together[1].stdin, /===== plan 04/);
});

test('gsdt-plan --replan in groups: a mend after the look at all plans is told to the later groups that use it', () => {
  const w = seamWorld();
  const again = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'it gives 1 for 0', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'gives 0 for 0', new: 'gives 1 for 0' }] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ change: '2' })] } }, again, mended('F351', 3, 'g3 takes 1 for 0')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 4);
  assert.match(r.calls[3].stdin, /You plan group 3 only/);
  assert.match(r.calls[3].stdin, /F351[^\n]*An earlier group changed something that task 03\.1/);
  assert.match(r.calls[3].stdin, /gives 1 for 0/);
  assert.match(r.together[1].stdin, /g3 takes 1 for 0/, 'and the reader sees that change too');
  assert.match(text(w, '02-03-PLAN.md'), /g3 takes 1 for 0/);
});

test('gsdt-plan --replan in groups: the mends of that look are kept when a later step fails: the next run pays for none of them again', () => {
  const w = seamWorld(), empty = { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), empty, empty] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  const q = w.run(['2', '--replan'], [], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 0, 'no planner is asked');
  assert.equal(q.together.length, 1, 'only the look at the mend');
  assert.ok(!q.together[0].argv.includes('--resume'));
  assert.match(q.together[0].stdin, /===== plan 04[\s\S]*F460: [^\n]*plan 4 waits for a refusal[^\n]*\n {2}real, task 04\.1: g2 gives 0 is said[\s\S]*What changed:/, 'a new reader has seen no plan yet: it gets them');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

test('gsdt-plan --replan in groups: with several readers each looks again only at the findings about plans that it holds', () => {
  const whole = roomForTwo(), part = { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole };
  const heard = (r: Any, from: number): Any[] => r.together.slice(from).map((c: Any) => c.stdin.includes('plan 4 waits for a refusal'));
  const holds = (c: Any): boolean => /^===== plan 02/m.test(c.stdin) && /^===== plan 04/m.test(c.stdin);
  const w = seamWorld(), dry = seamWorld().run(['2', '--replan'], [SHAPED, FITS], part), k = dry.together.length, at = dry.together.findIndex(holds);
  assert.ok(k > 1 && at >= 0);
  const good = { session: 'together-x', cost: 0.1, out: { pairs: clash().out.pairs, findings: [] } };
  const looks = Array.from({ length: k }, (_x, i) => (i === at ? { ...clash(), session: `together-${i}` } : { ...good, session: `together-${i}` }));
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: looks } }, mended('F460', 4, 'g2 gives 0')], part);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(heard(r, k), looks.map((_x, i) => i === at), 'the reader that found it, no other');
  assert.ok(r.together.slice(k).every((c: Any) => /g2 gives 0/.test(c.stdin)), 'what changed goes to each');
  // the sessions are gone: new readers get the plans again, and those that hold both plans get the finding
  const v = seamWorld(), empty = { session: 'x', cost: 0.1, out: { pairs: [], findings: [] } };
  assert.equal(v.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [...looks, empty, empty] } }, mended('F460', 4, 'g2 gives 0')], part).rc, 1);
  const q = v.run(['2', '--replan'], [], part);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(heard(q, 0), q.together.map(holds));
});

test('gsdt-plan --replan in groups: a finding about three plans, which no new reader holds together, is still looked at', () => {
  const whole = roomForTwo(), part = { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole };
  const w = seamWorld(), empty = { session: 'x', cost: 0.1, out: { pairs: [], findings: [] } }, k = 6, looks = Array.from({ length: k }, (_x, i) => (i === 0 ? { ...clash({ one: '1: a', other: '2: b' }), session: 't-0' } : { session: `t-${i}`, cost: 0.1, out: { pairs: clash().out.pairs, findings: [] } }));
  assert.equal(w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [...looks, empty, empty] } }, mended('F460', 4, 'g2 gives 0')], part).rc, 1);
  const q = w.run(['2', '--replan'], [], part);
  assert.equal(q.rc, 0, q.err + q.out);
  const its = q.together.filter((c: Any) => c.stdin.includes('plan 4 waits for a refusal'));
  assert.ok(its.length > 0, 'somebody gets it');
  for (const c of its) assert.match(c.stdin, /^===== plan 04/m, 'with the plan that was changed for it');
});

test('gsdt-plan --replan in groups: when the groups do not fit after those mends, the next run looks again from the plans before them', () => {
  const w = wide(), last = { ...clash(), remove: 'notes.txt', out: { pairs: clash().out.pairs, findings: [] } };
  write(path.join(w.wt, 'notes.txt'), 'one\n');
  const p = w.run(['2', '--groups'], [split4(), partOf(1, { risks: [{ ...partOf(1).out.risks[0], where: 'notes.txt:1' }] }), partOf(2), partOf(3), partOf(4)]);
  assert.equal(p.rc, 0, p.err + p.out);
  rmSync(path.join(w.wt, 'notes.txt'));
  reviewIt(w, { ...allGood, 'group 2': '- **HIGH**: zero is not said' });
  write(path.join(w.wt, 'notes.txt'), 'one\n'); // not in git: when it goes, it is gone for the checks too
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), last] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  assert.match(r.err, /the groups do not fit together:[\s\S]*no file notes\.txt/);
  write(path.join(w.wt, 'notes.txt'), 'one\n');
  const q = w.run(['2', '--replan'], [{ readers: { together: [clash()] } }, mended('F460', 4, 'another mend')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual([q.calls.length, q.together.length], [1, 2], 'the groups are kept, the look and its mend are done again');
  assert.match(text(w, '02-04-PLAN.md'), /another mend/);
  assert.doesNotMatch(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

test('gsdt-plan --replan in groups: plans that are too long for one reader go to several, and each two plans are in one of them', () => {
  const w = seamWorld(), whole = roomForTwo();
  const r = w.run(['2', '--replan'], [SHAPED, FITS], { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.ok(r.together.length > 1);
  const has = r.together.map((c: Any) => [...c.stdin.matchAll(/^===== plan (\d+)/gm)].map((m: Any) => m[1]));
  for (const x of ['01', '02', '03', '04']) for (const y of ['01', '02', '03', '04']) assert.ok(has.some((h: string[]) => h.includes(x) && h.includes(y)), `${x} beside ${y}`);
  assert.match(r.together[0].stdin, /not all plans of the phase/);
  const v = seamWorld(), q = v.run(['2', '--replan'], [SHAPED, FITS], { ...LATER, GSDT_PLAN_TOGETHER_CHARS: '300' });
  assert.equal(q.rc, 1);
  assert.match(q.err, /plan 0\d is too long to stand beside another one/);
  assert.equal(q.together.length, 0, 'nothing is read in part and called read');
});

test('goneNames: a name that no plan makes any more, not an entry that only got other words', () => {
  const makes = (...creates: string[]): PlanData => good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', creates })] })] });
  const was = makes('src/trip.ts: isOlder, again() of tripScreen, the Map of last presses by person', 'ownLostPress', 'listTrips(...).today', 'src/api.ts: CostInput, tripApi.addCost, address #money-<n>', 'lib/a.dart: class Trip', 'old_sum(cents)', 'notes', 'words: the texts', 'g2(cents)');
  const now = makes('src/trip.ts: isOlder, again() of tripScreen, the Map of presses whose end is not known', 'listTrips(db)', 'src/api.ts: CostInput and addCost of tripApi', 'class Trip');
  assert.deepEqual(goneNames(was, now), ['ownLostPress', 'old_sum', 'g2'], 'no loose words: today, money, notes, words');
  assert.deepEqual(goneNames(was, was), []);
  assert.deepEqual(goneNames(makes('the type of cost', 'a new const for it', 'the class the page has', 'if(x) it waits', 'a function that (on a day) sums', 'def add_cost', 'function sum(a)'), makes('x')), ['add_cost', 'sum'], 'words of prose are no names');
});

test('goneHits: where a plan still names it, once for each plan, as a whole word', () => {
  const d = good({ plans: [
    plan({ id: '1', truths: ['nothing of it'], tasks: [task({ id: '1.1', action: 'It calls fold_sum(cents) and old_sums.' })] }),
    plan({ id: '2', tasks: [task({ id: '2.1', action: 'First this. Then it asks old_sum(cents) once.', done: ['old_sum is asked'] }), task({ id: '2.2', action: 'old_sum again' })] }),
    plan({ id: '3', tasks: [task({ id: '3.1' })] }),
  ], risks: [{ ...good().risks[0]!, id: 'R9', task: '3.1', finding: 'old_sum rounds down' }] });
  const hits = goneHits(['old_sum'], d);
  assert.deepEqual(hits.map((h) => [h.id, h.name, h.plan, h.at]), [['G1', 'old_sum', '2', 'task 2.1, action'], ['G2', 'old_sum', '3', 'risk R9']]);
  assert.match(hits[0]!.words, /Then it asks old_sum\(cents\) once\./);
  assert.equal(hits[0]!.more, 2);
});

test('goneHits: a name with its owner is found without it too, a plain word only where it is called', () => {
  const at = (action: string): number => goneHits(['tripApi.addCost', 'Trip.total'], good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', action })] })], risks: [] })).length;
  assert.deepEqual(['It calls addCost(x).', 'It calls tripApi.addCost.', 'It shows the total.', 'It asks total() once.', 'It reads Trip.total.', 'addCosts'].map(at), [1, 1, 0, 1, 1, 0]);
});

test('plansTogether: too long for one reader with everything, so one reader gets it without the proofs and tests', () => {
  const d = good({ plans: ['1', '2', '3'].map((id) => plan({ id, depends_on: [], tasks: [task({ id: `${id}.1`, proves: [{ ids: ['EX-1'], how: 'P'.repeat(900) } as Any], action: `Makes g${id}(cents).` })] })) });
  const all = (plansTogether(d, () => 1, 1e9) as Any)[0].text as string;
  assert.match(all, /PPP/);
  const short = plansTogether(d, () => 1, all.length - 1) as Any;
  assert.equal(short.length, 1);
  assert.doesNotMatch(short[0].text, /PPP|^(proves|hard|checks|test_first|done):/m);
  assert.match(short[0].text, /left out here/);
  for (const x of [/^action: Makes g2/m, /^creates: /m, /^files: /m, /^truths: /m]) assert.match(short[0].text, x);
});

// plan 3 names g2, and after the replan plan 2 makes g2_zero in its place
const RENAMED: Any = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'another name', task: '2.1' }], changes: [{ task: '2.1', edits: [], creates: ['g2_zero(cents)'], drop: [{ field: 'creates', name: 'g2(cents)' }] }] }) };
const NOTHING = { pairs: clash().out.pairs, findings: [] };

test('gsdt-plan --replan in groups: a name that no plan makes any more is looked for by code, and the reader answers each place', () => {
  const w = seamWorld(), gone = (o: Any): Any => ({ session: 'together-1', cost: 0.1, out: { ...NOTHING, gone: [{ id: 'G1', fault: false, why: 'its own old word' }, { id: 'G2', fault: false, why: 'plan 2 says the new name', ...o }] } });
  const r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [{ session: 'together-1', cost: 0.1, out: { ...NOTHING, gone: [{ id: 'G1', fault: false, why: 'its own old word' }] } }, gone({})] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.together[0].stdin, /^- G2: g2 is made by no plan any more; plan 03 names it at task 03\.1, action: "[^\n]*calls g2\(cents\) first/m);
  assert.equal(r.together.length, 2, 'it left G2 out and is asked once more');
  assert.ok(r.together[1].argv.includes('--resume'));
  assert.match(r.together[1].stdin, /You left out G2\.[\s\S]*G2: g2 is made by no plan/);
  assert.doesNotMatch(r.together[1].stdin, /G1/);
  assert.doesNotMatch(r.together[1].stdin, /===== plan/, 'in its own session: the plans are there');
  // a fault goes to the group of that plan, like any other clash
  const v = seamWorld(), q = v.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [gone({ fault: true, why: 'g3 calls what is not there' })] } }, mended('F360', 3, 'g3 calls g2_zero')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.calls.at(-1).stdin, /F360[^\n]*plan 03 names g2, which no plan makes any more[^\n]*g3 calls what is not there/);
  assert.match(text(v, '02-03-PLAN.md'), /g3 calls g2_zero/);
});

test('gsdt-plan --replan in groups: what a bad answer says of such a place does not count', () => {
  const said = [{ id: 'G1', fault: false, why: 'x' }, { id: 'G2', fault: false, why: 'x' }];
  const w = seamWorld(), r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [
    { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [], gone: said } }, { session: 'together-2', cost: 0.1, out: { ...NOTHING, gone: [] } },
  ] } }], LATER);
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /did not say whether G1, G2/);
});

test('gsdt-plan --replan in groups: a name that the mend after that look took away is looked for too', () => {
  const w = seamWorld(), lost: Any = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'another name', task: '2.1' }], changes: [{ task: '2.1', edits: [], creates: ['g2_zero(cents)'], drop: [{ field: 'creates', name: 'g2(cents)' }] }] }) };
  const end = { session: 'together-1', cost: 0.2, out: { ...NOTHING, gone: [{ id: 'G101', fault: false, why: 'its own old word' }, { id: 'G102', fault: true, why: 'g3 calls what is not there' }] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ change: '2' }), end] } }, lost, { out: rev({ answers: [{ finding: 'F351', real: false, how: 'g3 still gets its cents from it', task: '' }] }) }], LATER);
  assert.match(r.together[1].stdin, /^- G102: g2 is made by no plan any more; plan 03/m);
  assert.ok(r.together[1].argv.includes('--resume'));
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.err, /plan 03 names g2, which no plan makes any more/);
});

test('gsdt-plan --replan in groups: a reader that leaves such a place out twice did not look', () => {
  const none = { session: 'together-1', cost: 0.1, out: NOTHING };
  const w = seamWorld(), r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [none, none, none, none] } }], LATER);
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /not known whether they fit[^\n]*G1/);
});

test('planNamed: the plan that a finding says to change, only where it is surely one', () => {
  for (const [said, id] of [['4', 4], ['04', 4], ['plan 04', 4], ['04 (task 4.2)', 4], ['plan 4, task 4.1', 4], ['task 4.1', 4], ['02-04-PLAN.md', 4], ['.planning/phases/02-discounts/02-04-PLAN.md', 4], ['Plan 4 (group 3), risk R316, D-18', 4],
    ['4 or 5', 0], ['plans 4 and 5', 0], ['plan 4, task 5.1', 0], ['the later one', 0], ['', 0]] as const) assert.equal(planNamed(said), id, said);
});

test('the question to a later group says every change that this group uses, however long it is, and names the others', () => {
  const w = seamWorld(), creates = ['g2(cents)', ...Array.from({ length: 60 }, (_x, i) => `case_${i}(cents), ${'a long word about it '.repeat(9)}`)];
  const big = { out: rev({ answers: SHAPED.out.answers, changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }], creates, done: ['a new last line'] }] }) };
  const r = w.run(['2', '--replan'], [big, FITS], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /case_59\(cents\)/);
  assert.doesNotMatch(r.calls[1].stdin, /a new last line/, 'its proofs, tests and done lines are not for this group');
});

test('gsdt-plan --replan in groups: the readers of a later group are shown the earlier plans as this run left them, in files, and nothing is cut', () => {
  const w = seamWorld(), three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'g3 takes 0', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['g3 takes 0'] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, three], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const c = r.readers.promises.at(-1);
  assert.match(c.system, /F350: \(from the program\) An earlier group changed something that task 03\.1/);
  const file = /^- (\S+02-02-PLAN\.md)$/m.exec(c.system)?.[1] ?? '';
  assert.ok(path.isAbsolute(file) && !file.startsWith(w.wt), `not the old one in the repo: ${file}`);
  assert.doesNotMatch(c.system, /the rest is left out here/);
  assert.match(c.system, /What changed there, in what it builds:/, 'what changed is said, not only where it stands now');
  assert.match(c.system, /^  - It takes whole cents, rounds half up and never returns less than 0\.$/m, 'the old words');
  assert.match(c.system, /^  \+ It takes whole cents, rounds half up and gives 0 for 0\.$/m, 'the new words');
  // the user's own settings may let nobody read outside the project
  for (const x of [r.readers.rules, r.readers.promises, r.readers.tests].map((l: Any) => l.at(-1))) assert.equal(x.argv[x.argv.indexOf('--add-dir') + 1], path.dirname(file));
  assert.ok(!existsSync(file), 'gone after the run');
});

for (const [how, bad] of [
  ['says that it could not open', { out: { rules: [{ rule: 'r', plan: 'p', gap: '' }], findings: [], unread: ['HERE/02-02-PLAN.md'] } }],
  ['was refused', { denied: true, out: { rules: [], findings: [], unread: [] } }],
] as [string, Any][]) test(`gsdt-plan --replan in groups: a reader that ${how} a file of the run did not look`, () => {
  const w = seamWorld(), three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'g3 takes 0', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['g3 takes 0'] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, three, { readers: { rules: [bad, bad] } }], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  assert.match(r.err, /the reader "rules" gave no usable answer[^\n]*could not open/);
});

test('changedFor: what earlier groups changed, for a group that uses one of them', () => {
  const t = (id: string, name: string, action: string, o: Any = {}): Any => task({ id, files: [{ path: `app/${name}.py`, change: 'create', what: name }], read_first: [], action, creates: [`${name}(cents)`], proves: [], ...o });
  const d = (...tasks: Any[]): PlanData => good({ plans: [plan({ id: '1', links: [], tasks })], risks: [], threats: [] });
  const was = d(t('1.1', 'round_up', 'Rounds up.'), t('1.2', 'make_mail', 'Makes a mail.'), t('1.3', 'old_sum', 'Sums.')), now = d(t('1.1', 'round_up', 'Rounds down.'), t('1.2', 'make_mail', 'Makes two mails.'));
  const mine = (action: string): PlanData => good({ plans: [plan({ id: '2', depends_on: [], links: [], tasks: [t('2.1', 'pay', action)] })], risks: [], threats: [] });
  const a = changedFor(was, now, mine('Calls round_up(cents) once.'));
  assert.match(a, /Rounds down\./);
  assert.doesNotMatch(a, /two mails/);
  assert.match(a, /Also changed, but no task of this group names what they make/);
  // one line for each: what it made and uses, before and now
  const more = d(t('1.1', 'round_up', 'Rounds down.'), t('1.2', 'make_mail', 'Makes two mails.', { creates: ['make_mail(cents, to)'] }));
  more.plans[0]!.links = [{ from: 'app/make_mail.py', to: 'app/post.py', via: 'send(mail)' }];
  const c = changedFor(was, more, mine('Calls round_up(cents) once.'));
  assert.match(c, /^- 1\.2: made make_mail\(cents\), now make_mail\(cents, to\); used nothing named, now app\/post\.py \(send\(mail\)\)$/m);
  assert.match(c, /^- 1\.3: made old_sum\(cents\), now gone$/m);
  assert.match(a, /^- 1\.2: makes make_mail\(cents\) as before; uses nothing named as before$/m);
  // a whole plan went away: what it made counts for the group that uses it
  const gone = { ...was, plans: [...was.plans, plan({ id: '3', title: 'Mails', depends_on: [], links: [], tasks: [t('3.1', 'send_mail', 'Sends a mail.')] })] };
  const b = changedFor(gone, was, mine('Calls send_mail(cents) once.'));
  assert.doesNotMatch(b, /names what they make/);
  assert.match(b, /Task 3\.1 went away:\n[^\n]*send_mail\(cents\)/);
  assert.match(changedFor(was, now, mine('Calls old_sum(cents) once.')), /^(?![\s\S]*names what they make:[^\n]*1\.3)[\s\S]*1\.3/, 'a task that went away and is used is said');
});

test('madeWhere: an entry with its file in front is known by what it makes, not by the ending of the file', () => {
  const gs = [grp(1, ['A'], { creates: ['lib/a.dart: class A'] }), grp(2, ['B'], { creates: ['lib/trip.dart: class Trip', 'app/moves.py: move_trip(db)', 'src/trips/page.ts'] })];
  const makes = (...creates: string[]): PlanData => good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', creates })] })] });
  const more = (...creates: string[]): string[] => madeWhere(gs, [makes(...creates), null])[0]!.creates.slice(1);
  assert.deepEqual(more('lib/a.dart: class A', 'lib/b.dart: takes days', 'app/x.py: other(db)', 'GET /trips (a list)', 'src/new.ts (new)', 'trips(db)'), []);
  assert.deepEqual(more('app/x.py: move_trip(db, id)', 'lib/models.dart: class Trip'), ['app/x.py: move_trip(db, id) (made here; the split had it in group 2)', 'lib/models.dart: class Trip (made here; the split had it in group 2)']);
});

test('madeWhere: the groups file says what an earlier group really makes', () => {
  const gs = [grp(1, ['A']), grp(2, ['B'], { creates: ['app/trips.py: list_trips(db)'] }), grp(3, ['C'], { creates: ['app/trips.py: change_trip(db, id, body) and move_trip(db)'] })];
  const makes = (k: number, ...creates: string[]): PlanData => good({ plans: [plan({ id: String(k), tasks: [task({ id: `${k}.1`, creates })] })] });
  const now = madeWhere(gs, [makes(1, 'g1(cents)'), makes(2, 'list_trips(db)', 'change_trip(db, id, name)', 'helper()'), makes(3, 'change_trip: takes days', 'move_trip(db)')]);
  assert.deepEqual(now[1]!.creates, ['app/trips.py: list_trips(db)', 'change_trip(db, id, name) (made here; the split had it in group 3)']);
  assert.deepEqual([now[0], now[2]], [gs[0], gs[2]]);
  assert.deepEqual(madeWhere(now, [makes(1), makes(2, 'change_trip(db, id, name)'), null]), now, 'a second time it adds nothing');
});

// ── bigger groups: the trial of 30 December 2026 (docs/plan-big-phases.md) ──

const ALL_IDS = [...FIRST, ...EXAMPLES];
/** the 100 promises in two groups, the first with `n` of them */
const twoOf = (n: number): Any[] => [grp(1, ALL_IDS.slice(0, n)), grp(2, ALL_IDS.slice(n))];
/** the plan of group k that proves these ids */
const partFor = (k: number, ids: string[]): Any => partOf(k, {}, { proves: [{ ids, by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
const splitTurns = (r: Any): Any[] => r.record.runs.filter((x: Any) => x.role === 'groups');

test('bigger groups: the question asks for 50 to 70 ids and as few groups as that allows; the numbers hold at their edges', () => {
  const q = groupsPrompt({ n: '2', title: 'Discounts', read: ['a.md'], roadmap: 'r', items: [{ id: 'EX-1', text: 'x' }] as Any, pages: [], files: 'f' });
  assert.match(q, /About 50 to 70 ids in a group, and as few groups as that allows/);
  assert.match(q, /never more than 80/);
  assert.doesNotMatch(q, /25 to 60/);
  assert.deepEqual(bigGroups([grp(1, ALL_IDS.slice(0, 80)), grp(2, ALL_IDS.slice(80))]), []);
  assert.equal(bigGroups(twoOf(81)).length, 1);
  assert.match(bigGroups(twoOf(81))[0]!, /^group 1 has 81 ids, 80 is the most/);
  assert.deepEqual([null, 0, 40, 41, 80].map(findingsMost), [6, 6, 6, 10, 10], 'null = a phase planned in one run: as before');
  assert.deepEqual(([[null, 0], [50, 0], [51, 0], [51, 5], [51, 45], [null, 45]] as const).map(([ids, said]) => firstMinutes(ids, said)), [20, 20, 30, 5, 45, 45], 'what --timeout says goes before');
});

test('bigger groups: a group over 80 ids goes back once, and the new split is taken', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(90)), split4(twoOf(50)), partFor(1, ALL_IDS.slice(0, 50)), partFor(2, ALL_IDS.slice(50))]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(splitTurns(r).length, 2);
  assert.match(r.calls[1].stdin, /group 1 has 90 ids, 80 is the most/);
  assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [50, 50]);
  assert.doesNotMatch(r.out, /ids, 80 is the most/);
});

test('bigger groups: still over 80 after that one question, or no usable answer to it: it goes on with the better split and a warning', () => {
  const broken = split4([grp(1, ALL_IDS.slice(0, 40)), grp(2, ALL_IDS.slice(41))]); // one id is in no group
  const cases: [string, Any[], number, number][] = [
    ['the same again', [split4(twoOf(90)), split4(twoOf(90))], 2, 90],
    ['a little better', [split4(twoOf(95)), split4(twoOf(85))], 2, 85],
    ['worse', [split4(twoOf(85)), split4(twoOf(95))], 2, 85],
    ['no answer', [split4(twoOf(90)), { raw: 'cut' }], 2, 90],
    ['faults that stay', [split4(twoOf(90)), broken, broken, broken], 4, 90],
  ];
  for (const [name, turns, asks, n] of cases) {
    const w = wide(), r = w.run(['2', '--groups'], [...turns, partFor(1, ALL_IDS.slice(0, n)), partFor(2, ALL_IDS.slice(n))]);
    assert.equal(r.rc, 0, `${name}: ${r.err}${r.out}`);
    assert.equal(splitTurns(r).length, asks, name);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [n, 100 - n], name);
    assert.match(r.out, new RegExp(`⚠ group 1 has ${n} ids, 80 is the most`), name);
  }
});

test('bigger groups: a fault and a group too big at once are asked together, and the size is not asked again', () => {
  const odd = split4([grp(1, ALL_IDS.slice(0, 90)), grp(2, ALL_IDS.slice(91))]);
  const w = wide(), r = w.run(['2', '--groups'], [odd, split4(twoOf(90)), partFor(1, ALL_IDS.slice(0, 90)), partFor(2, ALL_IDS.slice(90))]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(splitTurns(r).length, 2);
  assert.match(r.calls[1].stdin, /is in no group[\s\S]*group 1 has 90 ids|group 1 has 90 ids[\s\S]*is in no group/);
  assert.match(r.out, /⚠ group 1 has 90 ids/);
});

test('bigger groups: a phase that is split already keeps its groups, small or big', () => {
  for (const gs of [FOUR, twoOf(90)]) {
    const w = wide();
    write(path.join(w.pd, '02-GROUPS.md'), renderGroups('02', 'Discounts', gs));
    sh(w.wt, 'git', ['add', '-A']);
    sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'the split']);
    const r = w.run(['2'], gs.map((g) => partFor(g.nr, g.ids)));
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(splitTurns(r).length, 0);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids), gs.map((g) => g.ids));
    assert.equal(/⚠ group 1 has 90 ids/.test(r.out), gs.length === 2, 'the owner hears of a big one');
  }
});

test('bigger groups: a reader of a group over 40 ids may name 10; one that names all it may is told to the owner and kept in the record', () => {
  const many = (k: number): Any => ({ session: 'tests-1', cost: 0.1, out: { proofs: [{ proof: 'x' }], findings: Array.from({ length: k }, (_x, i) => ({ what: `gap ${i}`, where: 'app/prices.py:1', severity: 'low', fix: 'test it' })) } });
  const answers = (from: number, k: number): Any[] => Array.from({ length: k }, (_x, i) => ({ finding: `F${from + i}`, real: false, how: 'the code does it already', task: '' }));
  const run = (n: number, found1: number): Any => {
    const w = wide(), one = partFor(1, ALL_IDS.slice(0, n));
    const again = { ...one, out: { ...one.out, answers: answers(1, Math.min(found1, findingsMost(n))) } };
    return w.run(['2', '--groups'], [split4(twoOf(n)), one, again, partFor(2, ALL_IDS.slice(n)), { readers: { tests: [many(found1)] } }]);
  };
  const full = run(60, 12);
  assert.equal(full.rc, 0, full.err + full.out);
  for (const k of KINDS) assert.match(full.readers[k][0].stdin, /at most 10\b/);
  assert.equal(full.record.critic.length, 10, 'ten are kept');
  assert.match(full.out, /the reader of tests named 10 finding\(s\), all that it may: there may be more/);
  assert.match(full.out.slice(full.out.indexOf('Group 2 of 2')), /⚠ group 1, tests[^\n]*there may be more/, 'said again at the end');
  assert.deepEqual(full.record.at_the_limit, [{ group: 1, reader: 'tests', look: 1, named: 10 }]);
  const room = run(60, 9);
  assert.equal(room.rc, 0, room.err + room.out);
  assert.doesNotMatch(room.out, /there may be more/);
  assert.deepEqual(room.record.at_the_limit, []);
  // a small group, and a phase planned in one run: 6, as before
  assert.match(run(40, 1).readers.tests[0].stdin, /at most 6\b/);
});

test('bigger groups: the first turn of a group over 50 ids gets 30 minutes; all else, and what --timeout says, stays', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(51)), partFor(1, ALL_IDS.slice(0, 51)), partFor(2, ALL_IDS.slice(51))]);
  assert.equal(r.rc, 0, r.err + r.out);
  const most = (x: Any): number[] => x.record.runs.filter((y: Any) => y.role === 'planner').map((y: Any) => y.minutes_most);
  assert.deepEqual(most(r), [30, 20]);
  assert.deepEqual([...new Set(r.record.runs.filter((x: Any) => x.role !== 'planner').map((x: Any) => x.minutes_most))], [20]);
  const v = wide(), q = v.run(['2', '--groups', '--timeout', '7'], [split4(twoOf(51)), partFor(1, ALL_IDS.slice(0, 51)), partFor(2, ALL_IDS.slice(51))]);
  assert.deepEqual(most(q), [7, 7]);
});

test('bigger groups: nobody answered the question about the size (out of time, a usage limit): it stops, saves no split, and the next run asks again', () => {
  for (const [name, turn, extra] of [
    ['out of time', { sleep: 60_000 }, ['--timeout', '0.05']],
    ['a usage limit', { raw: "Claude usage limit reached. Your limit will reset at 7pm.", code: 1 }, []],
  ] as [string, Any, string[]][]) {
    const w = wide(), r = w.run(['2', '--groups', ...extra], [split4(twoOf(90)), turn]);
    assert.equal(r.rc, 1, `${name}: ${r.out}`);
    assert.match(r.err, /no plan for phase 2/, name);
    assert.match(r.err, /group 1 has 90 ids[\s\S]*run gsdt-plan 2 --groups again/, name);
    assert.equal(existsSync(path.join(w.pd, '02-GROUPS.md')), false, name);
    assert.equal(clean(w), '', name);
    const q = w.run(['2', '--groups'], [split4(twoOf(50)), partFor(1, ALL_IDS.slice(0, 50)), partFor(2, ALL_IDS.slice(50))]);
    assert.equal(q.rc, 0, `${name}: ${q.err}${q.out}`);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [50, 50], name);
  }
});

test('bigger groups: a run that goes on where another one stopped still names the readers at their limit of the groups that are kept', () => {
  const w = wide(), one = partFor(1, ALL_IDS.slice(0, 50)), bad = partOf(2, {}, { done: [] });
  const six = { session: 'tests-1', cost: 0.1, out: { proofs: [{ proof: 'x' }], findings: Array.from({ length: 10 }, (_x, i) => ({ what: `gap ${i}`, where: 'app/prices.py:1', severity: 'low', fix: 'test it' })) } };
  const again = { ...one, out: { ...one.out, answers: six.out.findings.map((_x, i) => ({ finding: `F${i + 1}`, real: false, how: 'the code does it already', task: '' })) } };
  const r = w.run(['2', '--groups'], [split4(twoOf(50)), one, again, bad, bad, bad, { readers: { tests: [six] } }]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /kept: group 1 of 2/);
  const q = w.run(['2'], [partFor(2, ALL_IDS.slice(50))]);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.record.at_the_limit, [{ group: 1, reader: 'tests', look: 1, named: 10 }]);
  assert.match(q.out, /⚠ group 1, tests[^\n]*there may be more/);
});

test('bigger groups: a replan names a group over 80 too', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(90)), split4(twoOf(90)), partFor(1, ALL_IDS.slice(0, 90)), partFor(2, ALL_IDS.slice(90))]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1, round 1 of 2': '- **HIGH**: zero is not tested', 'group 1, round 2 of 2': none, 'group 2': none, seams: none });
  const q = w.run(['2', '--replan'], [notMine('F1')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.out, /⚠ group 1 has 90 ids, 80 is the most/);
});

// ── a new change of the agreed screens that nobody asked for (left as the screens say) ──

/** a finding of a reader that is not serious */
const mild = (reader: string, what: string, severity = 'medium'): Any => { const f = found(reader, what); f.out.findings[0].severity = severity; return f; };
/** an answer to readers that changes a screen, and the one after it that takes the change back */
const newRow = (f: string, o: Any = {}): Any => ({ cost: 0.2, out: { ...smallFix({ assumptions: [], screen_changes: [change()], answers: [{ finding: f, real: true, how: 'Save waits now', task: '1.1' }], ...o }), tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['Save waits'] })] } });
const leftIt = (f: string): Any => ({ cost: 0.1, out: { ...smallFix({ assumptions: [], screen_changes: [change({ now: '' })], answers: [{ finding: f, real: false, how: 'left for the owner: two quick presses save twice', task: '' }] }), tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })] })] } });
const LEDGER_FILE = (w: World): string => { const f = path.join(w.pd, '02-PLAN-LEDGER.md'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };

test('gsdt-plan: a reader\'s mend that changes an agreed screen goes back once, and the hole is left for the owner', () => {
  const w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [mild('promises', 'two quick presses save twice')] } }, newRow('F1'), leftIt('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => /nobody asked for this change[\s\S]*The keyboard never waits/.test(c.stdin)).length, 1, 'once');
  assert.equal(r.readers.promises.filter((c: Any) => /two quick presses save twice[\s\S]*That hole stays as the agreed screens have it/.test(c.stdin)).length, 1, 'the reader who found it judges that it is left');
  assert.doesNotMatch(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second/);
  assert.match(LEDGER_FILE(w), /^- L1 \(plan 01\): two quick presses save twice — agreed: "The keyboard never waits"$/m);
  assert.doesNotMatch(LEDGER_FILE(w), /^- F\d+:/m, 'never the form of an open fault');
  assert.deepEqual(planOpen(w.pd, '02'), [], 'no open fault');
  assert.equal(clean(w), '');
});

test('gsdt-plan: a serious finding can never be left for the owner', () => {
  const w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [found('promises', 'a saved price is lost')] } }, newRow('F1'), leftIt('F1'), newRow('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => /F1[^\n]*cannot be left for the owner/.test(c.stdin)).length, 1);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*nobody asked for it/, 'it stays, and is marked');
});

/** agreed screens, a plan, and its review with one finding: a replan is next */
const reviewedScreens = (say = '- **MEDIUM**: two quick presses save twice'): World => {
  const w = agreedScreens();
  assert.equal(w.run(['2'], [{ out: agreedPlan() }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n${say}\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  return w;
};
const backTo = (r: Any): number => r.calls.filter((c: Any) => /nobody asked for (this|these) change/.test(c.stdin)).length;
const rowFor = (who: string, o: Any = {}): Any => newRow('F1', { screen_changes: [change({ for: who })], ...o });

test('gsdt-plan: a change of the screens that comes back stays, is marked for the owner, and is not asked about a third time', () => {
  const w = agreedScreens(), twice = newRow('F2');
  twice.out.tasks[0].done = ['Save waits, and the price is kept'];
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [mild('promises', 'two quick presses save twice'), found('promises', 'a price is still lost')] } }, newRow('F1'), newRow('F1'), twice]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(backTo(r), 1);
  assert.equal(r.calls.length, 4);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*\| nobody asked for it \|/);
  assert.equal(LEDGER_FILE(w), '', 'nothing is left: no list');
});

test('gsdt-plan --replan: what the owner or the foreman said yes to is never sent back; a finding without a word is', () => {
  for (const [flag, times] of [['--owner', 0], ['--foreman', 0], ['', 1]] as const) {
    const w = reviewedScreens();
    const r = w.run(['2', '--replan', ...(flag === '' ? [] : [flag, 'F1: yes, make it wait'])], [rowFor('F1'), ...(times === 1 ? [rowFor('')] : []), noFinding], LATER);
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(backTo(r), times, flag);
    assert.equal(/nobody asked for it/.test(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8')), times === 1, flag);
    assert.match(w.flow(), /^step=ui-agree$/m, 'the owner is asked about the change, as always');
  }
});

test('gsdt-plan --replan: a change that only says more is no new one', () => {
  const w = agreedScreens();
  assert.equal(w.run(['2'], [{ out: agreedPlan({ screen_changes: [change()] }) }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **MEDIUM**: also on a phone\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  const r = w.run(['2', '--replan'], [rowFor('', { screen_changes: [change({ now: 'Save does nothing for half a second after the message, also on a phone', for: '' })] }), noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(backTo(r), 0);
  assert.doesNotMatch(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /nobody asked/);
});

test('a hole that a replan leaves: the last reader looks at it, the build waits for nothing, the owner sees it and may have it added', () => {
  const w = reviewedScreens();
  const r = w.run(['2', '--replan'], [rowFor(''), leftIt('F1')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1, 'the plan is as it was, and a reader looks at the hole all the same');
  assert.match(r.last[0].stdin, /two quick presses save twice[\s\S]*That hole stays as the agreed screens have it/);
  assert.deepEqual(r.record.left_as_agreed.map((x: Any) => x.finding), ['F1']);
  assert.match(w.flow(), /^step=execute$/m, 'no stop for the list');
  assert.match(w.flow(), /^note=.*left as the agreed screens say: L1: two quick presses save twice.*needs no answer/m);
  // the words of the owner go the way of every no to a screen
  const ui = (...x: string[]): Any => { const u = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', ...x], { cwd: w.wt, encoding: 'utf8' }); return { rc: u.status ?? 1, words: u.stdout + u.stderr }; };
  assert.notEqual(ui('agree', '2', '--no', 'the owner: add L7').rc, 0, 'a number that is not on the list');
  const no = ui('agree', '2', '--no', 'the owner: add L1, please');
  assert.equal(no.rc, 0, no.words);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'no'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  const does = newRow('F201', { screen_changes: [change({ for: 'F201' })] });
  const again = w.run(['2', '--replan'], [does, noFinding], AFTER_NO);
  assert.equal(again.rc, 0, again.err + again.out);
  assert.match(again.calls[0].stdin, /F201[^\n]*add L1, please \[the program: L1 is a hole[^\n]*two quick presses save twice/);
  assert.doesNotMatch(LEDGER_FILE(w), /Owner[^\n]*the program/, 'never written as the owner\'s words');
  assert.equal(backTo(again), 0);
  assert.match(w.flow(), /^step=ui-agree$/m);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m, 'it is in the plan now');
});

test('a hole that its reader calls serious is no hole for the list: it is mended, or stays an open fault', () => {
  const w = reviewedScreens();
  const wrong = lastSays('open', 'F1: the second save takes the first one away');
  const r = w.run(['2', '--replan'], [rowFor(''), leftIt('F1'), rowFor('', { answers: [{ finding: 'F2', real: true, how: 'Save waits', task: '1.1' }] }), { readers: { last: [wrong] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*nobody asked for it/);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m);
  const v = reviewedScreens(), mended = uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['a save is kept'] });
  const s = v.run(['2', '--replan'], [rowFor(''), leftIt('F1'), { out: { ...smallFix({ answers: [{ finding: 'F2', real: true, how: 'it is kept', task: '1.1' }] }), tasks: [mended] } }, { readers: { last: [wrong, wrong] } }], LATER);
  assert.equal(s.rc, 3, s.err + s.out);
  assert.equal(planOpen(v.pd, '02').length, 1, 'it holds up the build');
  assert.doesNotMatch(LEDGER_FILE(v), /^- L1/m);
});

test('gsdt-plan: a reader who calls a left hole serious is not waved away by the planner: a fresh reader decides', () => {
  const w = agreedScreens(), no: Any = { cost: 0.1, out: smallFix({ assumptions: [], answers: [{ finding: 'F2', real: false, how: 'the second save is the same one', task: '' }] }) };
  const says = (...last: Any[]): Any => ({ readers: { promises: [mild('promises', 'two quick presses save twice'), mild('promises', 'F1: the first save is lost by it')], last } });
  const r = w.run(['2'], [{ out: agreedPlan() }, says(), newRow('F1'), leftIt('F1'), no]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1, 'the plan is as it was, and the two do not agree');
  assert.match(r.last[0].stdin, /F1: two quick presses save twice[\s\S]*F2: F1: the first save is lost by it[\s\S]*not real: the second save is the same one/);
  assert.match(LEDGER_FILE(w), /^- L1 /m, 'the fresh reader finds nothing serious: it stays on the list');
  const v = agreedScreens(), again = { ...no, out: { ...no.out, answers: [{ ...no.out.answers[0], finding: 'F3' }] } };
  const s = v.run(['2'], [{ out: agreedPlan() }, says(lastSays('open', 'F1: the first save is lost'), lastSays('open', 'F1: the first save is lost')), newRow('F1'), leftIt('F1'), no, again]);
  assert.equal(s.rc, 0, s.err + s.out);
  assert.equal(planOpen(v.pd, '02').length, 1, 'an open fault holds up the build');
  assert.doesNotMatch(LEDGER_FILE(v), /^- L1 /m);
});

// ── a serious finding ends as mended, or refused by somebody who is not the planner ──

const refuses = (f: string, how = 'the agreed screens say otherwise', o: Any = {}): Any => ({ cost: 0.1, out: smallFix({ assumptions: [], answers: [{ finding: f, real: false, how, task: '' }], ...o }) });
const lastAgain = (f: string): Any[] => [lastSays('open', `${f} is still there`), lastSays('open', `${f} is still there`)];

test('a serious finding that the planner drops after the send-back is judged by a reader, also when the plan is as it was', () => {
  const back = leftIt('F1');
  back.out.answers[0].how = 'the agreed screens say otherwise';
  // of the review, in a replan: the reader says it stands, so it is an open fault
  const w = reviewedScreens('- **HIGH**: a saved price is lost'), r = w.run(['2', '--replan'], [rowFor(''), back, refuses('F2'), { readers: { last: lastAgain('F1') } }], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.last[0].stdin, /F1: a saved price is lost[\s\S]*not real: the agreed screens say otherwise/);
  assert.equal(planOpen(w.pd, '02').length, 1);
  // of a reader, in a first plan; and one that is refused at once, with no send-back at all
  for (const turns of [[newRow('F1'), back], [refuses('F1')]]) {
    const v = agreedScreens(), s = v.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [found('promises', 'a saved price is lost')] } }, ...turns]);
    assert.equal(s.rc, 0, s.err + s.out);
    assert.equal(s.last.length, 1);
    assert.match(s.last[0].stdin, /F1: a saved price is lost[\s\S]*not real: the agreed screens say otherwise/);
  }
});

test('a serious finding cannot ride on a small one that is left for the owner', () => {
  const both = found('promises', 'two quick presses save twice', 'a saved price is lost');
  both.out.findings[0].severity = 'low';
  const row = newRow('F1'), ride = leftIt('F1');
  row.out.answers.push({ finding: 'F2', real: true, how: 'Save waits now', task: '1.1' });
  ride.out.answers.push({ finding: 'F2', real: false, how: 'the same as F1: it is left for the owner as well', task: '' });
  const w = agreedScreens(), r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [both] } }, row, ride, refuses('F2', 'the price is written before it is shown')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls.at(-1).stdin, /finding F2 points to F1, which is left for the owner, and F2 cannot be/);
  assert.match(r.readers.promises[1].stdin, /F2: a saved price is lost[^\n]*\n\s+not real: the price is written before it is shown/, 'the reader who found it judges the refusal');
});

test('every hole that is left has its line, also when a change beside it is kept', () => {
  const w = agreedScreens(), two = mild('promises', 'two quick presses save twice'), other = { task: '1.1', was: 'The price stands alone', now: 'The old price stands beside it' };
  two.out.findings.push({ ...two.out.findings[0], what: 'the old price is shown as the new one' });
  const row = newRow('F1', { screen_changes: [change(), other], answers: ['F1', 'F2'].map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })) });
  const back = newRow('F1', { screen_changes: [change({ now: '' }), other], answers: [{ finding: 'F1', real: false, how: 'left for the owner: two quick presses save twice', task: '' }] });
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [two] } }, row, back]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(LEDGER_FILE(w), /^- L1 \(plan 01\): two quick presses save twice/m);
  assert.match(r.calls.at(-1).stdin, /its entry in screen_changes again with an empty now \(an empty list changes nothing\)/);
});

test('leftList: a mention hides no hole, "leave L1" does; built is gone; no number comes twice', () => {
  const row = change(), hole = (how: string, was = row.was): Any => ({ finding: 'F1', how, rows: [{ ...row, was }] });
  const one = leftList('', '02', [hole('it saves twice'), hole('no word', 'No word is shown')], [], [], true), lines = (t: string): string[] => t.split('\n').filter((l) => l.startsWith('- L'));
  assert.equal(lines(one).length, 2);
  assert.deepEqual(lines(leftList(one, '02', [], [], ['F3: yes, but L1 can wait; do not leave L2'], true)), lines(one), 'a mere mention');
  assert.deepEqual(lines(leftList(one, '02', [], [row], [], true)), lines(one), 'another plan changes the same sentence, and nobody named it');
  assert.match(leftList(one, '02', [], [], ['leave L1'], true), /^- L1 .* — the owner said: "leave L1"$/m);
  const built = leftList(one, '02', [], [row, { ...row, was: 'No word is shown' }], ['add L1 and L2'], true);
  assert.deepEqual(lines(built), []);
  assert.match(lines(leftList(built, '02', [hole('a new one')], [], [], true))[0]!, /^- L3 /);
  assert.match(lines(leftList(one, '02', [hole('a new one')], [], [], false)).join(), /^- L3 [^,]*$/, 'a first plan made anew');
});

test('gsdt-plan --replan in groups: a serious point that every group refuses is judged once, in the last of them', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /plan 02-04 calls g3 with a price/);
});

test('gsdt-plan --replan in groups: the reader of the last group sees what every group said of a serious point; one that nobody takes stays open', () => {
  const w = wide(), says = (how: string): Any => ({ out: rev({ answers: [{ finding: 'F1', real: false, how, task: '' }] }) });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  // a run that ends after group 2 and goes on: what the first groups said is still there
  assert.equal(w.run(['2', '--replan'], [says('the agreed screens say otherwise'), says('another group: it is for group 1')], LATER).rc, 1);
  const r = w.run(['2', '--replan'], [3, 4].map(() => says('another group: it is for group 1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /group 1 said: not real: the agreed screens say otherwise[\s\S]*02-01-PLAN\.md/);
  const v = wide();
  assert.equal(v.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(v, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const s = v.run(['2', '--replan'], [1, 2, 3, 4].map(() => says('another group: not mine')), LATER);
  assert.equal(s.rc, 3, s.err + s.out);
  assert.match(planOpen(v.pd, '02').map((x) => x.text).join(), /02-04 calls g3/);
});

test('gsdt-plan --replan in groups: a small point that every group gives to another one holds nothing: it is said, and stands in the ledger', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **LOW**: plan 02-04 calls g3 with a price' });
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => ({ out: rev({ answers: [{ finding: 'F1', real: false, how: 'another group: not mine', task: '' }] }) })), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 0, 'no reader for a small one');
  assert.deepEqual(planOpen(w.pd, '02'), []);
  assert.equal(r.out.split('\n').filter((l) => /F1 \(low\).*every group.*another/i.test(l)).length, 1, r.out);
  assert.match(LEDGER_FILE(w), /F1[^\n]*another group: not mine/);
});

test('a row of the agreed screens is not lost because an answer leaves it out', () => {
  const other = { task: '1.1', was: 'The price stands alone', now: 'The old price stands beside it' }, w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan({ screen_changes: [other] }) }, { readers: { promises: [mild('promises', 'two quick presses save twice')] } }, newRow('F1', { screen_changes: [other, change()] }), leftIt('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /The price stands alone \| The old price stands beside it/);
  // elsewhere: only when the task that builds it is another one now
  const was = arrange(good({ screen_changes: [other] })).data, t2 = change({ task: '1.1' });
  assert.equal(mergePlan(was, rev({ screen_changes: [t2] })).screen_changes?.length, 2);
  assert.equal(mergePlan(was, rev({ screen_changes: [t2], tasks: [task({ done: ['another one'] })] })).screen_changes?.length, 1);
});

// ── more than one mend at the end of a replan ──

/** a replan whose last looks find these numbers of serious faults, one after the other; every fault gets an answer */
const lastFinds = (...n: number[]): Any[] => {
  let id = 3; // F2 and F3 are of the readers
  const say = (fs: string[], x: string): Any => ({ out: rev({ answers: fs.map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })), changes: [{ task: '1.1', done: [`${x} counts`] }] }) });
  const looks = n.map((k, i) => { const l = lastSays('fault'); l.out.findings = Array.from({ length: k }, (_, j) => ({ ...l.out.findings[0], what: `look ${i + 1} fault ${j + 1}` })); return l; });
  return [mend(), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: looks } }, say(['F2'], 'a'), say(['F3'], 'b'), ...n.map((k, i) => say(Array.from({ length: k }, () => `F${++id}`), `look ${i + 1}`))];
};
/** the last looks of a run, the mends after the first of them, and whether each mend look was told that it is the last */
const atTheEnd = (r: Any): Any => ({ rc: r.rc, looks: r.last.length, mends: r.calls.length - 3, final: r.last.slice(1).map((c: Any) => /This is the last look: nothing is changed after it/.test(c.stdin)), open: r.record.last_look.open.length });

test('gsdt-plan --replan: while the serious faults get fewer the planner may mend twice more, each mend with its look', () => {
  const run = (...n: number[]): Any => { const w = reviewedTwo(), r = w.run(['2', '--replan'], lastFinds(...n), LATER); return { ...atTheEnd(r), left: planOpen(w.pd, '02').map((x) => x.text) }; };
  assert.deepEqual(run(2, 1, 0), { rc: 0, looks: 3, mends: 2, final: [false, false], open: 0, left: [] });
  const stuck = run(2, 2, 0);
  assert.deepEqual({ ...stuck, left: stuck.left.length }, { rc: 3, looks: 2, mends: 1, final: [false], open: 2, left: 2 }, 'not fewer: it stops, and both stay open');
  assert.match(stuck.left[0], /look 2 fault 1/);
  const most = run(4, 3, 2, 1, 0);
  assert.deepEqual({ ...most, left: most.left.length }, { rc: 3, looks: 4, mends: 3, final: [false, false, true], open: 1, left: 1 }, 'three mends in all');
});

test('gsdt-plan: a first plan has the one mend it had, for a review comes after it', () => {
  const w = world(), done = (f: string[], x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: f.map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })) }), tasks: [task({ done: [`${x} counts`] })], drop_plans: [], drop_tasks: [] } });
  const two = lastSays('fault', 'one');
  two.out.findings.push({ ...two.out.findings[0], what: 'two' });
  const r = w.run(['2'], [{ out: good() }, { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [two, lastSays('fault', 'still one')] } }, done(['F1'], 'a'), done(['F2'], 'b'), done(['F3', 'F4'], 'c')]);
  assert.deepEqual(atTheEnd(r), { rc: 0, looks: 2, mends: 1, final: [true], open: 1 });
});
