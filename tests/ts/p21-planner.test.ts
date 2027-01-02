// gsdt-plan (experimental, src/planner.ts + src/commands/plan.ts): what a phase must prove, the checks in
// code (each condition flipped), the waves, the merge of a revision, the PLAN.md shape, the ROADMAP lines,
// the review findings, the tokens of a resumed run; then the command end to end with a stub `claude` and a
// stub `gsd_run` (never a real one).
// Run: node --test tests/ts/p21-planner.test.ts
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, sh, tmp, write } from './helpers.ts';
import { planProblems, CHANGE_SCHEMA, HARD, MAX, PLAN_SCHEMA, withPages, answerEffort, answerPrompt, arrange, bothWays, changeHidden, changedText, checkPlan, forCritic, lastCommit, ledgerOf, ledgerRounds, longFiles, mergePlan, oldLedger, overWords, packFiles, phaseItems, plannerPrompt, readerPrompt, renderLedgerFile, renderPlans, repoFacts, reviewFindings, roadmapWithPlans, samePlan, secondLook, usageOf, usesChanged } from '../../src/planner.ts';
import type { PlanData } from '../../src/planner.ts';
import { cutLong, cutPlan, trueHeads } from '../../src/plan-cut.ts';
import { joinParts, checkGroups, groupLimits, groupsFrom, oneAnswer, idsIn, plannedGroups, readGroups, renderGroups } from '../../src/plan-groups.ts';
import { exampleCoverage } from '../../src/domain.ts';
import { readWriter, releaseWriter, takeWriter } from '../../src/writer-lock.ts';
import { procOf } from '../../src/ai-run.ts';
import { cli as gsdCli, planOpen, wordCount } from '../../src/common.ts';
import { ROADMAP, REQS, SPEC, FILES, task, plan, good, items, ctx, problems, one, META, LEDGER, UISPEC, uiItems, UI_IDS, proof, screen, stored, uiTask, uiGood, uiProblems, rev, base, three, quiet, PLAN_PKG, world, clean, head, noFinding, KINDS, found, answer, change, agreedScreens, agreedPlan, smallFix, AFTER_NO, forget, reviewed, LATER, reviewedTwo, mend, AT, toCut, bare, later, lastSays, grp, cut, partOf, FITS, seamWorld, text, reviewedScreens, refuses } from './p21-helpers.ts';
import type { Any, World } from './p21-helpers.ts';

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

test('renderPlans: the shape gsd-core reads: frontmatter, must_haves, task tags, threat model', () => {
  const d = arrange(good({ plans: [plan(), plan({ id: '2', title: 'Second', depends_on: ['1'], tasks: [task({ id: '2.1', name: 'Compare a < b', test_first: 'none: words', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], creates: [], action: 'Return List<Price> when "quoted" and </action> shows up in the words of the plan, for all of the items.' })] })] })).data;
  const files = renderPlans(d, items(), META);
  assert.deepEqual([...files.keys()], ['02-01-PLAN.md', '02-02-PLAN.md']);
  const a = files.get('02-01-PLAN.md')!, b = files.get('02-02-PLAN.md')!;
  assert.match(a, /^---\nphase: 02-discounts\nplan: "01"\ntype: execute\nwave: 1\ndepends_on: \[\]\nfiles_modified: \[app\/prices\.py, tests\/test_discount\.py\]\nautonomous: true\nrequirements: \[DISC-01, DISC-02\]\nmust_haves:\n {2}truths:\n/);
  assert.doesNotMatch(a, /agent_hint/);
  const ours = renderPlans(d, items(), { ...META, builder: 'gsdt' }).get('02-01-PLAN.md')!;
  assert.match(ours, /^---\nphase: 02-discounts\nplan: "01"\ntype: execute\nagent_hint: gsdt-builder\nwave: 1\n/);
  assert.equal(ours.replace('agent_hint: gsdt-builder\n', ''), a, 'the plan is the same but for that line');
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

test('usesChanged: a task that reads, changes or names what a changed task makes counts as touched', () => {
  const a = three(), b = arrange(mergePlan(a, rev({ changes: [{ task: '1.1', done: ['more'] }] }))).data;
  assert.deepEqual(usesChanged(a, b), { changed: ['01.1'], uses: ['01.2'], same: ['01.3'] });
  assert.deepEqual(usesChanged(a, a), { changed: [], uses: [], same: ['01.1', '01.2', '01.3'] });
});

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

const block = (text: string, nr: number): string => text.split(`<name>Task ${nr}:`)[1]!.split('</task>')[0]!;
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
  // the builder reads the plan, not the ledger: it stands there too, once, in the fault's own words and only the owner's
  const plan1 = (x: World): string => readFileSync(path.join(x.pd, '02-01-PLAN.md'), 'utf8'), LEFT1 = /\n<\/tasks>\n\n## Left as it is: the owner said so\n\n[^\n]*do not mend them on the way\.\n\n- F105: [^\n]*still an old name[^\n]* — owner: "we live with it"\n\n/;
  assert.match(plan1(v), LEFT1);
  const yes = reviewedTwo();
  assert.equal(yes.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  const does = yes.run(['2', '--replan', '--owner', 'F105: mend it'], [{ out: rev({ answers: [{ finding: 'F105', real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', done: ['an old name never wins'] }] }) }, noFinding], at(3));
  assert.equal(does.rc, 0, does.err + does.out);
  assert.doesNotMatch(plan1(yes), /Left as it is/, 'only a no');
  assert.doesNotMatch(plan1(f), /Left as it is/, 'what the foreman settled is not the owner\'s word');
  // and it outlives the next review
  const two = (x: World, day: number, ...args: string[]): Any => {
    write(path.join(x.pd, '02-REVIEWS.md'), `${readFileSync(path.join(x.pd, '02-REVIEWS.md'), 'utf8')}\nOnce more, day ${day}.\n`);
    sh(x.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'again'], { cwd: x.wt, env: { ...process.env, ...at(day) } });
    return x.run(['2', '--replan', ...args], [mend({ changes: [{ task: '1.1', edits: [], done: [`day ${day} counts`] }] })], at(day + 1));
  };
  const more = two(v, 5);
  assert.equal(more.rc, 0, more.err + more.out);
  assert.match(plan1(v), /day 5 counts/);
  assert.match(plan1(v), LEFT1);
  assert.equal(plan1(v).split('— owner: "').length, 2, 'once');
});

/** a phase whose plan holds one fault that the owner left as it is: F105, "still an old name [app/prices.py:1] …" */
const leftOne = (): { w: World; plan: () => string; run: (day: number, args: string[], answers: Any[]) => Any; review: (day: number, text: string) => void; line: string } => {
  const w = reviewedTwo(), at = (d: number): Record<string, string> => ({ GIT_COMMITTER_DATE: `2030-01-0${d}T00:00:00Z` }), plan = (): string => readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8');
  const run = (day: number, args: string[], answers: Any[]): Any => w.run(['2', '--replan', ...args], answers, at(day));
  assert.equal(w.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  assert.equal(run(3, ['--decline', 'F105: we live with it'], [{ out: rev({ answers: [{ finding: 'F105', real: false, how: 'the owner lives with it', task: '' }] }) }]).rc, 0);
  const line = /^- F105: .* — owner: "we live with it"$/m.exec(plan())?.[0] ?? '';
  assert.notEqual(line, '', plan());
  const review = (day: number, text: string): void => {
    write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: ${text}\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
    sh(w.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'again'], { cwd: w.wt, env: { ...process.env, ...at(day) } });
  };
  return { w, plan, run, review, line };
};
const mended1 = (finding: string, done: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', done: [done] }] }) });
/** its three readers find a fault twice, so the planner answers again and a fresh reader looks at that */
const toLast = (finding: string, last: Any[]): Any[] => [mended1(finding, 'first'), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last } }, ...[1, 2, 3, 4].map((i) => mended1(`F${Number(finding.slice(1)) + i}`, `mend ${i}`))];

test('gsdt-plan --replan: the owner takes a "leave it" back by its number: the planner mends it, and its line leaves the plan', () => {
  const x = leftOne(), list = x.w.run(['2', '--findings'], []);
  assert.doesNotMatch(list.out, /F105/, 'it is no finding that waits');
  assert.match(list.out, /^F1\b/m, 'the review is shown, also when it is folded in');
  assert.match(list.err, /F105: .*still an old name/, 'but the owner reads how to take it back');
  const r = x.run(4, ['--owner', 'F105: mend it after all'], [mended1('F105', 'an old name never wins'), noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /F105[^\n]*still an old name/);
  assert.match(r.calls[0].stdin, /mend it after all/);
  assert.match(x.plan(), /an old name never wins/);
  assert.doesNotMatch(x.plan(), /Left as it is|we live with it/);
  assert.doesNotMatch(r.out, /still left as it is/, 'nothing is');
  // while somebody works in the worktree, no plan is changed under them
  const k = leftOne(), held = { XDG_CONFIG_HOME: path.join(path.dirname(k.w.wt), 'held') }, env = { ...process.env, ...held };
  const lock = takeWriter(k.w.wt, { kind: 'foreman', phase: '2', holder: procOf(process.pid) }, env);
  const busy = k.w.run(['2', '--replan', '--owner', 'F105: mend it'], [mended1('F105', 'an old name never wins'), noFinding], { ...held, GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' });
  assert.equal(busy.rc, 1, busy.out);
  assert.match(busy.err, /a job still runs here, .*so no "leave it" is taken back now: gsdt-foreman works in this worktree/);
  assert.equal(busy.calls.length, 0);
  assert.match(k.plan(), /we live with it/);
  if (lock.ok) releaseWriter(k.w.wt, lock.token, env);
  // beside a new review too, and a number that nobody left is still refused
  const y = leftOne();
  y.review(4, 'nobody tests ten');
  assert.equal(y.run(5, ['--owner', 'F109: mend it'], []).rc, 64);
  const both = y.run(5, ['--owner', 'F105: mend it after all'], [{ out: rev({ answers: ['F1', 'F105'].map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })), changes: [{ task: '1.1', done: ['ten counts, and an old name never wins'] }] }) }, noFinding]);
  assert.equal(both.rc, 0, both.err + both.out);
  assert.doesNotMatch(y.plan(), /Left as it is/);
  // left open again: it is open, and not left any more
  const z = leftOne(), no = z.run(4, ['--owner', 'F105: mend it after all'], toLast('F105', Array(4).fill(lastSays('fault', 'still an old name'))));
  assert.equal(no.rc, 3, no.err + no.out);
  assert.doesNotMatch(z.plan(), /Left as it is/);
  assert.match(z.plan(), /## Open: not ready to build[\s\S]*- F\d+: still an old name/);
  // the planner says that nothing has to change: the owner's old word is gone all the same
  const u = leftOne(), nope = u.run(4, ['--owner', 'F105: mend it after all'], [{ out: rev({ answers: [{ finding: 'F105', real: false, how: 'app/prices.py:1 stops it already', task: '' }] }) }, { readers: { last: [{ session: 'last-1', cost: 0.1, out: { compared: [], findings: [] } }] } }]);
  assert.equal(nope.rc, 0, nope.err + nope.out);
  assert.doesNotMatch(u.plan(), /Left as it is/);
  // only the owner takes it back
  const f = leftOne();
  assert.equal(f.run(4, ['--foreman', 'F105: mend it'], []).rc, 64);
});
test('gsdt-plan --replan: a left line whose number somebody else has too: the number means the finding, and the line is shown and taken back by a free one', () => {
  const byHand = (x: Any, ...lines: string[]): void => { const f = path.join(x.w.pd, '02-01-PLAN.md'); write(f, x.plan().replace(x.line, [x.line, ...lines].join('\n'))); sh(x.w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'by hand'], { cwd: x.w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' } }); };
  const noon = '- F1: the shop closes at noon — owner: "my own line"', all = (...ids: string[]): Any => ({ out: good({ answers: ids.map((finding) => ({ finding, real: true, how: 'EX-2 tests zero', task: '1.1' })) }) }); // a plan changed by hand is made anew
  const x = leftOne();
  byHand(x, noon);
  x.review(5, 'nobody tests ten');
  assert.match(x.w.run(['2', '--findings'], []).err, /"F2: <their words>" takes it back\): F2: the shop closes/);
  const r = x.run(6, ['--owner', 'F1: test it with 10 and 11'], [all('F1'), noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(r.calls[0].stdin, /closes at noon/);
  assert.ok(x.plan().includes(noon), x.plan());
  // by the number that it is shown with, it is taken back; two lines with one number are two
  const y = leftOne();
  byHand(y, noon, noon.replace('at noon', 'on Monday'));
  y.review(5, 'nobody tests ten');
  const s = y.run(6, ['--owner', 'F3: no, mend it'], [all('F1', 'F3'), noFinding]);
  assert.equal(s.rc, 0, s.err + s.out);
  assert.match(s.calls[0].stdin, /^F3 .*on Monday/m);
  assert.doesNotMatch(y.plan(), /on Monday —/);
  assert.ok(y.plan().includes(noon), y.plan());
  assert.ok(y.plan().includes(y.line), y.plan());
  // what a run prints at its end is taken back by that very command: the numbers are the ones after it
  const c = leftOne();
  byHand(c, noon, noon.replace('F1: the shop closes at noon', 'F2: the shop opens on Monday'));
  c.review(5, 'nobody tests ten');
  const o = c.run(6, [], [all('F1'), noFinding]), says1 = /--owner "(F\d+): mend it"/.exec(o.out)?.[1] as string, line1 = new RegExp(`^\\s+- ${says1}: (.*)$`, 'm').exec(o.out)?.[1] as string;
  assert.match(o.out, /- F1: the shop closes at noon\n\s+- F2: the shop opens on Monday/);
  const back = c.run(7, ['--owner', `${says1}: mend it`], [mended1(says1, 'mended after all'), noFinding]);
  assert.equal(back.rc, 0, back.err + back.out);
  assert.ok(back.calls[0].stdin.includes(line1), line1);
  assert.equal(c.plan().includes(`${line1} —`), false, c.plan());
  // a review that is folded in has no finding that waits: the number is the line's own
  const v = leftOne();
  byHand(v, noon);
  assert.match(v.w.run(['2', '--findings'], []).err, /F1: the shop closes/);
  const u = v.run(6, ['--owner', 'F1: no, mend it'], [all('F1'), noFinding]);
  assert.equal(u.rc, 0, u.err + u.out);
  assert.doesNotMatch(v.plan(), /closes at noon/);
  // a fault that is open keeps its number
  const open = reviewedTwo(), plan1 = path.join(open.pd, '02-01-PLAN.md');
  assert.equal(open.run(['2', '--replan'], lastBad(), LATER).rc, 3);
  write(plan1, readFileSync(plan1, 'utf8').replace('## Open: not ready', () => `## Left as it is: the owner said so\n\n- F105: the shop closes at noon — owner: "my own line"\n\n## Open: not ready`));
  const says = open.run(['2', '--findings'], []);
  assert.match(says.out, /F105\b[^\n]*still an old name/);
  assert.match(says.err, /F106: the shop closes/);
  // two lines with one number, by hand: both are told, each with its own
  const z = leftOne();
  byHand(z, z.line.replace(/^(- F\d+: ).*( — )/, '$1the shop opens late$2'));
  z.review(5, 'nobody tests ten');
  const q = z.run(6, [], [all('F1'), noFinding]);
  assert.match(q.out, /still left as it is[^\n]*\n\s+- F105: [^\n]*\n\s+- F106: the shop opens late/);
});
test('gsdt-plan --replan: a review that finds a left fault again in the same words: mended, its line goes; else the owner\'s word stays', () => {
  const words = (l: string): string => l.replace(/^- F105: /, '').replace(/ — owner: ".*"$/, '');
  const x = leftOne();
  x.review(4, words(x.line));
  const r = x.run(5, [], [mended1('F1', 'an old name never wins'), noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(x.plan(), /Left as it is/);
  const y = leftOne();
  y.review(4, words(y.line));
  const no = y.run(5, [], [{ out: rev({ answers: [{ finding: 'F1', real: false, how: 'the owner lives with it', task: '' }] }) }, noFinding]);
  assert.equal(no.rc, 0, no.err + no.out);
  assert.ok(y.plan().includes(y.line));
  assert.doesNotMatch(no.out, /still left as it is/, 'nothing was mended');
});
test('gsdt-plan --replan: the last look finds the very fault that the owner left: no mend is paid, nothing is open, the owner\'s word stays once', () => {
  const x = leftOne(), again = lastSays('fault', 'still an old name');
  x.review(4, 'nobody tests ten');
  const r = x.run(5, [], toLast('F1', [again, again]));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.calls.length, r.last.length], [3, 1], 'the last look, and no mend after it');
  assert.match(r.out, /left as it is, as the owner said: .*still an old name/);
  assert.equal(x.plan().split('still an old name').length, 2, x.plan());
  assert.ok(x.plan().includes(x.line));
  assert.match(r.out, /still left as it is[^\n]*\n\s+- F105: still an old name[^\n]*\n[^\n]*--owner "F105: mend it"/, 'a mended finding may be that fault in other words: nobody but a person can tell');
  // one of other words is a fault like any other, and gets a number of its own
  const y = leftOne();
  y.review(4, 'nobody tests ten');
  const s = y.run(5, [], toLast('F1', Array(4).fill(lastSays('fault', 'a'))));
  assert.equal(s.rc, 3, s.err + s.out);
  const ids = [...y.plan().matchAll(/^- (F\d+): /gm)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, ids.join());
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
