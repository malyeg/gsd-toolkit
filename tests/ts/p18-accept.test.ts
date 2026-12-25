// src/accept.ts — the owner's test (docs/plan-acceptance.md): the parser and writer of
// <P>-ACCEPTANCE.md, acceptanceProblem (src/common.ts), every state of acceptStep with each
// condition flipped, the scenarios and the judge's answer, the walk record, the briefs' fixed
// parts, the room (no code, no path to the repo), and the reviewer's run in the room.
// Run: node --test tests/ts/p18-accept.test.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  AcceptCannot, acceptAsk, acceptPersonasFile,
  ACCEPT_MAX, ACCEPT_SHEET_END, ACCEPT_SHEET_START, acceptAuditInputs, acceptCodeSame, acceptCoverage, acceptPaths, acceptPipeline, acceptStage, acceptFiles, acceptFixesText, acceptMergedFailed, acceptOverruled, acceptUrlLocal, acceptSheetApply, acceptSheetBlock, codexMcpNames, acceptJudgeParse, acceptParse, acceptResultLine, acceptRoomBuild, acceptRoomRemove, acceptScenariosParse,
  acceptSecretNames, acceptSpec, acceptStatusOf, acceptStep, acceptTestsRead, acceptTestsText, acceptText, acceptUnclear,
  acceptJudgedWalks, acceptKeep, acceptReqGaps, acceptReqIdsIn, acceptReqRecord, acceptReqs, acceptWalkFromReport, acceptWalkRead, acceptWalkSig, acceptWalkText, acceptWidth, checkPictures, layoutJobs, layoutPagesOf, roadmapPhaseSection, scenarioHash,
} from '../../src/accept.ts';
import type { AcceptResult, AcceptWrite } from '../../src/accept.ts';
import { ACCEPT_STEPS, judgeBrief, sendBack, testsBrief } from '../../src/accept-text.ts';
import { acceptanceProblem } from '../../src/common.ts';
import { PERSONAS_STUB_TEXT } from '../../src/personas.ts';
import { reviewerRun, roomPermissionArgs, roomWallCheckArgv } from '../../src/provider.ts';
import { uiTasksText } from '../../src/ui.ts';
import { repo, sh, tmp, withEnv, write } from './helpers.ts';

const git = (cwd: string, ...a: string[]): string => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);

// ── the scenarios ───────────────────────────────────────────────────────────

const ANSWER1 = `## Scenarios

### A1: A visit is booked for a known patient
req: "The receptionist can book a visit in three steps"
start: /visits
- click: New visit
- fill: Patient = UAT Ada Lovelace
- click: Save
- see: Visit booked

### A2: A visit cannot be booked in the past
req: "A visit date is today or later"
start: /visits
- click: New visit
- fill: Date = 2020-01-01
- click: Save
- see: The date must be today or later

## Cannot test on a screen

- "The patient gets a text message" — nothing on a screen shows it
`;

test('the scenarios: the plan\'s example parses, no budget:, cannot lines numbered after them', () => {
  const t = acceptScenariosParse(ANSWER1);
  assert.deepEqual(t.problems, []);
  assert.deepEqual(t.scenarios.map((s) => s.id), ['A1', 'A2']);
  assert.equal(t.scenarios[0]?.req, '"The receptionist can book a visit in three steps"');
  assert.equal(t.scenarios[0]?.budget, null, 'no budget');
  assert.deepEqual(t.scenarios[0]?.at, [], 'no width: the caller gives the one width');
  assert.equal(t.scenarios[1]?.steps.length, 4);
  assert.deepEqual(t.cannot, [{ id: 'A3', text: '"The patient gets a text message" — nothing on a screen shows it' }]);
  // without the ## Scenarios heading (as in the plan's example) it reads the same
  assert.deepEqual(acceptScenariosParse(ANSWER1.replace('## Scenarios\n\n', '')).scenarios.map((s) => s.id), ['A1', 'A2']);
  // "None." is no cannot line; a budget: line is ignored, never checked
  const t2 = acceptScenariosParse(ANSWER1.replace(/- "The patient[^\n]*/, 'None.').replace('start: /visits\n', 'start: /visits\nbudget: many\n'));
  assert.deepEqual(t2.cannot, []);
  assert.deepEqual(t2.problems, []);
  // a scenario of see: steps only is a scenario
  assert.deepEqual(acceptScenariosParse('### A1: The price shows\nreq: "a price"\nstart: /cart\n- see: Total\n').problems, []);
});

test('the scenarios: what cannot be walked', () => {
  const cases: [string, string, RegExp][] = [
    ['no scenario and no cannot line', '## Scenarios\n\nNone.\n\n## Cannot test on a screen\n\nNone.\n', /no scenario .* and no line under "## Cannot test on a screen"/],
    ['a T heading', ANSWER1.replace('### A1:', '### T1:'), /must be "### A<n>: <name>"/],
    ['no req:', ANSWER1.replace(/req: "The receptionist[^\n]*\n/, ''), /A1 has no req:/],
    ['no start:', ANSWER1.replace('start: /visits\n', ''), /A1 has no start:/],
    ['a start that is not a path', ANSWER1.replace('start: /visits\n', 'start: visits\n'), /must be a URL path/],
    ['an {env:} slot', ANSWER1.replace('UAT Ada Lovelace', '{env:SECRET}'), /no \{env:…\}/],
    ['a sign-in section', `## Sign in\nstart: /login\n- fill: Email = a\n\n${ANSWER1}`, /no ## Sign in/],
    ['an unknown verb', ANSWER1.replace('- click: Save\n- see: Visit', '- tap: Save\n- see: Visit'), /"tap" is not a step/],
    ['a fill with no value', ANSWER1.replace('- fill: Patient = UAT Ada Lovelace', '- fill: Patient'), /needs "<field> = <value>"/],
    ['twice the same id', ANSWER1.replace('### A2:', '### A1:'), /two scenarios are called A1/],
    ['no step', '### A1: x\nreq: "y"\nstart: /a\n', /A1 has no step/],
  ];
  for (const [what, text, re] of cases) {
    const p = acceptScenariosParse(text).problems;
    assert.ok(p.some((x) => re.test(x)), `${what}: ${JSON.stringify(p)}`);
  }
  const many = Array.from({ length: ACCEPT_MAX + 1 }, (_, i) => `### A${i + 1}: s${i}\nreq: "r"\nstart: /a\n- see: x\n`).join('\n');
  assert.ok(acceptScenariosParse(many).problems.some((x) => x.includes(`at most ${ACCEPT_MAX}`)), 'at most 15');
  assert.deepEqual(acceptScenariosParse(many.split('### A16')[0] as string).problems, [], '15 is fine');
});

test('the scenarios: only "cannot test" lines is an answer (nothing to walk); written and read back', () => {
  const only = '## Scenarios\n\nNone.\n\n## Cannot test on a screen\n\n- "Text has a contrast of 4.5:1" — a measured contrast, not a picture\n- "It loads in 1 s" — speed\n';
  const t = acceptScenariosParse(only);
  assert.deepEqual(t.problems, []);
  assert.deepEqual(t.scenarios, []);
  assert.deepEqual(t.cannot.map((c) => c.id), ['A1', 'A2']);
  // without "None." under ## Scenarios too
  assert.deepEqual(acceptScenariosParse('## Cannot test on a screen\n\n- "x" — y\n').problems, []);
  const text = acceptTestsText({ n: '7', spec: 'abc', reviewer: 'codex', date: '2026-12-08', scenarios: t.scenarios, cannot: t.cannot });
  assert.match(text, /## Scenarios\n\nNone\.\n\n## Cannot test on a screen\n\n- A1: "Text has a contrast/);
  const r = acceptTestsRead(write(path.join(tmp(), '07-ACCEPTANCE-TESTS.md'), text));
  assert.deepEqual(r?.problems, []);
  assert.deepEqual(r?.cannot, t.cannot);
});

test('the LAYOUT\'s own rules do not loosen: a job still needs a budget and an action', () => {
  const layout = '## Tasks\n\n### T1: Book a visit\nstart: /visits\n- see: Visits\n';
  const p = uiTasksText(layout).problems;
  assert.ok(p.some((x) => /T1 has no budget:/.test(x)), JSON.stringify(p));
  assert.ok(p.some((x) => /T1 has no action/.test(x)), JSON.stringify(p));
  assert.ok(uiTasksText('### A1: x\nreq: "y"\nstart: /a\n- see: z\n').tasks.length === 0, 'an A heading outside accept mode is nothing');
});

test('<P>-ACCEPTANCE-TESTS.md: written, read back, the same scenarios and hashes', () => {
  const t = acceptScenariosParse(ANSWER1);
  const text = acceptTestsText({ n: '7', spec: 'abc', reviewer: 'codex', date: '2026-12-08', scenarios: t.scenarios, cannot: t.cannot });
  const f = write(path.join(tmp(), '07-ACCEPTANCE-TESTS.md'), text);
  const r = acceptTestsRead(f);
  assert.ok(r !== null);
  assert.deepEqual(r.problems, []);
  assert.equal(r.header.get('spec'), 'abc');
  assert.equal(r.header.get('reviewer'), 'codex');
  assert.deepEqual(r.scenarios.map(scenarioHash), t.scenarios.map(scenarioHash));
  assert.deepEqual(r.cannot, t.cannot);
  assert.match(text, /^- A3: "The patient gets a text message"/m);
  assert.notEqual(scenarioHash(t.scenarios[0] as never), scenarioHash({ ...(t.scenarios[0] as never), start: '/other' } as never), 'a changed scenario has another hash');
  assert.equal(acceptTestsRead(path.join(tmp(), 'none.md')), null);
});

// ── <P>-ACCEPTANCE.md ───────────────────────────────────────────────────────

const RESULTS: AcceptResult[] = [
  { id: 'A1', verdict: 'pass', name: 'A visit is booked for a known patient', saw: '"Visit booked" shows', picture: 'a1-4.png' },
  { id: 'A2', verdict: 'fail', name: 'A visit cannot be booked in the past', saw: '2020-01-01 was saved', picture: 'a2-4.png' },
  { id: 'A3', verdict: 'unclear', name: 'The patient gets a text message', saw: 'not on a screen', picture: '' },
];
const W0: AcceptWrite = { n: '7', p: '07', reviewer: 'codex', status: 'failed', capture: 'cap1', spec: 'spec1', read: '07-SPEC.md', date: '2026-12-08', results: RESULTS, owner: [] };

test('an accepted failure: another file name in the words is another failure', () => {
  const file = (saw: string): string => acceptText({ ...W0, results: [{ id: 'A1', verdict: 'fail', name: 'Opens the attachment', saw, picture: 'a1-4.png' }], owner: [{ id: 'A1', text: 'accepted 2026-12-25 Mo: a draft is fine', seen: 'Opens the attachment | Wrong attachment displayed (draft.png)' }] });
  assert.deepEqual([...acceptOverruled(acceptParse(file('Wrong attachment displayed (draft.png)'))).keys()], ['A1']);
  assert.deepEqual([...acceptOverruled(acceptParse(file('Wrong attachment displayed (contract.png)'))).keys()], []);
});

test('<P>-ACCEPTANCE.md: the plan\'s result lines, written and read back', () => {
  const text = acceptText(W0);
  assert.match(text, /^reviewer: codex\ncapture: cap1\nspec: spec1\nread: 07-SPEC.md\nstatus: failed\ndate: 2026-12-08\n/);
  assert.match(text, /^- A1 \| pass \| A visit is booked for a known patient \| "Visit booked" shows \(a1-4\.png\)$/m);
  assert.match(text, /^- A3 \| unclear \| The patient gets a text message \| not on a screen$/m);
  assert.doesNotMatch(text, /UAT\.md/, 'never a UAT file name');
  const d = acceptParse(text);
  assert.deepEqual(d.results, RESULTS);
  assert.deepEqual(d.bad, []);
  assert.deepEqual(d.owner, []);
  const owned = acceptParse(acceptText({ ...W0, owner: [{ id: 'A2', text: 'accepted 2026-12-09 Mohamed: past dates are for back-office entry' }] }));
  assert.deepEqual(owned.owner, [{ id: 'A2', text: 'accepted 2026-12-09 Mohamed: past dates are for back-office entry' }]);
  // a | inside a text cannot break the line
  assert.equal(acceptResultLine({ ...RESULTS[0] as AcceptResult, saw: 'a | b' }), '- A1 | pass | A visit is booked for a known patient | a / b (a1-4.png)');
  // a line that cannot be read is kept as bad
  assert.deepEqual(acceptParse(text.replace('\n## Owner\n', '\n- A9 | maybe | x | y\n\n## Owner\n')).bad, ['- A9 | maybe | x | y']);
  assert.equal(acceptStatusOf(RESULTS), 'failed');
  assert.equal(acceptStatusOf(RESULTS.filter((r) => r.verdict !== 'fail')), 'passed');
  // an error file: no capture, no spec, the reason
  const e = acceptText({ ...W0, status: 'error', reason: 'walk', error: 'nothing answers at http://localhost:3005', results: [] });
  assert.match(e, /^status: error\nreason: walk\nerror: nothing answers/m);
  assert.doesNotMatch(e, /^capture:/m);
});

test('<P>-ACCEPTANCE.md: same-ai: yes is a header line that changes nothing else', () => {
  const text = acceptText({ ...W0, sameAi: true });
  assert.match(text, /^reviewer: codex\nsame-ai: yes\ncapture: cap1\nspec: spec1\n/);
  assert.equal(acceptText({ ...W0, sameAi: false }), acceptText(W0), 'no line when false');
  const d = acceptParse(text);
  assert.equal(d.header.get('same-ai'), 'yes');
  assert.equal(d.header.get('capture'), 'cap1', 'the header lines after it are still read');
  assert.deepEqual(d.results, RESULTS);
  const f = write(path.join(tmp(), '07-ACCEPTANCE.md'), text);
  assert.equal(acceptanceProblem(f), null, 'it still counts');
  const e = acceptText({ ...W0, sameAi: true, status: 'error', reason: 'walk', error: 'x', results: [] });
  assert.match(e, /^reviewer: codex\nsame-ai: yes\nstatus: error\n/);
});

test('acceptanceProblem: the one check', () => {
  const d = tmp();
  const f = path.join(d, '07-ACCEPTANCE.md');
  const at = (text: string): string | null => acceptanceProblem(write(f, text));
  assert.equal(acceptanceProblem(f), 'no 07-ACCEPTANCE.md');
  assert.equal(at(''), '07-ACCEPTANCE.md is empty');
  assert.equal(at(acceptText(W0)), null, 'a failed file counts (acceptStep says failed)');
  assert.equal(at(acceptText({ ...W0, status: 'passed', results: RESULTS.filter((r) => r.verdict !== 'fail') })), null);
  assert.match(at(`${acceptText(W0)}\nYou've hit your usage limit. Try again at 3:00 PM.\n`) ?? '', /usage limit/, 'a run cut short by a usage limit is never a pass');
  assert.match(at(acceptText({ ...W0, status: 'error', reason: 'walk', error: 'sign-in failed', results: [] })) ?? '', /could not run: sign-in failed/);
  assert.match(at(acceptText({ ...W0, status: 'retry', results: [...RESULTS.slice(0, 1), { ...RESULTS[1] as AcceptResult, verdict: 'retry' }] })) ?? '', /1 scenario\(s\) wait for their retry/);
  assert.match(at(acceptText(W0).replace('status: failed', 'status: done')) ?? '', /no status: passed or failed/);
  for (const k of ['reviewer', 'capture', 'spec']) assert.match(at(acceptText(W0).replace(new RegExp(`^${k}: .*$`, 'm'), `${k}:`)) ?? '', new RegExp(`no ${k}: line`), k);
  assert.match(at(acceptText({ ...W0, results: [] })) ?? '', /no result line/);
  assert.match(at(acceptText(W0).replace('- A3 | unclear', '- A3 | perhaps')) ?? '', /cannot be read/);
  assert.match(at(acceptText({ ...W0, results: [...RESULTS, { ...RESULTS[0] as AcceptResult, verdict: 'retry', id: 'A4' }] })) ?? '', /A4 still says retry/);
  assert.match(at(acceptText({ ...W0, results: [...RESULTS, RESULTS[0] as AcceptResult] })) ?? '', /A1 has two result lines/);
  assert.match(at(acceptText({ ...W0, status: 'passed' })) ?? '', /does not match the result lines/);
  assert.match(at(acceptText({ ...W0, results: RESULTS.filter((r) => r.verdict !== 'fail') })) ?? '', /status: failed does not match/);
});

// ── acceptStep ──────────────────────────────────────────────────────────────

test('acceptStep: none → missing → stale → failed → ok, each condition flipped', () => {
  const main = repo(path.join(tmp(), 'step'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  const step = (): ReturnType<typeof acceptStep> => acceptStep(main, pd, '07', main);
  // none: no screens
  assert.equal(step().state, 'none');
  assert.match(step().why, /no screens/);
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n');
  // missing
  assert.equal(step().state, 'missing');
  assert.equal(step().open, true);
  // none: ui_gates = off, acceptance = off (each flipped back)
  write(path.join(main, '.gsd.conf'), 'base = develop\nui_gates = off\n');
  assert.equal(step().state, 'none');
  write(path.join(main, '.gsd.conf'), 'base = develop\nacceptance = off\n');
  assert.equal(step().state, 'none');
  assert.match(step().why, /acceptance = off/);
  write(path.join(main, '.gsd.conf'), 'base = develop\n');
  assert.equal(step().state, 'missing');
  // none: the phase's UI review is on the base (the UI exemption); written only here, it exempts nothing
  write(path.join(pd, '07-UI-REVIEW.md'), 'review\n');
  assert.equal(step().state, 'missing', 'a UI review that is not on the base exempts nothing');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'review');
  assert.equal(step().state, 'none');
  git(main, 'rm', '-q', path.join(pd, '07-UI-REVIEW.md'));
  git(main, 'commit', '-qm', 'no review');
  assert.equal(step().state, 'missing');

  const spec = acceptSpec(main, pd, '07').hash;
  const F = acceptFiles(pd, '07');
  const put = (w: Partial<AcceptWrite>): void => void write(F.acc, acceptText({ ...W0, spec, ...w }));
  // a file that does not count is missing
  put({ status: 'passed' });
  assert.equal(step().state, 'missing');
  assert.match(step().why, /does not match/);
  // failed: status error (whatever else the file says)
  put({ status: 'error', reason: 'walk', error: 'sign-in failed', results: [] });
  assert.equal(step().state, 'failed');
  assert.match(step().why, /could not run: sign-in failed/);
  // stale: another capture
  put({ capture: 'cap0' });
  assert.equal(step().state, 'stale');
  assert.match(step().why, /capture cap0, now cap1/);
  // stale: other requirements
  put({ spec: 'old' });
  assert.equal(step().state, 'stale');
  assert.match(step().why, /requirements changed/);
  // failed: a fail line with no owner line
  put({});
  assert.equal(step().state, 'failed');
  assert.match(step().why, /A2 A visit cannot be booked in the past/);
  // ok: the owner accepted the fail line; the unclear lines are listed for verify-work
  put({ owner: [{ id: 'A2', text: 'accepted 2026-12-09 Mohamed: back-office' }] });
  const ok = step();
  assert.equal(ok.state, 'ok');
  assert.equal(ok.open, false);
  assert.deepEqual(ok.unclear, ['A3 — The patient gets a text message: not on a screen']);
  assert.deepEqual(acceptUnclear(pd, '07'), ok.unclear);
  // ok: all pass
  put({ status: 'passed', results: RESULTS.filter((r) => r.verdict === 'pass') });
  assert.equal(step().state, 'ok');
  assert.deepEqual(step().unclear, []);
  // a new check (another capture) makes it stale again; a changed SPEC too
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap2\n---\n');
  assert.equal(step().state, 'stale');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A visit date is today or later.\n');
  assert.equal(step().state, 'stale', 'a SPEC replaces the roadmap as the requirements');
  // a UI-SPEC alone also means screens
  rmSync(path.join(pd, '07-LAYOUT.md'));
  write(path.join(pd, '07-UI-SPEC.md'), 'spec\n');
  assert.notEqual(step().state, 'none');
});

test('acceptStep: a skipped check is none; error says so; merged (doctor) does not ask the UI exemption', () => {
  const main = repo(path.join(tmp(), 'step2'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: skipped\nskipped: the app needs a VPN\n---\n');
  const s = acceptStep(main, pd, '07', main);
  assert.equal(s.state, 'none', 'the user agreed the pages cannot be checked: nothing to test on');
  assert.match(s.why, /cannot be checked \(07-UI-CHECK\.md: skipped\)/);
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n');
  assert.equal(acceptStep(main, pd, '07', main).error, false, 'missing is no error');
  const F = acceptFiles(pd, '07');
  write(F.acc, acceptText({ ...W0, status: 'error', reason: 'walk', error: 'sign-in failed', results: [] }));
  assert.deepEqual([acceptStep(main, pd, '07', main).state, acceptStep(main, pd, '07', main).error], ['failed', true], 'could not run: failed, error');
  write(F.acc, acceptText({ ...W0, spec: acceptSpec(main, pd, '07').hash, capture: 'cap1' }));
  assert.deepEqual([acceptStep(main, pd, '07', main).state, acceptStep(main, pd, '07', main).error], ['failed', false], 'a fail line: failed, no error');
  // merged into the base with its UI review: the flow says none, doctor's merged view still asks
  rmSync(F.acc);
  write(path.join(pd, '07-UI-REVIEW.md'), 'review\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'merged');
  assert.equal(acceptStep(main, pd, '07', main).state, 'none');
  assert.equal(acceptStep(main, pd, '07', main, undefined, true).state, 'missing');
});

// ── the requirements ────────────────────────────────────────────────────────

test('the requirements: the SPEC, else the roadmap\'s phase section without plans', () => {
  const main = repo(path.join(tmp(), 'spec'));
  const pd = path.join(main, '.planning/phases/07-visits');
  const rm = '# Roadmap\n\n## Phases\n\n### Phase 6: Before\n\nx\n\n### Phase 7: Visits\n\n**Goal**: book visits\n**Success Criteria**:\n1. A visit is booked\n**Plans**: 2 plans\n- [ ] 07-01-PLAN.md — the form\n\n### Phase 8: After\n\ny\n';
  write(path.join(main, '.planning/ROADMAP.md'), rm);
  assert.equal(roadmapPhaseSection(rm, '07'), '### Phase 7: Visits\n\n**Goal**: book visits\n**Success Criteria**:\n1. A visit is booked');
  assert.equal(roadmapPhaseSection(rm, '9'), '');
  const s1 = acceptSpec(main, pd, '07');
  assert.match(s1.read, /ROADMAP\.md.*no 07-SPEC\.md/);
  assert.match(s1.text, /book visits/);
  assert.match(s1.hash, /^[0-9a-f]{64}$/);
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n');
  const s2 = acceptSpec(main, pd, '07');
  assert.equal(s2.read, '07-SPEC.md');
  assert.notEqual(s2.hash, s1.hash);
  rmSync(path.join(pd, '07-SPEC.md'));
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n');
  assert.equal(acceptSpec(main, pd, '07').text, '', 'nothing to test against');
  // the agreed brief (gsdt-start --brief) is the ask: read with the roadmap's section when there is no SPEC
  write(path.join(pd, '07-BRIEF.md'), '# Visits\n\nA patient books a visit for today or later.\n');
  const b = acceptSpec(main, pd, '07');
  assert.equal(b.text, '## The agreed brief (07-BRIEF.md)\n\n# Visits\n\nA patient books a visit for today or later.\n', 'the brief alone');
  assert.equal(b.read, '07-BRIEF.md, the agreed brief (no 07-SPEC.md)');
  assert.equal(b.thin, true);
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n**Goal**: book\n');
  const rb = acceptSpec(main, pd, '07');
  assert.ok(rb.text.startsWith('### Phase 7: Visits\n**Goal**: book\n\n## The agreed brief (07-BRIEF.md)\n'), rb.text);
  assert.equal(rb.read, ".planning/ROADMAP.md, the phase's goal and success criteria, and 07-BRIEF.md, the agreed brief (no 07-SPEC.md)");
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. x\n');
  assert.equal(acceptSpec(main, pd, '07').read, '07-SPEC.md', 'a SPEC wins over the brief');
  rmSync(path.join(pd, '07-SPEC.md'));
  rmSync(path.join(pd, '07-BRIEF.md'));
});

// The ROADMAP before and after a real `gsd_run query phase.complete 7` (gsd-core 1.24.0, run
// 2026-12-08 in a throwaway repo; /gsd-verify-work completes the phase through it): it ticks the
// checklist row and the Progress row (outside the section) and, inside the section, the
// **Plans**: count and the plan rows. The requirements hash leaves those out, so a phase that
// passed verify-work does not turn its owner test stale.
const RM_BEFORE = `# Roadmap

## Phases

- [ ] **Phase 7: Visits** - visits
- [ ] **Phase 8: Next** - next

## Phase Details

### Phase 7: Visits
**Goal**: Users book visits
**Depends on**: Nothing
**Requirements**: VIS-01
**Success Criteria**:
  1. A user books
**Plans**: 0/1 plans complete

Plans:
- [ ] 07-01-PLAN.md - book

### Phase 8: Next
**Goal**: Next
**Depends on**: Phase 7
**Plans**: 0/0 plans complete

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 7. Visits | 0/1 | In Progress | - |
| 8. Next | 0/0 | Not started | - |
`;
const RM_AFTER = RM_BEFORE
  .replace('- [ ] **Phase 7: Visits** - visits', '- [x] **Phase 7: Visits** - visits (completed 2026-12-08)')
  .replace('**Plans**: 0/1 plans complete', '**Plans**: 1/1 plans complete')
  .replace('- [ ] 07-01-PLAN.md - book', '- [x] 07-01-PLAN.md - book')
  .replace('| 7. Visits | 0/1 | In Progress | - |', '| 7. Visits | 1/1 | Complete    | 2026-12-08 |');

test('the requirements hash holds when gsd-core completes the phase (verify-work → phase.complete)', () => {
  assert.notEqual(RM_AFTER, RM_BEFORE);
  const sec = roadmapPhaseSection(RM_BEFORE, '07');
  assert.equal(sec, '### Phase 7: Visits\n**Goal**: Users book visits\n**Depends on**: Nothing\n**Requirements**: VIS-01\n**Success Criteria**:\n  1. A user books');
  assert.equal(roadmapPhaseSection(RM_AFTER, '07'), sec, 'the same section after phase.complete');
  const main = repo(path.join(tmp(), 'complete'));
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), RM_BEFORE);
  const h = acceptSpec(main, pd, '07').hash;
  write(path.join(main, '.planning/ROADMAP.md'), RM_AFTER);
  assert.equal(acceptSpec(main, pd, '07').hash, h, 'the hash too');
  // the other shapes of the plans line gsd-core and older roadmaps write
  for (const l of ['**Plans:** 2/2 plans complete', 'Plans: 2 plans', '**Plans**: TBD']) {
    assert.equal(roadmapPhaseSection(RM_BEFORE.replace('**Plans**: 0/1 plans complete', l), '07'), sec, l);
  }
});

// ── the judge's answer ──────────────────────────────────────────────────────

const PICS = new Set(['a1-0.png', 'a1-4.png', 'a2-4.png']);
const JUDGE = `## Results

- A1 | pass | "Visit booked" shows | a1-4.png
- A2 | fail | 2020-01-01 was saved | walk/a2-4.png
- A3 | unclear | not on a screen | -

## Retry

None.
`;
const jopts = { ids: ['A1', 'A2', 'A3'], cannot: ['A3'], retry: true, pictures: PICS };

test('the judge\'s answer: one line per id, a picture for pass and fail, retry with new steps', () => {
  const j = acceptJudgeParse(JUDGE, jopts);
  assert.deepEqual(j.problems, []);
  assert.deepEqual(j.results, [
    { id: 'A1', verdict: 'pass', saw: '"Visit booked" shows', picture: 'a1-4.png' },
    { id: 'A2', verdict: 'fail', saw: '2020-01-01 was saved', picture: 'a2-4.png' },
    { id: 'A3', verdict: 'unclear', saw: 'not on a screen', picture: '' },
  ]);
  const probs = (text: string, o = jopts): string[] => acceptJudgeParse(text, o).problems;
  assert.ok(probs(JUDGE.replace(/- A3[^\n]*\n/, '')).includes('A3 has no result line'));
  assert.ok(probs(`${JUDGE.replace('## Retry', '- A9 | pass | x y z | a1-4.png\n\n## Retry')}`).some((x) => /A9 is not one of the lines/.test(x)));
  assert.ok(probs(JUDGE.replace('| a1-4.png', '| -')).some((x) => /A1: a pass names the picture/.test(x)));
  assert.ok(probs(JUDGE.replace('| a1-4.png', '| zz.png')).some((x) => /there is no zz\.png/.test(x)));
  assert.ok(probs(JUDGE.replace('| pass |', '| ok |')).some((x) => /"ok" is not a verdict/.test(x)));
  assert.ok(probs(JUDGE.replace('- A2 | fail', '- A1 | fail')).some((x) => /A1 has two result lines/.test(x)));
  assert.ok(probs(JUDGE.replace('| unclear | not on a screen |', '| retry | wrong words |')).some((x) => /A3 is a "cannot test" line/.test(x)));
  // a retry with its new steps
  const retry = JUDGE.replace('| fail | 2020-01-01 was saved | walk/a2-4.png', '| retry | the button is called Book | -').replace('None.', '### A2: A visit cannot be booked in the past\nreq: "A visit date is today or later"\nstart: /visits\n- click: Book\n');
  const r = acceptJudgeParse(retry, jopts);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.retries.map((x) => `${x.id} ${x.steps.map((s) => s.arg).join(',')}`), ['A2 Book']);
  assert.ok(probs(JUDGE.replace('| fail | 2020-01-01 was saved | walk/a2-4.png', '| retry | wrong | -')).some((x) => /A2 says retry, but there are no new steps/.test(x)));
  // the retry round: a second miss is unclear, never a retry
  const second = acceptJudgeParse(retry, { ...jopts, retry: false });
  assert.deepEqual(second.problems, []);
  assert.deepEqual(second.retries, []);
  assert.equal(second.results.find((x) => x.id === 'A2')?.verdict, 'unclear');
  assert.match(second.results.find((x) => x.id === 'A2')?.saw ?? '', /^a second miss: /);
});

test('the judge\'s answer: a scenario\'s pass or fail cites its own picture, never another scenario\'s', () => {
  const own = new Map([['A1', new Set(['a1-0.png', 'a1-4.png'])], ['A2', new Set(['a2-4.png'])]]);
  const o = { ...jopts, own };
  assert.deepEqual(acceptJudgeParse(JUDGE, o).problems, [], 'each cites its own');
  // A2's fail cites A1's picture: refused, so the reviewer is asked again (the send-back)
  const p = acceptJudgeParse(JUDGE.replace('walk/a2-4.png', 'a1-4.png'), o).problems;
  assert.deepEqual(p, ["A2: a1-4.png is a picture of another scenario: a fail names a picture of A2's own walk (a2-4.png)"]);
  // a pass too
  assert.ok(acceptJudgeParse(JUDGE.replace('| a1-4.png', '| a2-4.png'), o).problems.some((x) => /^A1: a2-4\.png is a picture of another scenario/.test(x)));
  // a scenario with no picture of its own can only be unclear
  const bare = new Map([['A1', new Set(['a1-0.png', 'a1-4.png'])], ['A2', new Set<string>()]]);
  assert.ok(acceptJudgeParse(JUDGE.replace('walk/a2-4.png', 'a1-4.png'), { ...jopts, own: bare }).problems.some((x) => /A2 has none: unclear/.test(x)));
  // a "cannot test" line may cite any picture of the walk
  assert.deepEqual(acceptJudgeParse(JUDGE.replace('| unclear | not on a screen | -', '| pass | the footer names the text messages | a1-0.png'), o).problems, []);
  // unset (an older caller): not asked
  assert.deepEqual(acceptJudgeParse(JUDGE.replace('walk/a2-4.png', 'a1-4.png'), jopts).problems, []);
});

test('the judge\'s answer: a scenario whose walk stopped early cannot pass (fail, unclear, or retry once)', () => {
  const o = { ...jopts, stopped: ['A1'] };
  const p = acceptJudgeParse(JUDGE, o).problems;
  assert.deepEqual(p, ['A1: its walk stopped before the end (a step could not be done): a pass is not an answer — fail when the thing is not there, unclear when the pictures do not settle it, retry when your steps were wrong']);
  assert.deepEqual(acceptJudgeParse(JUDGE.replace('| pass | "Visit booked" shows | a1-4.png', '| fail | no Save button | a1-4.png'), o).problems, [], 'a fail');
  assert.deepEqual(acceptJudgeParse(JUDGE.replace('| pass | "Visit booked" shows | a1-4.png', '| unclear | stopped early | -'), o).problems, [], 'unclear');
  assert.deepEqual(acceptJudgeParse(JUDGE, { ...jopts, stopped: ['A2'] }).problems, [], 'another scenario stopped: A1 may pass');
  assert.deepEqual(acceptJudgeParse(JUDGE, jopts).problems, [], 'unset: not asked');
  // a "cannot test" line is no walk: never stopped
  assert.deepEqual(acceptJudgeParse(JUDGE.replace('| unclear | not on a screen | -', '| pass | the footer names the text messages | a1-0.png'), { ...jopts, stopped: ['A3'] }).problems, []);
  // the brief says so
  const b = judgeBrief({ n: '7', ids: ['A1', 'A2', 'A3'], cannot: ['A3'], retry: true, room: '', stopped: ['A2'] });
  assert.ok(b.includes('A2 stopped before its end'), b);
  assert.ok(!judgeBrief({ n: '7', ids: ['A1'], cannot: [], retry: true, room: '' }).includes('stopped before'));
});

// ── the walk record ─────────────────────────────────────────────────────────

test('the walk: read from the runner\'s report, written, read back', () => {
  const report = `---\nstatus: failed\n---\n\n## Failures\n\n- C9 | A2 | 375 | step 3 click: Save | nothing on the screen is called "Save"\n\n## Walks\n\n- A1 | 375 | Booked | 3 | - | done\n- A2 | 375 | Past | 3 | - | stopped at step 3\n\n## Walk shots\n\n- A1 | 375 | 0 | start /visits | a1-0.png\n- A1 | 375 | 4 | see: Visit booked | a1-4.png\n- A2 | 375 | 3 | stopped: click: Save | a2-3.png\n`;
  const w = acceptWalkFromReport(report, new Map([['A1', 'h1'], ['A2', 'h2'], ['A3', 'h3']]));
  assert.deepEqual(w.map((x) => [x.id, x.done, x.stopped, x.pictures.map((p) => p.file).join(',')]), [
    ['A1', true, '', 'a1-0.png,a1-4.png'],
    ['A2', false, 'step 3 click: Save: nothing on the screen is called "Save"', 'a2-3.png'],
    ['A3', false, 'not walked', ''],
  ]);
  const f = write(path.join(tmp(), 'WALK.md'), acceptWalkText({ capture: 'cap1', width: 375, taken: 'now', walks: w }));
  const r = acceptWalkRead(f);
  assert.ok(r !== null);
  assert.equal(r.header.get('capture'), 'cap1');
  assert.equal(r.header.get('width'), '375');
  assert.deepEqual(r.walks.map((x) => [x.id, x.hash, x.done, x.pictures.length]), [['A1', 'h1', true, 2], ['A2', 'h2', false, 1], ['A3', 'h3', false, 0]]);
  assert.equal(r.walks[1]?.pictures[0]?.label, 'stopped: click: Save');
  // the check's code: is written when given, and absent otherwise
  assert.equal(acceptWalkRead(write(path.join(tmp(), 'WALK.md'), acceptWalkText({ capture: 'cap1', code: 'c1+l1', width: 375, taken: 'now', walks: w })))?.header.get('code'), 'c1+l1');
  assert.equal(r.header.get('code'), undefined);
});

test('the width: the first of the phase\'s first job, else 375; the secret names of the LAYOUT', () => {
  const d = tmp();
  const lay = (t: string): string => write(path.join(d, '07-LAYOUT.md'), t);
  assert.equal(acceptWidth(lay('user: x\n')), 375);
  assert.equal(acceptWidth(lay('## Tasks\n\n### T1: a\nstart: /a\nbudget: 2\nat: 1440, 768\n- click: x\n')), 768);
  lay('## Sign in\nstart: /login\n- fill: Email = {env:UAT_EMAIL}\n- fill: Password = {env:UAT_PASSWORD}\n\n## Tasks\n\n### T1: a\nstart: /a\nbudget: 1\n- fill: Key = {env:API_KEY}\n');
  assert.deepEqual(acceptSecretNames(path.join(d, '07-LAYOUT.md')).sort(), ['API_KEY', 'UAT_EMAIL', 'UAT_PASSWORD']);
});

// ── the briefs ──────────────────────────────────────────────────────────────

test('the briefs: a business owner who never saw the code; the strict answer forms', () => {
  const t = testsBrief({ n: '7', read: '07-SPEC.md', thin: false, domain: true, room: '', max: ACCEPT_MAX });
  assert.match(t, /one visible label or cell per "see:" line/i);
  assert.match(t, /check row position and relationships in the pictures/i);
  for (const s of ['business owner of phase 7', 'never seen its code', 'REQUIREMENTS.md', 'JOBS.md', 'PAGES.md', 'pictures/', 'domain/',
    'Work only there; open no other path', 'At most 15 scenarios', 'starts with UAT', 'never', '{env:…}', '## Scenarios', '### A1:', 'req: "', 'start: /',
    '## Cannot test on a screen', 'the way it most often goes wrong', 'Do not edit or create any file']) assert.ok(t.includes(s), s);
  for (const s of ACCEPT_STEPS) assert.ok(t.includes(s), s);
  assert.match(t, /Use the agreed requirements and their examples as the expected behavior/);
  for (const s of ['only for what a picture of these pages, at one screen size, can show', 'goes under "## Cannot test on a screen" once, with the\n  reason, never as a scenario', 'another device or screen size', 'color contrast', 'a production build']) assert.ok(t.includes(s), `not testable on a screen: ${s}`);
  assert.ok(!t.includes('requirements are thin'), 'a SPEC is not thin');
  assert.ok(testsBrief({ n: '7', read: 'ROADMAP', thin: true, domain: false, room: '/x/room', max: 15 }).includes('The requirements are thin'));
  assert.ok(testsBrief({ n: '7', read: 'ROADMAP', thin: true, domain: false, room: '/x/room', max: 15 }).includes('in the folder /x/room'));
  assert.ok(!testsBrief({ n: '7', read: 'x', thin: false, domain: false, room: '', max: 15 }).includes('domain/'), 'no knowledge base, no line');
  // the brief's own example parses
  const ex = t.slice(t.indexOf('## Scenarios'));
  assert.ok(acceptScenariosParse(ex).scenarios.length >= 1);

  const j = judgeBrief({ n: '7', ids: ['A1', 'A2', 'A3'], cannot: ['A3'], retry: true, room: '' });
  assert.match(j, /When the agreed requirement leaves the expected outcome open, say what remains unresolved\s+and mark the result unclear/);
  for (const s of ['business owner of phase 7', 'SCENARIOS.md', 'WALK.md', 'walk/', 'Never "it probably works"', 'A1, A2, A3', 'A3 is a "cannot test" line',
    '- pass —', '- fail —', '- retry —', '- unclear —', '## Results', '## Retry', '| a1-4.png']) assert.ok(j.includes(s), s);
  const j2 = judgeBrief({ n: '7', ids: ['A2'], cannot: [], retry: false, room: '' });
  assert.ok(!j2.includes('## Retry'), 'the retry round has no retry');
  assert.ok(j2.includes('a miss is unclear'));
  const sb = sendBack('BRIEF', 'my answer', ['A1 has no result line']);
  assert.ok(sb.startsWith('BRIEF'));
  assert.ok(sb.includes('- A1 has no result line') && sb.includes('my answer') && sb.includes('Answer again'));
});

// ── the room ────────────────────────────────────────────────────────────────

function allFiles(d: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) out.push(...allFiles(f));
    else out.push(f);
  }
  return out;
}

test('the room: the requirements, the jobs, the pages, the knowledge base and the pictures — no code, no path to the repo', () => {
  const main = repo(path.join(tmp(), 'room'));
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, 'src/app.ts'), 'export const secret = 1;\n');
  write(path.join(main, 'package.json'), '{}\n');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  write(path.join(main, '.planning/domain/INDEX.md'), `# Index\n\n- visits.md — visits (see ${main}/docs)\n`);
  write(path.join(main, '.planning/domain/notes/visits.md'), '# visits\n');
  write(path.join(pd, '07-SPEC.md'), `# Requirements\n\n1. A visit date is today or later. (from ${main}/docs/brief.md)\n`);
  write(path.join(pd, '07-01-PLAN.md'), 'the plan\n');
  write(path.join(pd, '07-01-SUMMARY.md'), 'the summary\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits, cart\nurl: http://localhost:{port:3000}\napp: apps/web\nsketch: .planning/sketches/001\n\n## Sign in\nstart: /login\n- fill: Password = {env:UAT_PASSWORD}\n\n## Tasks\n\n### T1: Book a visit\nstart: /visits\nbudget: 3\n- click: New visit\n');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n- /cart | 375 | ../escape.png\n\n## Walk shots\n\n- T1 | 375 | 1 | click: New visit | task-t1-375-1.png\n');
  write(path.join(pd, '07-SHOTS/visits-375-aaaaaa.png'), 'png1');
  write(path.join(pd, '07-SHOTS/task-t1-375-1.png'), 'png2');
  write(path.join(pd, '07-SHOTS/other.png'), 'not listed');
  const spec = acceptSpec(main, pd, '07');
  // the inputs, gathered from the phase as gsdt-accept run does; the room itself reads no phase folder
  const lay = path.join(pd, '07-LAYOUT.md');
  const jobs = layoutJobs(lay);
  const inputs = {
    label: 'phase 7', spec, user: jobs.user, jobs: jobs.jobs, pages: layoutPagesOf(lay), domainDir: path.join(main, '.planning/domain'),
    pictures: { dir: path.join(pd, '07-SHOTS'), list: checkPictures(path.join(pd, '07-UI-CHECK.md')) }, hide: [main],
  };
  const room = acceptRoomBuild(inputs);
  try {
    assert.ok(!path.relative(main, room).match(/^[^.]/), 'the room is outside the repo');
    const files = allFiles(room).map((f) => path.relative(room, f).split(path.sep).join('/')).sort();
    assert.deepEqual(files, ['JOBS.md', 'PAGES.md', 'PICTURES.md', 'REQUIREMENTS.md', 'domain/INDEX.md', 'domain/notes/visits.md', 'pictures/task-t1-375-1.png', 'pictures/visits-375-aaaaaa.png']);
    const text = allFiles(room).filter((f) => f.endsWith('.md')).map((f) => readFileSync(f, 'utf8')).join('\n');
    assert.ok(!text.includes(main), 'no path to the repo in any text');
    assert.ok(!text.includes('secret = 1') && !text.includes('the plan') && !text.includes('the summary'), 'no code, no plan, no summary');
    assert.ok(!/## Sign in|UAT_PASSWORD|\/login/.test(text), 'no sign-in');
    assert.ok(!/^url:|^app:|^sketch:|^budget:/m.test(text), 'no url, app, sketch or budget');
    const req = readFileSync(path.join(room, 'REQUIREMENTS.md'), 'utf8');
    assert.match(req, /Read from: 07-SPEC\.md/);
    assert.match(req, /today or later\. \(from <the project>\/docs\/brief\.md\)/);
    assert.match(req, /^# What was agreed for phase 7$/m);
    const jobs = readFileSync(path.join(room, 'JOBS.md'), 'utf8');
    assert.match(jobs, /^user: the receptionist$/m);
    assert.match(jobs, /### T1: Book a visit/);
    assert.match(readFileSync(path.join(room, 'PAGES.md'), 'utf8'), /^- \/visits\n- \/cart$/m);
    const pics = readFileSync(path.join(room, 'PICTURES.md'), 'utf8');
    assert.match(pics, /pictures\/visits-375-aaaaaa\.png — the page \/visits at 375px/);
    assert.match(pics, /pictures\/task-t1-375-1\.png — job T1 at 375px, after step 1 \(click: New visit\)/);
    assert.ok(!pics.includes('escape'), 'a picture name that leaves the folder is not copied');
  } finally {
    acceptRoomRemove(room);
  }
  assert.throws(() => statSync(room), 'the room is removed');
  // acceptRoomRemove never removes another folder
  acceptRoomRemove(main);
  assert.ok(statSync(main).isDirectory());

  // the judge's room: the scenarios, the walk and its pictures, no check pictures
  const t = acceptScenariosParse(ANSWER1);
  const walkDir = path.join(pd, '07-SHOTS/accept');
  write(path.join(walkDir, 'a1-4.png'), 'p');
  write(path.join(walkDir, 'a2-3.png'), 'p');
  const walk = acceptWalkRead(write(path.join(walkDir, 'WALK.md'), acceptWalkText({
    capture: 'cap1', width: 375, taken: 'now',
    walks: [
      { id: 'A1', hash: 'h', done: true, stopped: '', pictures: [{ n: 4, label: 'see: Visit booked', file: 'a1-4.png' }] },
      { id: 'A2', hash: 'h', done: false, stopped: 'step 3 click: Save: nothing is called "Save"', pictures: [{ n: 3, label: 'stopped: click: Save', file: 'a2-3.png' }] },
    ],
  })));
  assert.ok(walk !== null);
  const room2 = acceptRoomBuild({ ...inputs, judge: { tests: t, walk, walkDir } });
  try {
    const files = allFiles(room2).map((f) => path.relative(room2, f).split(path.sep).join('/')).sort();
    assert.deepEqual(files, ['JOBS.md', 'PAGES.md', 'REQUIREMENTS.md', 'SCENARIOS.md', 'WALK.md', 'domain/INDEX.md', 'domain/notes/visits.md', 'walk/a1-4.png', 'walk/a2-3.png']);
    const w = readFileSync(path.join(room2, 'WALK.md'), 'utf8');
    assert.match(w, /## A2\n\nStopped: step 3 click: Save/);
    assert.match(w, /- walk\/a1-4\.png — after step 4: see: Visit booked/);
    assert.match(readFileSync(path.join(room2, 'SCENARIOS.md'), 'utf8'), /- A3: "The patient gets a text message"/);
    assert.ok(!allFiles(room2).filter((f) => f.endsWith('.md')).some((f) => readFileSync(f, 'utf8').includes(main)));
  } finally {
    acceptRoomRemove(room2);
  }
});

test('the briefs: with no personas file, byte-identical to before; with one, the people and their world', () => {
  const sha = (x: string): string => createHash('sha256').update(x).digest('hex');
  const tIn = { n: '7', read: '07-SPEC.md', thin: false, domain: true, room: '/r', max: 15, reqIds: ['R1', 'R2'] };
  const jIn = { n: '7', ids: ['A1', 'A2', 'A3'], cannot: ['A3'], retry: true, room: '/r', stopped: ['A2'], already: ['A1'] };
  // the hashes of the briefs as they were before the personas (docs/plan-film.md §5)
  assert.equal(sha(testsBrief(tIn)), '35ea019f9858f3f26b8e5495d26b4a8157d193a59380d1e0305f13fd0fc1c18c', 'run 1: unchanged without the file');
  assert.equal(sha(testsBrief({ ...tIn, personas: false })), '35ea019f9858f3f26b8e5495d26b4a8157d193a59380d1e0305f13fd0fc1c18c');
  assert.equal(sha(judgeBrief(jIn)), 'b3f9f7d8b3adb027cfaee803ab7b15bfa71e8d93fd44e5ac1b9bfcaf1569ad67', 'run 2: unchanged without the file');
  assert.equal(sha(judgeBrief({ ...jIn, personas: false })), 'b3f9f7d8b3adb027cfaee803ab7b15bfa71e8d93fd44e5ac1b9bfcaf1569ad67');
  const t = testsBrief({ ...tIn, personas: true });
  assert.ok(t.includes('- PERSONAS.md — the people who use the app, and their world'), 'listed with the room\'s files');
  const flat = t.replace(/\s+/g, ' ');
  for (const s of ['act as the person the scenario is about', 'take a name, a place or a figure from their world', 'instead of inventing one', 'Only the requirements decide pass or fail, never PERSONAS.md']) assert.ok(flat.includes(s), s);
  assert.ok(t.includes('starts with UAT'), 'a record the test makes is still marked');
  const ex = t.slice(t.indexOf('## Scenarios'));
  assert.ok(acceptScenariosParse(ex).scenarios.length >= 1, 'the example still parses');
  const j = judgeBrief({ ...jIn, personas: true });
  assert.ok(j.includes('PERSONAS.md — the people who use the app, and their world'));
  assert.ok(j.replace(/\s+/g, ' ').includes('Only the requirements decide pass or fail, never PERSONAS.md'));
});

test('the room: the personas file goes in when it is filled, and only then', () => {
  const main = repo(path.join(tmp(), 'proom'));
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A visit date is today or later.\n');
  const spec = acceptSpec(main, pd, '07');
  const base = { label: 'phase 7', spec, user: 'Mona', jobs: '', pages: ['/visits'], domainDir: '', pictures: { dir: pd, list: [] }, hide: [main] };
  const names = (room: string): string[] => allFiles(room).map((f) => path.relative(room, f).split(path.sep).join('/')).sort();
  const none = acceptRoomBuild(base);
  try {
    assert.deepEqual(names(none), ['JOBS.md', 'PAGES.md', 'PICTURES.md', 'REQUIREMENTS.md'], 'no file: as before');
  } finally {
    acceptRoomRemove(none);
  }
  const pf = write(path.join(main, '.planning/PERSONAS.md'), `# Personas\n\n## People\n- Mona: front-desk lead at Green Valley Clinic — jobs: books visits; device: office computer; language: en\n\n## World\n- clinic: Green Valley Clinic, 14 Garden Road (see ${main}/docs)\n`);
  const room = acceptRoomBuild({ ...base, personas: pf });
  try {
    assert.deepEqual(names(room), ['JOBS.md', 'PAGES.md', 'PERSONAS.md', 'PICTURES.md', 'REQUIREMENTS.md']);
    const t = readFileSync(path.join(room, 'PERSONAS.md'), 'utf8');
    assert.match(t, /^- Mona: front-desk lead at Green Valley Clinic/m);
    assert.ok(!t.includes(main) && t.includes('(see <the project>/docs)'), 'scrubbed like the other files');
  } finally {
    acceptRoomRemove(room);
  }
  const gone = acceptRoomBuild({ ...base, personas: path.join(main, 'nope.md') });
  try {
    assert.ok(!names(gone).includes('PERSONAS.md'), 'a file that is not there is not copied');
  } finally {
    acceptRoomRemove(gone);
  }
  // what gsdt-accept gives the room: the file only when personasState is ok
  assert.equal(acceptPersonasFile(main), pf);
  write(pf, PERSONAS_STUB_TEXT);
  assert.equal(acceptPersonasFile(main), '', 'the stub is not given');
  assert.equal(acceptPersonasFile(path.join(tmp(), 'none')), '', 'no file');
});

// ── the reviewer's run ──────────────────────────────────────────────────────

for (const reviewer of ['codex', 'claude']) {
  test(`acceptAsk: rejects a complete-looking answer from ${reviewer} after a nonzero exit`, () => {
    const room = tmp();
    write(path.join(room, reviewer), `#!/usr/bin/env node
const output = process.argv.indexOf('-o');
const answer = ${JSON.stringify(ANSWER1)};
if (output >= 0) require('node:fs').writeFileSync(process.argv[output + 1], answer);
else process.stdout.write(answer);
if (process.env.TEST_REVIEWER_EXIT === '9') process.stderr.write('private provider detail\\n');
process.exitCode = Number(process.env.TEST_REVIEWER_EXIT);
`, 0o755);
    const ask = () => acceptAsk(reviewer, room, 'Test the screen', { readRoots: [], codexLegacy: true }, [], 'Try the fallback');
    withEnv({ PATH: `${room}${path.delimiter}${process.env.PATH}`, TEST_REVIEWER_EXIT: '9' }, () => {
      assert.throws(ask, (e: unknown) => e instanceof AcceptCannot
        && e.reason === 'reviewer-failed'
        && e.detail === `${reviewer} did not complete the review (exit 9)`
        && e.next === 'Try the fallback');
    });
    withEnv({ PATH: `${room}${path.delimiter}${process.env.PATH}`, TEST_REVIEWER_EXIT: '0' }, () => {
      assert.equal(ask(), ANSWER1);
    });
  });
}

test('reviewerRun: the gap review is unchanged; in a room the wall is harder', () => {
  assert.deepEqual(reviewerRun('codex', '/wt', '/o.md'), { cmd: 'codex', args: ['exec', '--ephemeral', '-s', 'read-only', '-C', '/wt', '--skip-git-repo-check', '-o', '/o.md', '-'], env: {}, output: 'file' });
  assert.deepEqual(reviewerRun('claude', '/wt', '/o.md')?.args, ['--tools', 'Read,Grep,Glob', '-p', '-']);
  assert.equal(reviewerRun('agy', '/wt', '/o.md'), null);
  assert.equal(reviewerRun('custom', '/room', '/o.md', { readRoots: [], codexLegacy: false }), null);
  const c = reviewerRun('codex', '/tmp/gsdt-room-x', '/o.md', { readRoots: ['/opt/codex/bin'], codexLegacy: false });
  assert.deepEqual(c?.args, [
    'exec', '--ephemeral',
    '-c', 'default_permissions="gsdt_room"',
    '-c', 'permissions.gsdt_room.filesystem={":minimal"="read", "/tmp/gsdt-room-x"="read", "/opt/codex/bin"="read"}',
    '-c', 'permissions.gsdt_room.network.enabled=false',
    '-C', '/tmp/gsdt-room-x', '--skip-git-repo-check', '-o', '/o.md', '-',
  ]);
  assert.ok(!c?.args.includes('-s'), 'no -s: Codex would take the old sandbox over the profile');
  // the user's config sets sandbox_mode: Codex ignores profiles, so read-only as in the gap review
  assert.deepEqual(reviewerRun('codex', '/room', '/o.md', { readRoots: [], codexLegacy: true })?.args.slice(0, 4), ['exec', '--ephemeral', '-s', 'read-only']);
  // the user's own MCP servers stay off in the room: one inline table (it merges into the user's;
  // a dotted -c path cannot name "a.b"); none named: no -c at all
  const m = reviewerRun('codex', '/room', '/o.md', { readRoots: [], codexLegacy: false, mcpOff: ['github', 'a.b', 'github'] });
  assert.deepEqual(m?.args.slice(-10), ['-c', 'permissions.gsdt_room.network.enabled=false', '-c', 'mcp_servers={"github"={enabled=false},"a.b"={enabled=false}}', '-C', '/room', '--skip-git-repo-check', '-o', '/o.md', '-']);
  assert.deepEqual(reviewerRun('codex', '/room', '/o.md', { readRoots: [], codexLegacy: true, mcpOff: ['github'] })?.args, ['exec', '--ephemeral', '-s', 'read-only', '-c', 'mcp_servers={"github"={enabled=false}}', '-C', '/room', '--skip-git-repo-check', '-o', '/o.md', '-'], 'with sandbox_mode too');
  assert.ok(!reviewerRun('codex', '/room', '/o.md', { readRoots: [], codexLegacy: false, mcpOff: [] })?.args.some((a) => a.startsWith('mcp_servers')));
  const cl = reviewerRun('claude', '/room', '/o.md', { readRoots: [], codexLegacy: false, mcpOff: ['github'] });
  assert.deepEqual(cl?.args, ['--restricted', '--strict-mcp-config', '--permission-prompts', 'none', '--tools', 'Read,Grep,Glob', '-p', '-']);
  assert.deepEqual(cl?.env, { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' });
});

test('the wall check: codex sandbox -P with the run\'s own permission lines', () => {
  const lines = roomPermissionArgs('/tmp/gsdt-room-x', ['/opt/codex/bin', '', '/tmp/gsdt-room-x']);
  assert.deepEqual(lines, ['-c', 'permissions.gsdt_room.filesystem={":minimal"="read", "/tmp/gsdt-room-x"="read", "/opt/codex/bin"="read"}', '-c', 'permissions.gsdt_room.network.enabled=false']);
  const chk = roomWallCheckArgv('/tmp/gsdt-room-x', ['/opt/codex/bin'], ['cat', '/tmp/gsdt-wallprobe-y/probe.txt']);
  assert.deepEqual(chk, ['sandbox', '-P', 'gsdt_room', ...roomPermissionArgs('/tmp/gsdt-room-x', ['/opt/codex/bin']), '-C', '/tmp/gsdt-room-x', '--', 'cat', '/tmp/gsdt-wallprobe-y/probe.txt']);
  // the run carries exactly the same lines, so what is checked is what runs
  const run = reviewerRun('codex', '/tmp/gsdt-room-x', '/o.md', { readRoots: ['/opt/codex/bin'], codexLegacy: false })?.args ?? [];
  const at = run.indexOf(lines[1] as string);
  assert.deepEqual(run.slice(at - 1, at + 3), lines);
  assert.ok(!chk.some((a) => a.startsWith('default_permissions')), 'sandbox names the profile with -P');
});

test('codexMcpNames: every MCP server a Codex config.toml defines', () => {
  const conf = [
    'model = "gpt-5"',
    'sandbox_mode = "workspace-write"',
    '[mcp_servers.github]',
    'command = "gh-mcp"',
    '[mcp_servers.github.env]',
    'TOKEN = "x"',
    '[ mcp_servers . "a.b" ]   # quoted, with a dot',
    'command = "x"',
    '[mcp_servers]',
    'inline = { command = "y" }',
    'dotted.command = "z"',
    '[profiles.fast]',
    'mcp_servers = "not a server"',
    '[other]',
    'x = 1',
  ].join('\n');
  assert.deepEqual(codexMcpNames(conf), ['github', 'a.b', 'inline', 'dotted']);
  assert.deepEqual(codexMcpNames('mcp_servers.top.command = "t"\n'), ['top'], 'a top-level dotted key');
  assert.deepEqual(codexMcpNames('model = "x"\n'), []);
  assert.deepEqual(codexMcpNames(''), []);
});

test('acceptCoverage: how much was judged on a screen, and the warning when unclear beats judged', () => {
  const r = (v: string[]): { verdict: string }[] => v.map((verdict) => ({ verdict }));
  const real = r([...Array(12).fill('pass'), ...Array(16).fill('unclear')]);
  const c = acceptCoverage(real);
  assert.equal(c.line, '12 of 28 judged on a screen; 16 not judged: the user checks them in verify-work');
  assert.equal(c.warning, 'more lines are unclear (16) than were judged on a screen (12): no line failed, but most of what was agreed was not seen working on a screen');
  assert.equal(acceptCoverage(r(['pass', 'fail', 'unclear'])).warning, '', 'not more unclear than judged');
  // 3 fail + 1 unclear: lines did fail, and most WERE judged — no warning, never "no line failed"
  const f3 = acceptCoverage(r(['fail', 'fail', 'fail', 'unclear']));
  assert.equal(f3.line, '3 of 4 judged on a screen; 1 not judged: the user checks them in verify-work');
  assert.equal(f3.warning, '');
  // a fail with most lines unclear: warned, without "no line failed"
  assert.equal(acceptCoverage(r(['fail', 'unclear', 'unclear'])).warning, 'more lines are unclear (2) than were judged on a screen (1): most of what was agreed was not seen working on a screen');
  // all unclear (the no-walk result): 0 of N, warned
  const none = acceptCoverage(r(['unclear', 'unclear']));
  assert.equal(none.line, '0 of 2 judged on a screen; 2 not judged: the user checks them in verify-work');
  assert.equal(none.warning, 'more lines are unclear (2) than were judged on a screen (0): no line failed, but most of what was agreed was not seen working on a screen');
  // mostly pass: no warning
  assert.equal(acceptCoverage(r(['pass', 'pass', 'pass', 'unclear'])).warning, '');
  // as many unclear as judged: not "most", no warning
  assert.equal(acceptCoverage(r(['pass', 'unclear'])).warning, '');
  assert.equal(acceptCoverage(r(['pass', 'pass'])).line, '2 of 2 judged on a screen', 'nothing unclear: no second half');
  assert.equal(acceptCoverage(r(['pass', 'unclear']), 'check them by hand').line, '1 of 2 judged on a screen; 1 not judged: check them by hand');
  assert.equal(acceptCoverage(r(['pass', 'unclear', 'unclear'])).warning !== '', true);
  assert.equal(acceptStatusOf(real as never), 'passed', 'the status is unchanged: no fail line is a pass');
});

test('the sheet: the owner test on top, escaped, only for this capture', () => {
  const pd = path.join(tmp(), 'sheet');
  const F = acceptFiles(pd, '07');
  write(F.check, '---\nstatus: passed\ncapture: cap1\n---\n');
  assert.equal(acceptSheetBlock(pd, '07'), '', 'no file');
  write(F.acc, acceptText({ ...W0, capture: 'cap1', owner: [{ id: 'A2', text: 'accepted 2026-12-09 Mo: <back-office>' }] }));
  write(`${F.walkDir}/a2-4.png`, 'png');
  const b = acceptSheetBlock(pd, '07');
  assert.ok(b.startsWith(ACCEPT_SHEET_START) && b.trimEnd().endsWith(ACCEPT_SHEET_END));
  assert.match(b, /codex played the business owner and never saw the code \(07-SPEC\.md\): 1 pass, 1 fail, 1 unclear\./);
  assert.match(b, /fail<\/b> · A2 A visit cannot be booked in the past — 2020-01-01 was saved \(<a href="accept\/a2-4\.png">a2-4\.png<\/a>\) — <b>accepted by the owner:<\/b> accepted 2026-12-09 Mo: &lt;back-office&gt;/);
  assert.match(b, /pass<\/b> · A1 A visit is booked for a known patient — &quot;Visit booked&quot; shows \(a1-4\.png\)/, 'a picture not on disk: named, not linked');
  assert.ok(!b.includes('<back-office>'));
  write(F.check, '---\nstatus: passed\ncapture: cap2\n---\n');
  assert.equal(acceptSheetBlock(pd, '07'), '', 'another capture');
  write(F.check, '---\nstatus: passed\ncapture: cap1\n---\n');
  write(F.acc, acceptText({ ...W0, capture: 'cap1', status: 'passed' }));
  assert.equal(acceptSheetBlock(pd, '07'), '', 'a file that does not count');
  // apply: under the status line, replaced on the next call, removed by ''
  const page = '<body>\n<h1>x</h1>\n<p><span class="status">passed</span></p>\n<p>rest</p>\n</body>\n';
  const one = acceptSheetApply(page, `${ACCEPT_SHEET_START}\nA\n${ACCEPT_SHEET_END}\n`);
  assert.equal(one, '<body>\n<h1>x</h1>\n<p><span class="status">passed</span></p>\n<!-- gsdt-accept:start -->\nA\n<!-- gsdt-accept:end -->\n<p>rest</p>\n</body>\n');
  assert.equal(acceptSheetApply(one, `${ACCEPT_SHEET_START}\nB\n${ACCEPT_SHEET_END}\n`), one.replace('\nA\n', '\nB\n'));
  assert.equal(acceptSheetApply(one, ''), page);
  assert.equal(acceptSheetApply('<html><body>\n<p>x</p>', `${ACCEPT_SHEET_START}\n`), `<html><body>\n${ACCEPT_SHEET_START}\n<p>x</p>`, 'no status line: right after <body>');
});

// ── nothing to test against (the step could never become ok) ────────────────

test('acceptStep: no <P>-SPEC.md and no roadmap section → none (no-requirements), never a loop', () => {
  const main = repo(path.join(tmp(), 'noreqs'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n');
  // no ROADMAP.md at all
  let s = acceptStep(main, pd, '07', main);
  assert.deepEqual([s.state, s.open, s.noRequirements], ['none', false, true]);
  assert.equal(s.why, 'nothing to test against: no 07-SPEC.md and no section for the phase in .planning/ROADMAP.md');
  // a roadmap without the phase's section: still none
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n- [ ] **Phase 7: Visits**\n\n### Phase 8: Other\n\n**Goal**: x\n');
  assert.equal(acceptStep(main, pd, '07', main).state, 'none');
  // an empty SPEC is no requirements either
  write(path.join(pd, '07-SPEC.md'), '\n');
  assert.equal(acceptStep(main, pd, '07', main).noRequirements, true);
  // the section: missing (the step opens)
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  s = acceptStep(main, pd, '07', main);
  assert.equal(s.state, 'missing');
  assert.equal(s.noRequirements, undefined);
  // a SPEC alone: missing too
  rmSync(path.join(main, '.planning/ROADMAP.md'));
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A visit date is today or later.\n');
  assert.equal(acceptStep(main, pd, '07', main).state, 'missing');
  // the conditions before it still answer first (no screens)
  rmSync(path.join(pd, '07-SPEC.md'));
  rmSync(path.join(pd, '07-LAYOUT.md'));
  assert.match(acceptStep(main, pd, '07', main).why, /no screens/);
});

// ── doctor T040 for a merged phase: only a file that says it failed ─────────

test('acceptMergedFailed: only a fail line with no owner line; never status: error, missing or stale', () => {
  const main = repo(path.join(tmp(), 'merged'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: cap1\n---\n');
  write(path.join(pd, '07-UI-REVIEW.md'), 'review\n');
  const F = acceptFiles(pd, '07');
  const spec = acceptSpec(main, pd, '07').hash;
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'no file: landed before the step — no debt');
  write(F.acc, acceptText({ ...W0, spec, capture: 'cap0' }));
  assert.deepEqual(acceptMergedFailed(main, pd, '07', main), { ids: ['A2'], why: 'failed: A2 A visit cannot be booked in the past' }, 'a fail line, even when stale');
  write(F.acc, acceptText({ ...W0, spec, owner: [{ id: 'A2', text: 'accepted 2026-12-09 Mo: fine' }] }));
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'the owner accepted it');
  write(F.acc, acceptText({ ...W0, status: 'error', reason: 'walk', error: 'sign-in failed', results: [] }));
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'status: error: a test that could not run never ran — no debt');
  write(F.acc, acceptText({ ...W0, spec, status: 'passed', results: RESULTS.filter((r) => r.verdict !== 'fail') }));
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'passed');
  write(F.acc, 'status: retry\n');
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'a file that does not count (missing) is no debt');
  write(F.acc, acceptText({ ...W0, spec }));
  write(path.join(main, '.gsd.conf'), 'base = develop\nacceptance = off\n');
  assert.equal(acceptMergedFailed(main, pd, '07', main), null, 'acceptance = off');
});

// ── the audit (docs/plan-acceptance.md §8) ──────────────────────────────────

test('acceptUrlLocal: this machine by its host (new URL), never a prefix', () => {
  const local = ['http://localhost', 'http://localhost:3000/', 'https://LOCALHOST:8443/x', 'http://127.0.0.1', 'http://127.0.0.1:5173/app', 'http://[::1]', 'http://[::1]:3000/'];
  for (const u of local) assert.equal(acceptUrlLocal(u).local, true, u);
  const remote = [
    'http://localhost.example.com', 'http://localhost.example.com:3000', 'http://127.0.0.1.example.com', 'http://127.0.0.1.nip.io',
    'https://app.example.com', 'http://localhost@evil.example.com/', 'http://evil.example.com/?localhost', 'http://evil.example.com/#127.0.0.1',
    'http://10.0.0.5:3000', 'http://192.168.1.2', 'http://[::2]', 'http://localhost.', 'ftp://localhost/', 'file:///tmp/x', 'localhost:3000', 'not a url', '',
  ];
  for (const u of remote) assert.equal(acceptUrlLocal(u).local, false, u);
  assert.equal(acceptUrlLocal('http://localhost.example.com:3000').host, 'localhost.example.com');
  assert.equal(acceptUrlLocal('http://[::1]:3000').host, '[::1]');
  assert.equal(acceptUrlLocal('nope').host, '');
});

test('acceptAuditInputs: the three forms, and each refused combination', () => {
  const main = repo(path.join(tmp(), 'audit'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n\n### Phase 8: Old\n\n**Goal**: old screens\n');
  const LAYOUT = 'user: the receptionist\npages: /visits\nurl: http://localhost:3000\n\n## Sign in\nstart: /login\n- fill: Password = {env:UAT_PW}\n- click: Sign in\n';
  write(path.join(pd, '07-LAYOUT.md'), LAYOUT);
  write(path.join(main, '.planning/phases/08-old/08-PLAN.md'), 'x\n');
  const elsewhere = tmp();
  const pages = write(path.join(elsewhere, 'pages.md'), LAYOUT);
  const reqs = write(path.join(elsewhere, 'reqs.md'), '# What we want\n\n1. A visit is booked for today or later.\n');
  const ask = (o: Partial<Parameters<typeof acceptAuditInputs>[0]>): ReturnType<typeof acceptAuditInputs> => acceptAuditInputs({ checkout: main, phase: '', file: '', reqs: '', cwd: elsewhere, ...o });
  const no = (o: Partial<Parameters<typeof acceptAuditInputs>[0]>, code: number, reason: string, msg: RegExp): void => {
    const r = ask(o);
    assert.equal(r.ok, false, JSON.stringify(o));
    if (r.ok) return;
    assert.deepEqual([r.code, r.reason], [code, reason], `${JSON.stringify(o)}: ${r.error}`);
    assert.match(r.error, msg);
  };
  // --phase <N>: its roadmap section (no SPEC), its own LAYOUT
  let r = ask({ phase: '7' });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual([r.form, r.n, r.p, r.label, r.pages], ['phase', '7', '07', 'phase 7', path.join(pd, '07-LAYOUT.md')]);
    assert.match(r.spec.text, /book visits/);
    assert.equal(r.spec.thin, true);
  }
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A visit date is today or later.\n');
  r = ask({ phase: '07' });
  assert.ok(r.ok && r.spec.read === '07-SPEC.md' && r.spec.thin === false, 'the SPEC first; 07 = 7');
  // <file> --reqs <file>: no phase, any folder (relative to cwd)
  r = ask({ checkout: '', file: 'pages.md', reqs: 'reqs.md' });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual([r.form, r.n, r.p, r.pd, r.label, r.pages], ['file', '', '', '', 'these screens', pages]);
    assert.deepEqual([r.spec.read, r.spec.thin], ['reqs.md', false]);
    assert.match(r.spec.hash, /^[0-9a-f]{64}$/);
  }
  // --phase <N> <file>: the phase's requirements, the page file
  r = ask({ phase: '7', file: pages });
  assert.ok(r.ok && r.form === 'phase+file' && r.pages === pages && r.spec.read === '07-SPEC.md');
  // a closed phase older than the UI gates: no LAYOUT → its own page file
  no({ phase: '8' }, 3, 'no-pages', /phase 8 has no 08-LAYOUT\.md \(it is older than the UI gates\): write a page file .* gsdt-accept audit --phase 8 <file>/);
  r = ask({ phase: '8', file: pages });
  assert.ok(r.ok && r.spec.read.startsWith('.planning/ROADMAP.md'), 'then the roadmap section, the page file');
  // refused: the command line (64)
  no({}, 64, 'usage', /audit needs --phase <N>, or a page file and --reqs <reqs-file>/);
  no({ reqs: reqs }, 64, 'usage', /--reqs needs a page file/);
  no({ file: pages }, 64, 'usage', /a page file needs the requirements to test against/);
  no({ phase: '7', reqs: reqs }, 64, 'usage', /--reqs and --phase do not go together/);
  no({ phase: '7', file: pages, reqs: reqs }, 64, 'usage', /--reqs and --phase do not go together/);
  no({ phase: '7x' }, 64, 'usage', /invalid phase number: 7x/);
  // refused: it cannot run (3)
  no({ phase: '9' }, 3, 'no-phase', /no \.planning\/phases\/ folder for phase 9/);
  no({ checkout: '', phase: '7' }, 3, 'no-phase', /needs the project's checkout/);
  no({ file: pages, reqs: 'nope.md' }, 3, 'no-requirements', /--reqs: no such file: nope\.md/);
  no({ file: pages, reqs: write(path.join(elsewhere, 'empty.md'), '\n') }, 3, 'no-requirements', /is empty/);
  no({ file: 'nope.md', reqs: reqs }, 3, 'no-pages', /no such page file: nope\.md/);
  write(path.join(main, '.planning/phases/09-none/09-LAYOUT.md'), LAYOUT);
  no({ phase: '9' }, 3, 'no-requirements', /phase 9: nothing to test against: no 09-SPEC\.md and no section/);
  no({ file: write(path.join(elsewhere, 'bad.md'), 'url: http://localhost:3000\npages: /a\n\n## Tasks\n\n### T1: x\n- click: y\n'), reqs }, 3, 'pages', /bad\.md cannot be walked/);
  no({ file: write(path.join(elsewhere, 'none.md'), 'url: http://localhost:3000\nuser: x\n'), reqs }, 3, 'pages', /names no page/);
});

test('acceptFixesText: one item per fail line (requirement, what was seen, picture); none says so; an error has no item', () => {
  const tests = acceptScenariosParse(ANSWER1);
  const fx = acceptFixesText({ label: 'phase 7', cmd: 'gsdt-accept audit --phase 7 --out /tmp/x', date: '2026-12-09', results: RESULTS, tests, picDir: 'walk' });
  assert.match(fx, /^# Fixes from the owner test: phase 7\n\nWritten by `gsdt-accept audit --phase 7 --out \/tmp\/x` on 2026-12-09\./);
  const items = fx.split('\n').filter((l) => /^- /.test(l));
  assert.deepEqual(items, ['- A2 A visit cannot be booked in the past — requirement: "A visit date is today or later" — seen: 2020-01-01 was saved — picture: walk/a2-4.png']);
  assert.match(fx, /gsdt-batch --file/);
  const none = acceptFixesText({ label: 'these screens', cmd: 'c', date: 'd', results: RESULTS.filter((r) => r.verdict !== 'fail'), tests, picDir: 'walk' });
  assert.match(none, /No fail line: the reviewer saw nothing to fix \(1 pass, 1 unclear/);
  assert.equal(none.split('\n').filter((l) => /^[-*] |^[0-9]+\. /.test(l)).length, 0, 'no item: a batch takes nothing');
  const e = acceptFixesText({ label: 'x', cmd: 'c', date: 'd', results: [], tests: null, picDir: 'walk', error: 'reason=app: nothing answers' });
  assert.match(e, /could not run \(reason=app: nothing answers\), so nothing is known/);
  assert.equal(e.split('\n').filter((l) => /^[-*] |^[0-9]+\. /.test(l)).length, 0);
});

test('an audit\'s files: they name the audit, no owner section, no phase prefix', () => {
  const t = acceptText({ ...W0, by: 'gsdt-accept audit pages.md --reqs reqs.md --out /tmp/a', label: 'these screens', n: '', p: '' });
  assert.match(t, /^# Owner test \(audit\): these screens$/m);
  assert.match(t, /Written by `gsdt-accept audit pages\.md --reqs reqs\.md --out \/tmp\/a` — an audit: it gates nothing/);
  assert.match(t, /scenarios in ACCEPTANCE-TESTS\.md/);
  assert.doesNotMatch(t, /## Owner|overrule|gsdt-accept run/);
  assert.equal(acceptanceProblem(write(path.join(tmp(), 'ACCEPTANCE.md'), t)), null, 'it counts as a result file');
  const e = acceptText({ ...W0, status: 'error', reason: 'app', error: 'nothing answers', results: [], by: 'gsdt-accept audit --phase 7', label: 'phase 7' });
  assert.match(e, /Fix the cause, then run `gsdt-accept audit --phase 7` again\./);
  const tt = acceptTestsText({ n: '', spec: 's', reviewer: 'codex', date: 'd', scenarios: acceptScenariosParse(ANSWER1).scenarios, cannot: [], by: 'gsdt-accept audit x', label: 'these screens' });
  assert.match(tt, /^# Owner test \(audit\): these screens — the scenarios$/m);
  assert.match(tt, /in a browser by `gsdt-accept audit x`/);
  // the briefs: an audit with no phase is not "phase "
  assert.match(testsBrief({ n: '', label: 'these screens', read: 'reqs.md', thin: false, domain: false, room: '', max: ACCEPT_MAX }), /^You are the business owner of a product, and these screens are yours to test\./);
  assert.match(testsBrief({ n: '7', read: '07-SPEC.md', thin: false, domain: false, room: '', max: ACCEPT_MAX }), /^You are the business owner of phase 7 of a product\./, 'run: unchanged');
  assert.match(judgeBrief({ n: '', label: 'these screens', ids: ['A1'], cannot: [], retry: true, room: '' }), /^You are the business owner of a product, and these screens/);
});

// ── the check's code: (an old pass is not reused after the code changed) ────

test('acceptCodeSame: a file with no code: line is current; with one, compared as uiCheckState does', () => {
  assert.equal(acceptCodeSame('', 'c2+l2'), true, 'no line: written before it existed, never pulled back');
  assert.equal(acceptCodeSame('c1+l1', 'c1+l1'), true);
  assert.equal(acceptCodeSame('c1+l1', 'c2+l1'), false, 'other code');
  assert.equal(acceptCodeSame('c1+l1', 'c1+l2'), false, 'another LAYOUT');
  assert.equal(acceptCodeSame('c1', 'c1+l2'), true, 'an older check with no +: the code hash only');
  assert.equal(acceptCodeSame('c1+l1', 'c1'), true);
  assert.equal(acceptCodeSame('c1', 'c2'), false);
  assert.equal(acceptCodeSame('c1+l1', ''), false, 'the check has no code: any more');
});

test('acceptStep and acceptStage: a code: line that is not the check\'s is stale (same pictures, changed code)', () => {
  const main = repo(path.join(tmp(), 'code'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  const F = acceptFiles(pd, '07');
  const check = (code: string): void => void write(F.check, `---\nstatus: passed\ncapture: cap1\ncode: ${code}\n---\n`);
  const spec = acceptSpec(main, pd, '07');
  const okRes = RESULTS.filter((r) => r.verdict !== 'fail');
  const put = (w: Partial<AcceptWrite>): void => void write(F.acc, acceptText({ ...W0, spec: spec.hash, status: 'passed', results: okRes, ...w }));
  check('c1+l1');
  put({ code: 'c1+l1' });
  assert.match(readFileSync(F.acc, 'utf8'), /^capture: cap1\ncode: c1\+l1\nspec: /m, 'the line, after capture:');
  assert.equal(acceptStep(main, pd, '07', main).state, 'ok');
  // the check ran again on changed code; its pictures are byte-identical (the same capture)
  check('c2+l1');
  const st = acceptStep(main, pd, '07', main);
  assert.equal(st.state, 'stale');
  assert.match(st.why, /tested older code/);
  assert.equal(acceptSheetBlock(pd, '07'), '', 'the sheet shows no stale result');
  // a file from before the line: current, never pulled back
  put({});
  assert.doesNotMatch(readFileSync(F.acc, 'utf8'), /^code:/m);
  assert.equal(acceptStep(main, pd, '07', main).state, 'ok');
  // an older check (no +): the code hash only
  put({ code: 'c2+l9' });
  check('c2');
  assert.equal(acceptStep(main, pd, '07', main).state, 'ok');

  // acceptStage: the walk and the results are done again for other code
  check('c2+l1');
  const P = acceptPaths(F);
  const t = acceptScenariosParse(ANSWER1);
  write(F.tests, acceptTestsText({ n: '7', spec: spec.hash, reviewer: 'codex', date: 'd', scenarios: t.scenarios, cannot: t.cannot }));
  const walks = t.scenarios.map((x) => ({ id: x.id, hash: scenarioHash(x), done: true, stopped: '', pictures: [{ n: 1, label: 'x', file: `${x.id.toLowerCase()}-1.png` }] }));
  write(F.walk, acceptWalkText({ capture: 'cap1', code: 'c1+l1', width: 375, taken: 'now', walks }));
  put({ code: 'c1+l1' });
  const s1 = acceptStage(P, spec, 'cap1', 375, false, 'c2+l1');
  assert.equal(s1.stage, 'walk', 'other code: walked again');
  assert.deepEqual(s1.stage === 'walk' ? s1.need.map((x) => x.id) : [], ['A1', 'A2']);
  assert.equal(acceptStage(P, spec, 'cap1', 375, false, 'c1+l1').stage, 'done', 'the same code: done');
  // the walk for the new code, the results still for the old: judged again
  write(F.walk, acceptWalkText({ capture: 'cap1', code: 'c2+l1', width: 375, taken: 'now', walks }));
  assert.equal(acceptStage(P, spec, 'cap1', 375, false, 'c2+l1').stage, 'judge');
  // files from before the line (no code: in either): done, as before
  write(F.walk, acceptWalkText({ capture: 'cap1', width: 375, taken: 'now', walks }));
  put({});
  assert.equal(acceptStage(P, spec, 'cap1', 375, false, 'c2+l1').stage, 'done');
});

// ── a new check: the verdicts of walks that did not change stand ────────────

test('acceptWalkSig: the scenario, the width, done or the stop, each picture\'s content; no hash = no print', () => {
  const H = (c: string): string => c.repeat(64);
  const w = { id: 'A1', hash: 'h1', done: true, stopped: '', pictures: [{ n: 1, label: 'click: Save', file: 'a1-1.png', hash: H('a') }] };
  const s = acceptWalkSig(w, '375');
  assert.match(s, /^[0-9a-f]{64}$/);
  assert.equal(acceptWalkSig({ ...w }, '375'), s, 'the same walk, the same print');
  assert.notEqual(acceptWalkSig(w, '768'), s, 'another width');
  assert.notEqual(acceptWalkSig({ ...w, hash: 'h2' }, '375'), s, 'the scenario changed (steps or expected texts)');
  assert.notEqual(acceptWalkSig({ ...w, done: false, stopped: 'step 1: no button' }, '375'), s, 'stopped');
  assert.notEqual(acceptWalkSig({ ...w, pictures: [{ ...w.pictures[0] as never, hash: H('b') }] }, '375'), s, 'a picture changed');
  assert.notEqual(acceptWalkSig({ ...w, pictures: [...w.pictures, { n: 2, label: 'see: x', file: 'a1-2.png', hash: H('c') }] }, '375'), s, 'one picture more');
  assert.equal(acceptWalkSig({ ...w, pictures: [{ n: 1, label: 'x', file: 'a1-1.png' }] }, '375'), '', 'no hash (a WALK.md from before): never the same');
  assert.equal(acceptWalkSig({ ...w, pictures: [] }, '375'), '', 'no picture: never the same');
  // WALK.md keeps the hashes; a line from before them still reads, with no hash
  const f = write(path.join(tmp(), 'WALK.md'), acceptWalkText({ capture: 'c', width: 375, taken: 'now', walks: [w] }));
  assert.match(readFileSync(f, 'utf8'), new RegExp(`^- A1 \\| 1 \\| click: Save \\| a1-1\\.png \\| ${H('a')}$`, 'm'));
  const back = acceptWalkRead(f)?.walks[0];
  assert.deepEqual(back?.pictures, w.pictures);
  assert.equal(acceptWalkSig(back as never, '375'), s, 'read back: the same print');
  const old = acceptWalkRead(write(f, readFileSync(f, 'utf8').replace(` | ${H('a')}`, '')))?.walks[0];
  assert.deepEqual(old?.pictures, [{ n: 1, label: 'click: Save', file: 'a1-1.png', hash: '' }]);
});

test('acceptStage: a new capture — only the walks that changed are judged; none changed → kept, no reviewer', () => {
  const main = repo(path.join(tmp(), 'keep'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  const F = acceptFiles(pd, '07');
  const P = acceptPaths(F);
  const spec = acceptSpec(main, pd, '07');
  const t = acceptScenariosParse(ANSWER1);
  write(F.tests, acceptTestsText({ n: '7', spec: spec.hash, reviewer: 'codex', date: 'd', scenarios: t.scenarios, cannot: t.cannot }));
  const H = (c: string): string => c.repeat(64);
  const walksOf = (a2: string) => t.scenarios.map((x) => ({ id: x.id, hash: scenarioHash(x), done: true, stopped: '', pictures: [{ n: 1, label: 'x', file: `${x.id.toLowerCase()}-1.png`, hash: x.id === 'A2' ? a2 : H('1') }] }));
  const putWalk = (cap: string, a2: string): void => void write(F.walk, acceptWalkText({ capture: cap, width: 375, taken: 'now', walks: walksOf(a2) }));
  putWalk('cap1', H('2'));
  const tests = acceptTestsRead(F.tests);
  const judged = acceptJudgedWalks(tests as never, acceptWalkRead(F.walk) as never);
  assert.deepEqual(judged.map((x) => x.id), ['A1', 'A2']);
  const results: AcceptResult[] = [
    { id: 'A1', verdict: 'pass', name: 'A visit is booked for a known patient', saw: 'booked', picture: 'a1-1.png' },
    { id: 'A2', verdict: 'fail', name: 'A visit cannot be booked in the past', saw: 'saved', picture: 'a2-1.png' },
    { id: 'A3', verdict: 'unclear', name: 'text message', saw: 'not on a screen', picture: '' },
  ];
  const put = (w: Partial<AcceptWrite>): void => void write(F.acc, acceptText({ ...W0, spec: spec.hash, capture: 'cap1', status: 'failed', results, walks: judged, ...w }));
  put({});
  assert.equal(acceptStage(P, spec, 'cap1', 375, false).stage, 'done');
  // a new capture: the walk first
  assert.equal(acceptStage(P, spec, 'cap2', 375, false).stage, 'walk');
  // walked again, the same pictures: kept, every line, the date of the judging
  putWalk('cap2', H('2'));
  const k = acceptStage(P, spec, 'cap2', 375, false);
  assert.equal(k.stage, 'kept');
  assert.deepEqual(k.stage === 'kept' ? [k.results.map((r) => `${r.id} ${r.verdict}`), k.judged] : [], [['A1 pass', 'A2 fail', 'A3 unclear'], '2026-12-08']);
  // A2's picture changed: A2 and the cannot line are asked, A1 stands
  putWalk('cap2', H('3'));
  const j = acceptStage(P, spec, 'cap2', 375, false);
  assert.equal(j.stage, 'judge');
  assert.deepEqual(j.stage === 'judge' ? [j.ids, j.kept.map((r) => r.id)] : [], [['A2', 'A3'], ['A1']]);
  // a file with no ## Walks judged (from before): everything judged again
  put({ walks: [] });
  const o = acceptStage(P, spec, 'cap2', 375, false);
  assert.deepEqual(o.stage === 'judge' ? [o.ids, o.kept.length] : o.stage, [['A1', 'A2', 'A3'], 0]);
  // a walk with no hashes (a WALK.md from before them): never the same
  put({});
  write(F.walk, readFileSync(F.walk, 'utf8').replace(/ \| [0-9a-f]{64}$/gm, ''));
  const nh = acceptStage(P, spec, 'cap2', 375, false);
  assert.deepEqual(nh.stage === 'judge' ? nh.ids : nh.stage, ['A1', 'A2', 'A3']);
  // another width: walked again (and then compared)
  putWalk('cap2', H('2'));
  assert.equal(acceptStage(P, spec, 'cap2', 768, false).stage, 'walk');
  // an error file or other requirements: everything again; fresh: the scenarios again
  put({ status: 'error', reason: 'walk', error: 'x', results: [] });
  assert.deepEqual((acceptStage(P, spec, 'cap2', 375, false) as { ids?: string[] }).ids, ['A1', 'A2', 'A3']);
  put({ spec: 'other' });
  assert.deepEqual((acceptStage(P, spec, 'cap2', 375, false) as { ids?: string[] }).ids, ['A1', 'A2', 'A3']);
  assert.equal(acceptStage(P, spec, 'cap2', 375, true).stage, 'tests');
  // acceptKeep alone: a retry line or a missing line is changed
  const d = acceptParse(acceptText({ ...W0, spec: spec.hash, capture: 'cap1', status: 'retry', results: [{ ...(results[0] as AcceptResult), verdict: 'retry' }], walks: judged }));
  assert.deepEqual(acceptKeep(d, tests as never, acceptWalkRead(F.walk) as never, true).changed, ['A1', 'A2']);
  // the kept lines are written with kept: and judged:, read by acceptanceProblem as before
  put({ capture: 'cap2', kept: ['A1', 'A2', 'A3'], judged: '2026-12-01', date: '2026-12-12' });
  const text = readFileSync(F.acc, 'utf8');
  assert.match(text, /^kept: A1 A2 A3\njudged: 2026-12-01$/m);
  assert.match(text, /The screens are the same as in the walk last judged on 2026-12-01/);
  assert.equal(acceptanceProblem(F.acc), null);
  assert.equal(acceptParse(text).walks.length, 2);
  // the next kept run names the same judging date, not the date the file was written
  putWalk('cap3', H('2'));
  const k2 = acceptStage(P, spec, 'cap3', 375, false);
  assert.equal(k2.stage === 'kept' ? k2.judged : k2.stage, '2026-12-01');
});

// ── coverage against the approved requirements ───────────────────────────────

test('acceptReqs: ids the text has, else its numbered lines (the Requirements section first), else its bullets; stable', () => {
  const spec = '# Phase 7\n\n## Goal\n\nbook\n\n## Requirements\n\n1. **Book**: a visit is booked.\n   - Current: none\n   - Acceptance: shows\n2. **Past**: no date in the past.\n\n## Acceptance Criteria\n\n- [ ] a\n- [ ] b\n';
  assert.deepEqual(acceptReqs(spec), [{ id: 'R1', text: 'Book: a visit is booked.' }, { id: 'R2', text: 'Past: no date in the past.' }]);
  assert.deepEqual(acceptReqs(spec), acceptReqs(spec), 'the same text, the same ids');
  assert.deepEqual(acceptReqs('- REQ-01: one\n- **REQ-02**: two\n').map((q) => q.id), ['REQ-01', 'REQ-02'], 'ids the text has');
  assert.deepEqual(acceptReqs('### Phase 7: V\n**Goal**: g\n**Success Criteria**:\n  1. one\n     1. nested\n  2. two\n').map((q) => q.text), ['one', 'two'], 'the outer numbered lines');
  assert.deepEqual(acceptReqs('# Brief\n\n- one\n  - sub\n- [ ] two\n').map((q) => `${q.id} ${q.text}`), ['R1 one', 'R2 two'], 'bullets');
  assert.deepEqual(acceptReqs('**Goal**: only a goal\n'), [], 'none: lines are counted as before');
  assert.deepEqual(acceptReqIdsIn('R1, R12 "x"', ['R1', 'R2', 'R12']), ['R1', 'R12']);
  assert.deepEqual(acceptReqIdsIn('"R10 is late"', ['R1']), [], 'whole words only');
});

test('acceptReqs: an example in code gives no requirement and ends no section', () => {
  const two = [{ id: 'R1', text: 'Export the invoice.' }, { id: 'R2', text: 'Preserve the payment status.' }];
  const asks = '1. Export the invoice.\n2. Preserve the payment status.\n';
  for (const code of ['```text\n# Example invoice\nINV-42: Paid\n```\n', '```text\nINV-42: Paid\n```\n', '        INV-42: Paid\n', '~~~\n1. not asked\n~~~\n']) {
    assert.deepEqual(acceptReqs(roadmapPhaseSection(`### Phase 1: Invoice export\n\n${asks}\n${code}\n### Phase 2: Next\n\n1. later\n`, '1')), two, code);
    assert.deepEqual(acceptReqs(`# SPEC\n\n## Requirements\n\n${code}\n${asks}\n## Notes\n\n1. a note\n`), two, `SPEC: ${code}`);
  }
  assert.deepEqual(acceptReqs('## Requirements\n\n1. Export the invoice.\n\n```md\n## Example\n```\n\n2. Preserve the payment status.\n'), two, 'a heading in code');
  assert.deepEqual(acceptReqs('## Requirements\n\n```\nREQ-01: all of them stand in code\n```\n').map((q) => q.id), ['REQ-01'], 'with nothing else, what is in code counts as before');
});

test('acceptReqGaps and acceptReqRecord: every id named, and the four states', () => {
  const reqs = [{ id: 'R1', text: 'one' }, { id: 'R2', text: 'two' }, { id: 'R3', text: 'three' }, { id: 'R4', text: 'four' }];
  const t = acceptScenariosParse('## Scenarios\n\n### A1: a\nreq: R1 "one"\nstart: /a\n- see: x\n\n### A2: b\nreq: R1, R2 "one and two"\nstart: /a\n- see: y\n\n## Cannot test on a screen\n\n- R3 "three" — an email\n');
  assert.deepEqual(acceptReqGaps(t, reqs), ['no scenario\'s req: and no "Cannot test" line names R4: every requirement id gets a scenario or a "Cannot test" line']);
  assert.deepEqual(acceptReqGaps(t, reqs.slice(0, 3)), [], 'all named');
  assert.deepEqual(acceptReqGaps(acceptScenariosParse('### A1: a\nreq: "one"\nstart: /a\n- see: x\n'), [reqs[0] as never]).slice(-1), ['A1: req: names no requirement id (R1)']);
  assert.deepEqual(acceptReqGaps(t, []), [], 'no ids: nothing asked');
  const rec = (v: Record<string, string>): string[] => acceptReqRecord(reqs, t, Object.entries(v).map(([id, verdict]) => ({ id, verdict }))).map((q) => `${q.id} ${q.state} ${q.by.join(',')}`);
  assert.deepEqual(rec({ A1: 'pass', A2: 'pass', A3: 'unclear' }), ['R1 passed A1,A2', 'R2 passed A2', 'R3 needs other evidence A3', 'R4 no test ']);
  assert.deepEqual(rec({ A1: 'pass', A2: 'fail', A3: 'unclear' }), ['R1 failed A1,A2', 'R2 failed A2', 'R3 needs other evidence A3', 'R4 no test ']);
  assert.deepEqual(rec({ A1: 'pass', A2: 'unclear', A3: 'pass' }).slice(0, 3), ['R1 needs other evidence A1,A2', 'R2 needs other evidence A2', 'R3 passed A3'], 'a pass mixed with unclear is not seen working');
});

test('acceptCoverage against the requirements: the line in each state; the warning; an old file keeps the old line', () => {
  const q = (id: string, state: string): never => ({ id, state, by: [], text: id }) as never;
  const res = [{ verdict: 'pass' }, { verdict: 'fail' }, { verdict: 'unclear' }];
  const c = acceptCoverage(res, undefined, [q('R1', 'passed'), q('R2', 'passed'), q('R3', 'passed'), q('R4', 'passed'), q('R5', 'passed'), q('R6', 'failed'), q('R7', 'needs other evidence'), q('R8', 'no test')]);
  assert.equal(c.line, '5 of 8 requirements seen working on a screen; 1 failed; 1 needs other evidence; 1 has no test: R8 (the user checks them in verify-work)');
  assert.equal(c.warning, '');
  assert.equal(c.byReq, true);
  assert.deepEqual(c.untested, ['R8']);
  assert.equal(acceptCoverage(res, undefined, [q('R1', 'passed'), q('R2', 'passed')]).line, '2 of 2 requirements seen working on a screen', 'all seen: no tail');
  const w = acceptCoverage([{ verdict: 'pass' }], 'check them by hand', [q('R1', 'passed'), q('R2', 'no test'), q('R3', 'no test')]);
  assert.equal(w.line, '1 of 3 requirements seen working on a screen; 2 have no test: R2, R3 (check them by hand)');
  assert.equal(w.warning, 'no line failed, but most of what was agreed was not seen working on a screen: 2 of 3 requirements need other evidence or have no test');
  // a perfect fraction of lines no longer hides a requirement with no test
  assert.equal(acceptCoverage([{ verdict: 'pass' }, { verdict: 'pass' }]).line, '2 of 2 judged on a screen', 'an old file: the lines');
  assert.match(acceptCoverage([{ verdict: 'pass' }, { verdict: 'pass' }], undefined, [q('R1', 'passed'), q('R2', 'no test')]).line, /1 has no test: R2/);
  // the record is written, read back, kept by acceptanceProblem
  const t = acceptText({ ...W0, reqs: [{ id: 'R1', state: 'failed', by: ['A2'], text: 'a date | in the past' }, { id: 'R2', state: 'no test', by: [], text: 'two' }] });
  assert.match(t, /^## Results[\s\S]*^## Requirements[\s\S]*^- R1 \| failed \| A2 \| a date \/ in the past$\n- R2 \| no test \| - \| two$[\s\S]*^## Owner/m);
  assert.deepEqual(acceptParse(t).reqs, [{ id: 'R1', state: 'failed', by: ['A2'], text: 'a date / in the past' }, { id: 'R2', state: 'no test', by: [], text: 'two' }]);
  assert.deepEqual(acceptParse(t).results, acceptParse(acceptText(W0)).results, 'the result lines read the same');
  assert.deepEqual(acceptParse(acceptText(W0)).reqs, [], 'an old file: no record');
});

// ── only "cannot test" lines: nothing to walk, a result that counts ──────────

test('acceptPipeline: only "cannot test" lines → no walk, no judging; each unclear; the step is ok', () => {
  const main = repo(path.join(tmp(), 'nowalk'), 'base = develop\n');
  const pd = path.join(main, '.planning/phases/07-visits');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. Body text has a contrast of at least 4.5:1.\n');
  write(path.join(pd, '07-LAYOUT.md'), 'user: the receptionist\npages: /visits\n');
  const F = acceptFiles(pd, '07');
  write(F.check, '---\nstatus: passed\ncapture: cap1\ncode: c1+l1\n---\n');
  const spec = acceptSpec(main, pd, '07');
  const answer = '## Scenarios\n\nNone.\n\n## Cannot test on a screen\n\n- "Body text has a contrast of at least 4.5:1" — a measured contrast, not a picture\n';
  let walked = 0;
  const notes: string[] = [];
  const res = acceptPipeline({
    n: '7', p: '07', label: 'phase 7', spec,
    room: { user: 'the receptionist', jobs: '', pages: ['/visits'], domainDir: '', pictures: { dir: pd, list: [] }, hide: [main] },
    capture: 'cap1', code: 'c1+l1', width: 375, paths: acceptPaths(F),
    walker: () => {
      walked++;
      return { ok: false, error: 'never walked' };
    },
    rp: 'codex', who: 'claude (fallback: test)', wall: { readRoots: [], codexLegacy: false }, secrets: [],
    fresh: false, printBrief: false, from: answer, cmd: 'gsdt-accept run 7', note: (x) => void notes.push(x), print: () => undefined,
  });
  assert.equal(walked, 0, 'nothing walked');
  assert.equal(res.kind, 'done');
  const d = acceptParse(readFileSync(F.acc, 'utf8'));
  assert.equal(d.header.get('status'), 'passed');
  assert.equal(d.header.get('code'), 'c1+l1');
  assert.deepEqual(d.results.map((r) => [r.id, r.verdict, r.picture]), [['A1', 'unclear', '']]);
  assert.match(d.results[0]?.name ?? '', /contrast of at least 4\.5:1/);
  assert.equal(acceptanceProblem(F.acc), null, 'a result that counts');
  assert.equal(acceptCoverage(d.results).line, '0 of 1 judged on a screen; 1 not judged: the user checks them in verify-work');
  const st = acceptStep(main, pd, '07', main);
  assert.equal(st.state, 'ok', st.why);
  assert.equal(st.unclear.length, 1);
  assert.match(st.unclear[0] ?? '', /^A1 — "Body text has a contrast/);
  assert.equal(acceptStage(acceptPaths(F), spec, 'cap1', 375, false, 'c1+l1').stage, 'done', 'done: nothing to do again');
  // a new capture: the result is written again, still with no walk and no reviewer
  assert.equal(acceptStage(acceptPaths(F), spec, 'cap2', 375, false, 'c1+l1').stage, 'no-walk');
  assert.match(acceptSheetBlock(pd, '07'), /0 pass, 0 fail, 1 unclear/);
});
