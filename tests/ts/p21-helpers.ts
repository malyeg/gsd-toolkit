// What the four files of the planner's tests (p21-planner, p21-groups, p21-together, p21-big-groups) share: the small project, the plans made
// by hand, the stub `claude` and `gsd_run`, and the worktree they run in. No test stands here.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { PKG, sh, tmp, write } from './helpers.ts';
import { HARD, arrange, checkPlan, phaseItems } from '../../src/planner.ts';
import type { Item, PlanCtx, PlanData } from '../../src/planner.ts';
import { groupReview } from '../../src/group-review.ts';
import type { Left } from '../../src/last-look.ts';
import { cutPlan, trueHeads } from '../../src/plan-cut.ts';

// ── a small project in no particular language ───────────────────────────────

export const ROADMAP = `# Roadmap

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
export const REQS = `# Requirements

- [ ] **DISC-01**: A clerk gives 10% off.
- [ ] **DISC-02**: A discount never goes below zero.
- [ ] **OTHER-01**: Not this phase.

| Requirement | Phase |
|---|---|
| DISC-01 | Phase 2 |
`;
export const SPEC = `# Phase 2 — Discounts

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
export const CONTEXT = `# Context

<decisions>

- **D-01:** Round half up.
- **D-02 [informational]:** The clerk is the only user.

### Claude's Discretion

- **D-03:** The name of the function.

</decisions>
`;
export const FILES: Record<string, string> = {
  'app/prices.py': 'def price(item):\n    return item["price"]\n',
  'app/report.py': 'from app.prices import price\n',
  'tests/test_prices.py': 'def test_price():\n    assert True\n',
  'pyproject.toml': '[project]\nname = "shop"\n',
  '.gitignore': 'out/\n',
};

export type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export const task = (o: Any = {}): Any => ({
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
export const plan = (o: Any = {}): Any => ({
  id: '1', title: 'Give a discount at the till', objective: 'A clerk gives a discount and sees the new price.', depends_on: [],
  truths: ['A clerk who gives 10% off 50.00 sees 45.00.'],
  links: [{ from: 'app/report.py', to: 'app/prices.py', via: 'price()' }],
  tasks: [task()], ...o,
});
export const good = (o: Any = {}): PlanData => ({
  plans: [plan()],
  risks: [{ id: 'R1', kind: 'caller', finding: 'the report calls price()', where: 'app/report.py:1', task: '', dismissed: 'price() keeps its signature and its result' }],
  threats: [{ boundary: 'clerk input', category: 'Tampering', component: 'discount()', severity: 'medium', mitigation: 'refuse a percent outside 0 to 100', task: '1.1', accepted: '' }],
  new_packages: [], assumptions: [], out_of_scope: ['coupons'], answers: [], ...o,
}) as PlanData;

export const items = (): Item[] => phaseItems({ n: '2', roadmap: ROADMAP, requirements: REQS, spec: SPEC, context: CONTEXT, layout: '' });
export const ctx = (o: Any = {}): PlanCtx => {
  const files = new Map(Object.entries(FILES).map(([k, v]) => [k, v.split('\n').length - 1]));
  return {
    pages: [], items: items(), exists: (p: string) => files.has(p) || p === 'app' || p === 'tests', lines: (p: string) => files.get(p) ?? null,
    ignored: (p: string) => p.startsWith('out/'), scripts: null, tdd: true, security: true, ask: [], ...o,
  } as PlanCtx;
};
export const problems = (d: PlanData, o: Any = {}): string[] => checkPlan(arrange(d).data, ctx(o));
export const one = (d: PlanData, re: RegExp, o: Any = {}): void => {
  const p = problems(d, o);
  assert.ok(p.some((x) => re.test(x)), `no problem matches ${re}: ${JSON.stringify(p, null, 1)}`);
};
// ── the files ───────────────────────────────────────────────────────────────

export const META = { P: '02', dir: '02-discounts', phaseTitle: 'Discounts', core: '~/.claude/gsd-core', tdd: true, security: true, context: ['.planning/PROJECT.md', '.planning/phases/02-discounts/02-SPEC.md'], agreedPackages: '', ledger: null, oldLedgers: {} };

export const LEDGER = '## Review Dispositions Ledger';
// ── the screen agreement, the hard cases, the proofs ────────────────────────

export const UISPEC = `# Phase 2 — UI Design Contract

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
export const uiItems = (): Item[] => phaseItems({ n: '2', roadmap: ROADMAP, requirements: REQS, spec: SPEC, context: CONTEXT, layout: '', ui: UISPEC });
export const UI_IDS = ['UI#1', 'UI#2', 'UI#3', 'UI#5'];
export const proof = (o: Any = {}): Any => ({ ids: UI_IDS, by: 'test_price_page', start: 'three prices, the clerk is signed in', expect: 'the row shows 45.00', ...o });
export const screen = (o: Any = {}): Any => ({ kind: 'screen', names: ['/prices'], cases: HARD.screen.map((c) => ({ case: c, by: 'test_price_page', why: '' })), ...o });
export const stored = (o: Any = {}): Any => ({ kind: 'write', names: ['the price of an item'], cases: HARD.write.map((c) => ({ case: c, by: '', why: 'only one clerk can reach this value' })), ...o });
export const uiTask = (o: Any = {}): Any => task({ proves: [...task().proves, proof()], hard: [screen(), stored()], ...o });
export const uiGood = (o: Any = {}, t: Any = {}): PlanData => good({ plans: [plan({ tasks: [uiTask(t)] })], ...o });
export const uiCtx = (o: Any = {}): PlanCtx => ctx({ items: uiItems(), pages: ['/prices'], ...o });
export const uiProblems = (d: PlanData, o: Any = {}): string => checkPlan(arrange(d).data, uiCtx(o)).join('\n');

// ── only what changes: answers, a replan, the readers ───────────────────────

export const rev = (o: Any): Any => ({ plans: [], risks: [], threats: [], new_packages: [], assumptions: [], out_of_scope: [], answers: [], tasks: [], drop_plans: [], drop_tasks: [], ...o });
export const base = (): PlanData => arrange(uiGood({}, {})).data;

export const three = (o: Any = {}): PlanData => arrange(good({ plans: [plan({ tasks: [task(), task({ id: '1.2', name: 'Show it', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }], read_first: [], creates: ['show()'], action: 'Print what discount gives, in whole words, for every line of the report page.' }), task({ id: '1.3', name: 'Words', files: [{ path: 'README.md', change: 'modify', what: 'x' }], read_first: [], creates: [], action: 'Write down in the readme what the clerk can do now and what stays as it was before.', proves: [{ ids: ['DISC-01'], by: 'test_readme', start: 'the file', expect: 'the words' }], checks: [], test_first: '', done: ['the words are there'] })] })], ...o })).data;
export const quiet = (o: Any = {}): Any => ({ texts: ['The heading of the help page says Help in place of Info. It is the only thing that is new, and all of the rest of the page stays as it is.'], items: items(), pages: [],
  data: arrange(good({ risks: [], threats: [{ boundary: 'none', category: 'Tampering', component: 'heading', severity: 'low', mitigation: '', task: '', accepted: 'a fixed word' }], plans: [plan({ title: 'New heading', objective: 'The page says Help.', truths: ['The page says Help.'], links: [], tasks: [task({ name: 'Heading', files: [{ path: 'a.html', change: 'modify', what: 'the word' }], read_first: [], creates: [], test_first: '', action: 'Change the heading.', done: ['it says Help'], proves: [{ ids: ['EX-1'], by: 'test_heading', start: 'the page', expect: 'Help' }] })] })] })).data, ...o });
// ── the command, with a stub claude and a stub gsd_run ──────────────────────

export const CLAUDE = `#!/usr/bin/env node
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
export const GSD = `#!/usr/bin/env node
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
export const PLAN_PKG = process.env.GSDT_PLAN_PKG || PKG;
export type World = { wt: string; stub: string; rec: string; start: (args: string[], answers: Any[]) => { child: ChildProcess; code: Promise<number | null> }; run: (args: string[], answers: Any[], env?: Record<string, string>) => { rc: number; out: string; err: string; calls: Any[]; readers: Record<'rules' | 'promises' | 'tests', Any[]>; last: Any[]; together: Any[]; record: Any }; flow: () => string; pd: string };
export function world(o: { nyquist?: boolean; plans?: boolean; screens?: boolean } = {}): World {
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
export const clean = (w: World): string => sh(w.wt, 'git', ['status', '--porcelain']);
export const head = (w: World): string => sh(w.wt, 'git', ['rev-parse', 'HEAD']);
/** the three readers find nothing: the stub's own answer, $0.10 each */
export const noFinding = { readers: {} };
export const KINDS = ['rules', 'promises', 'tests'] as const;
export const found = (reader: string, ...what: string[]): Any => ({ session: `${reader}-1`, cost: 0.1, out: { findings: what.map((x) => ({ what: x, where: 'app/prices.py:1', severity: 'high', fix: 'test it' })) } });
/** an answer turn: every finding real, task 1.1 as given */
export const answer = (ids: string[], done: string[], cost: number): Any => ({ cost, out: { ...good({ plans: [], risks: [], threats: [], answers: ids.map((finding) => ({ finding, real: true, how: 'the test names it now', task: '1.1' })) }), tasks: [task({ done })], drop_plans: [], drop_tasks: [] } });

export const change = (o: Any = {}): Any => ({ task: '1.1', was: 'The keyboard never waits', now: 'Save does nothing for half a second after the message', ...o });
export function agreedScreens(spec = UISPEC): World {
  const w = world({ screens: true });
  write(path.join(w.pd, '02-UI-SPEC.md'), spec);
  sh(w.wt, 'node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes, build these']);
  sh(w.wt, 'git', ['add', '-A']);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'agreed']);
  return w;
}
export const agreedPlan = (o: Any = {}): PlanData => good({ plans: [plan({ tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })] })] })], ...o });
export const smallFix = (o: Any): Any => ({ ...good({ plans: [], risks: [], threats: [], assumptions: ['none'], ...o }), tasks: [], drop_plans: [], drop_tasks: [] });
export const AFTER_NO = { GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' };

/** a phase with one plan and a committed review of three findings: at step=replan */
/** the plan kept as data goes away, as in another clone */
export const forget = (w: World): void => rmSync(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan/02-plan.json'), { force: true });
export function reviewed(): World {
  const w = world();
  assert.equal(w.run(['2'], [{ out: good() }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: zero is not tested\n- **LOW**: the total has no currency\n- **LOW**: the name is unclear\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  forget(w); // these tests hold the way without a kept plan: the answer is a whole plan
  return w;
}
export const LATER = { GIT_COMMITTER_DATE: '2030-01-02T00:00:00Z' };

/** a phase with two tasks, planned and reviewed */
export function reviewedTwo(): World {
  const w = world();
  const other = task({ id: '1.2', name: 'Words', files: [{ path: 'README.md', change: 'create', what: 'x' }], read_first: [], creates: [], test_first: 'none: only words', action: 'Write down in the readme what the clerk can do now and what stays as it was before.', proves: [{ ids: ['AC#1'], by: 'check_readme', start: 'the file', expect: 'the word Rebate' }], checks: [{ command: 'grep -q Rebate README.md', fails_when: 'exit code 1' }], done: ['the words are there'] });
  const r = w.run(['2'], [{ out: good({ plans: [plan({ tasks: [task(), other] })] }) }, noFinding]);
  assert.equal(r.rc, 0, r.err + r.out);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **HIGH**: zero is not tested\n\n${'The review reads the code and says what it found in it. '.repeat(20)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  return w;
}
export const mend = (o: Any = {}): Any => ({ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '1.1' }], changes: [{ task: '1.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }], done: ['zero stays zero'] }], ...o }) });

/** no compact point from the session these tests run in */
export const AT = (e: Record<string, string> = {}): Record<string, string> => ({ CLAUDECODE: '', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '', GSD_COMPACT_AT: '', ...e });

/** three plans: 4 has three tasks, 5 waits for it and speaks of it, 6 does neither */
export const toCut = (): PlanData => arrange(good({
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

/** the same plans, with numbers that do not say "task" before them */
export const bare = (six: string, own = 'Draws b, empty until 4.3.', five = 'Runs it as built in 4.2 and 4.3.'): PlanData => {
  const d = structuredClone(toCut()), at = (i: number, k: number): Any => d.plans[i]!.tasks[k];
  at(0, 0).action = own; at(1, 0).action = five; at(2, 0).action = six;
  return d;
};

/** plan 4 cut before its second task, and what a later replan makes of it */
export const later = (change: (d: Any, by: (id: string) => Any) => void): { parts: PlanData[]; by: (id: string) => Any; said: string[] } => {
  const cut = cutPlan([bare('As in 4.2, until 4.3.', 'Makes a.', 'Calls it.')], '04', 1) as Any, d = structuredClone(cut.parts[0]);
  change(d, (id) => d.plans.find((p: Any) => p.id === id));
  const t = trueHeads([d]);
  return { ...t, by: (id) => t.parts[0]!.plans.find((p) => p.id === id) };
};

/** what the reader of the last answer says; `kind` '' = it found nothing */
export const lastSays = (kind: string, what = 'an old name comes back', o: Any = {}): Any => ({ session: 'last-1', cost: 0.1, out: { compared: [{ old: 'ten counts', now: '', then: 'a wrong price' }], findings: kind === '' ? [] : [{ what, where: 'app/prices.py:1', kind, fix: 'say it again' }] }, ...o });
// ── a phase planned in groups (src/plan-groups.ts) ──────────────────────────

export const grp = (nr: number, ids: string[], o: Any = {}): Any => ({ nr, title: `Part ${nr}`, delivers: `A clerk can do part ${nr}.`, uses: nr > 1 ? [nr - 1] : [], creates: [`g${nr}(cents) in app/g${nr}.py`], pages: [], ids, plans: [], ...o });

/** 100 promises: the 9 of the small project, and 91 examples more */
export const EXAMPLES = Array.from({ length: 91 }, (_x, i) => `EX-${i + 3}`);
export function wide(more: string[] = EXAMPLES, w = world()): World {
  write(path.join(w.pd, '02-SPEC.md'), `${SPEC}${more.map((id, i) => `- ${id}: Ada takes ${i + 1} off 200.00 and sees ${199 - i}.00 — not: 200.00`).join('\n')}\n`);
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'the whole spec']);
  return w;
}
export const FIRST = ['DISC-01', 'DISC-02', 'EX-1', 'EX-2', 'D-01', 'AC#1', 'EDGE#1', 'EDGE#2', 'NOT#1'];
export const cut = (k: number): string[] => [...(k === 1 ? FIRST : []), ...EXAMPLES.slice(k === 1 ? 0 : 16 + 25 * (k - 2), 16 + 25 * (k - 1))];
export const FOUR = [1, 2, 3, 4].map((k) => grp(k, cut(k)));
export const split4 = (gs: Any[] = FOUR): Any => ({ session: 'groups-1', cost: 0.2, out: { groups: gs.map(({ nr: _n, plans: _p, ...g }) => g) } });
/** the plan of group k: one plan, that uses what the group before makes */
export const partOf = (k: number, o: Any = {}, t: Any = {}): Any => ({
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
export const many = (n: number): string[] => Array.from({ length: n - 9 }, (_x, i) => `EX-${i + 3}`);
/** four groups planned, and a review by group */
export function reviewedGroups(by: Record<string, string>): World {
  const w = wide();
  const r = w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, by);
  return w;
}
export const sections = (by: Record<string, string>): string => Object.entries(by).map(([k, v]) => `## Codex Review (${k})\n\n${v}\n`).join('\n');
export function reviewIt(w: World, by: Record<string, string>): void {
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n${sections(by)}`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
}
export const none = 'No findings.';

export const allGood = { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: none };
export const commit = (w: World, at: string, m = 'x'): void => { sh(w.wt, 'git', ['add', '-A']); const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', m], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: at } }); assert.equal(r.status, 0, r.stdout + r.stderr); };
/** a report as a reviewer writes it to gsd-core's prompt: a section for each plan, and headings of its own that end in "Review" */
export const report = (plans: string[], what: string): string => `# Cross-AI Plan Review\n\n${plans.map((p) => `## ${p}\n\n### Summary\n\nThe plan is sound.\n\n### Concerns\n\n${what}\n`).join('\n')}\n---\n\n## Overall Review\n\n- **LOW**: the names are long\n\n### Risk Assessment\n\nLOW. The work is small.\n`;

export const ONE = 'group 1, round 1 of 2', TWO = 'group 1, round 2 of 2', rest = { 'group 2': none, 'group 3': none, seams: none };
export const FITS: Any = { out: rev({ answers: [{ finding: 'F350', real: false, how: 'g2 keeps its name', task: '' }] }) };
export const clash = (o: Any = {}): Any => ({ session: 'together-1', cost: 0.1, out: { pairs: [{ name: 'g2', made: 'gives 0 for 0', used: 'g2 refuses 0' }], findings: [{ kind: 'contradiction', one: '2: gives 0 for 0', other: '4: g2 refuses 0', what: 'plan 4 waits for a refusal that never comes', change: '4', fix: 'wait for 0', ...o }] } });
export const mended = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is said`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [x] }] }) });
export const seamWorld = (): World => reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not said' });
export const text = (w: World, f: string): string => readFileSync(path.join(w.pd, f), 'utf8');

export const two = (...found: Any[][]): Any[] => [0, 1].map((i) => looked(`look-${i + 1}`, 0, found[i] ?? []));

export const seam = (o: Any = {}): Any => ({ ...clash().out.findings[0], ...o });
export const still = (o: Any = {}): Any => looked('look-3', 0, [seam({ what: 'plan 4 still waits for a refusal', test: 'g2 of zero gives 0 and no error', hand: '', screen_change: '', screen_lost: '', ...o })]);

// a reader whose memory was squeezed (compacted) on the way no longer holds the plans
export const looked = (session: string, squeezed: number | null, findings: Any[] = []): Any => ({ session, squeezed, cost: 0.1, out: { pairs: [{ name: 'g2', made: 'g2', used: 'g2' }], findings } });
export const broke = { rules: [{ rule: 'every price is whole cents', said_in: '1.1', tasks: [{ task: '4.1', words: '', why: 'it takes half a cent', fault: true, weight: 'serious' }] }] };
/** agreed screens, a plan, and its review with one finding: a replan is next */
export const reviewedScreens = (say = '- **MEDIUM**: two quick presses save twice'): World => {
  const w = agreedScreens();
  assert.equal(w.run(['2'], [{ out: agreedPlan() }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n${say}\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  return w;
};
// ── a serious finding ends as mended, or refused by somebody who is not the planner ──

export const refuses = (f: string, how = 'the agreed screens say otherwise', o: Any = {}): Any => ({ cost: 0.1, out: smallFix({ assumptions: [], answers: [{ finding: f, real: false, how, task: '' }], ...o }) });

// ── what the files of a phase in groups share ───────────────────────────────

export const groupsText = (w: World): string => readFileSync(path.join(w.pd, '02-GROUPS.md'), 'utf8');
/** an answer of a group that has nothing to mend */
export const notMine = (...ids: string[]): Any => ({ out: rev({ answers: ids.map((finding) => ({ finding, real: false, how: 'the plans of this group cover it already', task: '' })) }) });
/** four groups with agreed screens, reviewed and folded in: the last look is next */
export const screensWorld = (changed = false): { w: World; top: Any; row: (finding: string, o?: Any) => Any } => {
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
export const lastLooks = (more: Any[], found: Any[][] = [[seam()]]): Any => ({ readers: { together: [...two(...found), ...more] } });
export const logs = (w: World): Record<string, string> => ({ ...LATER, CLAUDE_CONFIG_DIR: path.join(w.stub, 'claude') });
export const lookText = (w: World): string => text(w, '02-LAST-LOOK.md');
export const shown = { rules: [{ rule: 'every price is whole cents', said_in: '1.1', tasks: [{ task: '2.1', words: '', why: '', fault: false }] }] };
export const HOLE = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
export const SILENT = looked('look-3', 0);
export const ASKED: Left = { id: 'L1', plan: '03', task: '', what: 'on a phone the total is out of sight', test: '', hand: '', screen: { lost: 'they do not see what they pay', change: 'the total stands on top', owner: '' } };
export const states = (w: World): string => groupReview(w.pd, '02')!.rounds.map((r) => `${r.part} ${r.state}`).join(', ');
export const mild = (reader: string, what: string, severity = 'medium'): Any => { const f = found(reader, what); f.out.findings[0].severity = severity; return f; };
