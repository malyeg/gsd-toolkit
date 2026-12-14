// The tech stack is the owner's choice (docs/plan-stack-choice.md), black box: the gsdt-stack
// command (init, status, approve, refusals, --json, help), the Foundation phase's `stack` step in
// gsdt-flow-next (each state, its place, when it is absent), the guard and the finish gate with
// and without `flow = strict`. Everything runs in throwaway repos with a throwaway HOME.
// Run: node --test tests/node/stack.test.ts
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { flowFinishGate } from '../../src/common.ts';
import { gsdt, git, lf, tmp, vals, write } from './g1-helpers.ts';
import type { Run } from './g1-helpers.ts';

const FILE = '.planning/STACK-CHOICE.md';
const PARTS = '- web app: Next.js (React) — the team knows React (options: Next.js (React) | SvelteKit)\n- database: Postgres — SQL the team knows (options: Postgres | Firestore)\n';
const read = (f: string): string => lf(readFileSync(f, 'utf8'));
const has = (what: string, text: string, pat: string | RegExp): void => assert.ok(typeof pat === 'string' ? text.includes(pat) : pat.test(text), `${what}: no ${String(pat)} in:\n${text}`);
const hasnt = (what: string, text: string, pat: string | RegExp): void => assert.ok(!(typeof pat === 'string' ? text.includes(pat) : pat.test(text)), `${what}: unexpected ${String(pat)} in:\n${text}`);
const commitAll = (d: string, msg = 'c'): void => {
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '--allow-empty', '-m', msg);
};
/** fill the stub: the parts in, the stub line out */
const fill = (checkout: string, parts = PARTS): void => {
  const f = path.join(checkout, FILE);
  writeFileSync(f, read(f).replace(/^<!-- gsd:stack-stub.*\n\n/m, '').replace('## Parts\n', `## Parts\n${parts}`));
};
const stack = (cwd: string, ...args: string[]): Run => gsdt('stack', args, { cwd });

const ROADMAP = '# Roadmap\n\n## Phases\n\n- [ ] **Phase 1: Foundation**\n- [ ] **Phase 2: Catalog**\n\n## Phase Details\n\n### Phase 1: Foundation\n**Goal:** g\n\n### Phase 2: Catalog\n**Goal:** g\n';
/** a set-up repo with a new project's roadmap (no code), and worktrees for phases 1 (Foundation) and 2 */
function project(name: string, conf = 'base = develop\ninstall = none\n', extra: Record<string, string> = {}): { main: string; wt1: string; wt2: string } {
  const main = tmp(name);
  git(main, 'init', '-q', '-b', 'develop');
  write(path.join(main, '.gsd.conf'), conf);
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP);
  write(path.join(main, '.planning/config.json'), '{"workflow":{"tdd_mode":true}}\n');
  write(path.join(main, '.planning/phases/01-foundation/.keep'), '');
  write(path.join(main, '.planning/phases/02-catalog/.keep'), '');
  for (const [f, t] of Object.entries(extra)) write(path.join(main, f), t);
  commitAll(main, 'plan');
  const wt1 = `${main}-phase-1`;
  const wt2 = `${main}-phase-2`;
  git(main, 'worktree', 'add', '-q', '-b', 'phase-1-foundation', wt1);
  git(main, 'worktree', 'add', '-q', '-b', 'phase-2-catalog', wt2);
  return { main, wt1, wt2 };
}
const next = (wt: string, n: string, ...args: string[]): Run => gsdt('flow-next', [n, '--repo', wt, ...args]);
const steps = (wt: string, n: string, ...args: string[]): string[] => next(wt, n, '--all', ...args).stdout.split('\n').filter((l) => l.startsWith('step=')).map((l) => l.slice(5));

describe('gsdt-stack — the command', () => {
  it('help, usage errors, unknown subcommand', () => {
    const h = gsdt('stack', ['--help']);
    assert.equal(h.status, 0);
    for (const c of ['gsdt-stack init', 'gsdt-stack status [--json]', 'gsdt-stack approve [--by', '--repo', '.planning/STACK-CHOICE.md', '(options: <a> | <b> | <c>)', 'Exit: 0']) has('--help', h.stdout, c);
    assert.equal(gsdt('stack', ['-h']).status, 0);
    assert.equal(gsdt('stack', []).status, 64, 'no subcommand');
    const u = gsdt('stack', ['nope']);
    assert.equal(u.status, 64, 'unknown subcommand');
    has('…names the three', u.stderr, 'unknown subcommand: nope (init, status, approve)');
    assert.equal(gsdt('stack', ['status', '--nope']).status, 64, 'unknown option');
    assert.equal(gsdt('stack', ['init', '--json']).status, 64, '--json is for status');
    assert.equal(gsdt('stack', ['status', '--by', 'x']).status, 64, '--by is for approve');
    assert.equal(gsdt('stack', ['approve', '--by']).status, 64, '--by needs a value');
    const out = tmp('not-git');
    assert.equal(stack(out, 'status').status, 1, 'not a git repo');
  });

  it('init: needs .planning/, writes the stub, never over a filled file', () => {
    const r = tmp('init');
    git(r, 'init', '-q', '-b', 'develop');
    const no = stack(r, 'init');
    assert.equal(no.status, 1, 'no .planning/ yet: refused (gsd-core makes it)');
    has('…says why', no.stderr, 'no .planning/');
    write(path.join(r, '.planning/PROJECT.md'), '# P\n');
    const i = stack(r, 'init');
    assert.equal(i.status, 0, i.out);
    has('stub written', i.stdout, `✔ ${FILE} (stub) written`);
    has('…with the stub line', read(path.join(r, FILE)), '<!-- gsd:stack-stub');
    const again = stack(r, 'init');
    assert.equal(again.status, 0, 'a stub again: fine');
    has('…says it is still the stub', again.stdout, 'already there (still the stub)');
    fill(r);
    const before = read(path.join(r, FILE));
    const over = stack(r, 'init');
    assert.equal(over.status, 1, 'a filled file: refused');
    has('…not overwritten', over.stderr, 'not overwritten');
    assert.equal(read(path.join(r, FILE)), before, '…the file is as it was');
  });

  it('status and approve: every state, the refusals, re-approve after a change, --json', () => {
    const r = tmp('approve');
    git(r, 'init', '-q', '-b', 'develop');
    write(path.join(r, '.planning/PROJECT.md'), '# P\n');
    let s = stack(r, 'status');
    assert.equal(s.status, 0);
    has('missing', s.stdout, `⚠ ${FILE}: missing`);
    let a = stack(r, 'approve');
    assert.equal(a.status, 1, 'missing: refused');
    has('…says init first', a.stderr, 'gsdt-stack init');
    stack(r, 'init');
    a = stack(r, 'approve');
    assert.equal(a.status, 1, 'the stub: refused');
    has('…says so', a.stderr, 'still the stub');
    fill(r, `${PARTS}- database TBD\n`);
    s = stack(r, 'status');
    has('a bad line is named', s.stdout, '✖ not a part line');
    a = stack(r, 'approve');
    assert.equal(a.status, 1, 'a bad part line: refused');
    has('…names it', a.stderr, '- database TBD');
    writeFileSync(path.join(r, FILE), read(path.join(r, FILE)).replace('- database TBD\n', ''));
    s = stack(r, 'status');
    has('unapproved', s.stdout, 'not said yes yet');
    has('…lists the parts', s.stdout, '    database: Postgres — SQL the team knows (options: Postgres | Firestore)');
    a = stack(r, 'approve', '--by', 'Mo: yes, go');
    assert.equal(a.status, 0, a.out);
    has('approved', a.stdout, '✔ .planning/STACK-CHOICE.md approved (');
    const t = read(path.join(r, FILE));
    has('approved: date + who', t, /^approved: \d{4}-\d{2}-\d{2} Mo: yes, go$/m);
    has('hash:', t, /^hash: [0-9a-f]{64}$/m);
    s = stack(r, 'status');
    has('ok', s.stdout, `✔ ${FILE}: approved by the owner`);
    a = stack(r, 'approve');
    assert.equal(a.status, 0);
    has('ok again: nothing to do', a.stdout, 'approved as it is');
    assert.equal(read(path.join(r, FILE)), t, '…the file untouched');
    // whitespace only: still ok
    writeFileSync(path.join(r, FILE), t.replace('- database: Postgres', '-   database:   Postgres'));
    has('whitespace: still ok', stack(r, 'status').stdout, 'approved by the owner');
    // a changed choice
    writeFileSync(path.join(r, FILE), t.replace('Postgres — SQL', 'MySQL — SQL'));
    s = stack(r, 'status');
    has('changed', s.stdout, 'changed after the owner approved it');
    has('…the next step', s.stdout, 'git diff -- .planning/STACK-CHOICE.md');
    const j = JSON.parse(stack(r, 'status', '--json').stdout) as { state: string; parts: { part: string; choice: string; options: string[] }[]; open: string[]; approved: string };
    assert.equal(j.state, 'changed');
    assert.deepEqual(j.parts.map((p) => `${p.part}=${p.choice}`), ['web app=Next.js (React)', 'database=MySQL']);
    assert.deepEqual(j.parts[0]?.options, ['Next.js (React)', 'SvelteKit']);
    a = stack(r, 'approve');
    assert.equal(a.status, 0);
    has('re-approved', a.stdout, 'approved again, with the change');
    has('…by the owner when there is no --by and no git user.name', read(path.join(r, FILE)), /^approved: \d{4}-\d{2}-\d{2} the owner$/m);
    assert.equal((JSON.parse(stack(r, 'status', '--json').stdout) as { state: string }).state, 'ok');
    assert.equal((JSON.parse(gsdt('stack', ['status', '--json', '--repo', tmp('empty-git')]).stdout || '{}') as { state?: string }).state, undefined, 'not a git repo: no JSON');
  });

  it('works in a phase worktree and with --repo', () => {
    const { main, wt1 } = project('cmd-wt');
    assert.equal(gsdt('stack', ['init', '--repo', wt1]).status, 0);
    has('in the worktree', read(path.join(wt1, FILE)), 'gsd:stack-stub');
    assert.equal((JSON.parse(gsdt('stack', ['status', '--json', '--repo', main]).stdout) as { state: string }).state, 'missing', 'not in the main checkout');
  });
});

describe('gsdt-flow-next — the stack step of the Foundation phase', () => {
  it('each state, and gone after the yes', () => {
    const { wt1 } = project('flow');
    let o = next(wt1, '1').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack'], o);
    assert.deepEqual(vals(o, 'run'), ['gsdt-stack init']);
    has('missing: the givens first', o, /^stop=the owner chooses the stack — first ask the owner for their givens/m);
    const LOAD = /^note=check gsdt-rules skill gsdt-stack --version.*read the whole file from gsdt-rules skill gsdt-stack/m;
    has('missing: load the gsdt-stack skill first', o, LOAD);
    has('…research is a proposal', o, '.planning/research/STACK.md is a proposal, never the decision');
    stack(wt1, 'init');
    o = next(wt1, '1').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack']);
    assert.deepEqual(vals(o, 'run'), [], 'stub: nothing to run');
    has('stub: fill it', o, 'is not filled yet');
    has('stub: load the skill first', o, LOAD);
    fill(wt1);
    o = next(wt1, '1').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack']);
    has('unapproved: the yes, then approve', o, /^then=gsdt-stack approve --by "<who \/ the owner's words>", then commit/m);
    has('…a stop for the owner', o, /^stop=show the owner the filled choices/m);
    has('unapproved: load the skill first', o, LOAD);
    stack(wt1, 'approve', '--by', 'the owner');
    assert.deepEqual(vals(next(wt1, '1').stdout, 'step'), ['discuss'], 'approved: discuss');
    writeFileSync(path.join(wt1, FILE), read(path.join(wt1, FILE)).replace('Postgres — SQL', 'MySQL — SQL'));
    o = next(wt1, '1').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack'], 'changed after the yes: open again');
    has('changed: load the skill first', o, LOAD);
    has('changed: old → new', o, 'show the owner what changed (git diff -- .planning/STACK-CHOICE.md: old → new');
    const j = next(wt1, '1', '--json').stdout.trim();
    assert.equal((JSON.parse(j) as { step: string }).step, 'stack', '--json carries it');
  });

  it('its place: after the requirements steps, before discuss; before the plan with a CONTEXT.md', () => {
    // a seeded repo: the business-analyst steps come first
    const { wt1 } = project('place', 'base = develop\ninstall = none\n', { '.planning/domain/INDEX.md': '# Index\n' });
    const all = steps(wt1, '1', '--no-ui');
    const at = (s: string): number => all.indexOf(s);
    assert.ok(at('study') === 0 && at('approve') > 0, all.join(' '));
    assert.equal(at('stack'), at('approve') + 1, `after approve: ${all.join(' ')}`);
    assert.equal(at('discuss'), at('stack') + 1, `before discuss: ${all.join(' ')}`);
    has('--all --json carries it', next(wt1, '1', '--all', '--json').stdout, '{"phase":"1","step":"stack","run":"gsdt-stack init"');
    // a phase whose discuss already ran: still open, before the plan
    const p2 = project('place-context');
    write(path.join(p2.wt1, '.planning/phases/01-foundation/01-CONTEXT.md'), '# ctx\n');
    assert.deepEqual(steps(p2.wt1, '1', '--no-ui').slice(0, 2), ['stack', 'plan']);
  });

  it('absent: another phase, a repo with code, a phase that ran, a roadmap with no Foundation', () => {
    const { wt1, wt2 } = project('absent');
    assert.equal(vals(next(wt2, '2').stdout, 'step')[0], 'discuss', 'phase 2 (Catalog)');
    assert.ok(!steps(wt2, '2', '--no-ui').includes('stack'), 'not in --all either');
    write(path.join(wt1, '.planning/phases/01-foundation/01-01-PLAN.md'), '# p\n');
    write(path.join(wt1, '.planning/phases/01-foundation/01-01-SUMMARY.md'), '# s\n');
    assert.ok(!steps(wt1, '1', '--no-ui').includes('stack'), 'a SUMMARY: the phase ran');
    const code = project('absent-code', 'base = develop\ninstall = none\n', { 'package.json': '{}\n' });
    assert.equal(vals(next(code.wt1, '1').stdout, 'step')[0], 'discuss', 'a repo with code');
    // code in the phase worktree only (Foundation builds it): the step still asks
    const wtcode = project('absent-wtcode');
    write(path.join(wtcode.wt1, 'src/index.ts'), 'export {};\n');
    assert.equal(vals(next(wtcode.wt1, '1').stdout, 'step')[0], 'stack', 'the main checkout decides, not the worktree');
    const nofound = project('absent-nofoundation');
    writeFileSync(path.join(nofound.wt1, '.planning/ROADMAP.md'), ROADMAP.replace(/Foundation/g, 'Setup'));
    assert.equal(vals(next(nofound.wt1, '1').stdout, 'step')[0], 'discuss', 'no Foundation phase');
  });
});

describe('gsdt-flow-next — the approved stack reaches discuss and the plan', () => {
  const PD1 = '.planning/phases/01-foundation';
  const approved = (name: string, conf?: string): { main: string; wt1: string; wt2: string } => {
    const p = project(name, conf);
    stack(p.wt1, 'init');
    fill(p.wt1);
    assert.equal(stack(p.wt1, 'approve', '--by', 'the owner').status, 0);
    return p;
  };
  /** the line CONTEXT.md carries for the current approval: the file and the first 12 of hash: */
  const stackLine = (wt: string): string => `Stack: .planning/STACK-CHOICE.md @ ${(/^hash: ([0-9a-f]{64})$/m.exec(read(path.join(wt, FILE)))?.[1] ?? '').slice(0, 12)}`;
  it('discuss names the choice file; a CONTEXT.md without it opens stack-context; naming it closes it; the plan note', () => {
    const { wt1, wt2 } = approved('carry');
    const line = stackLine(wt1);
    let o = next(wt1, '1').stdout;
    assert.deepEqual(vals(o, 'step'), ['discuss'], o);
    has('discuss: the choice file and the exact line', o, `note=run it live — never auto-answer. .planning/STACK-CHOICE.md is the owner's approved stack: write into 01-CONTEXT.md the line "${line}" (the file and its approved hash:), then each of its parts as a locked decision; where .planning/research/STACK.md differs, the choice file wins\n`);
    hasnt('another phase: no choice file in its discuss', next(wt2, '2').stdout, 'STACK-CHOICE');
    write(path.join(wt1, PD1, '01-CONTEXT.md'), '# Context\n\n## Decisions\n\n- D-1: offline first\n');
    o = next(wt1, '1', '--no-ui').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack-context'], o);
    assert.deepEqual(vals(o, 'run'), [], 'nothing to run');
    has('…then commit CONTEXT.md', o, /^then=commit \.planning\/phases\/01-foundation\/01-CONTEXT\.md$/m);
    has('…the why and what to do', o, `note=01-CONTEXT.md does not name .planning/STACK-CHOICE.md: the owner's approved stack is not in its locked decisions. Write into .planning/phases/01-foundation/01-CONTEXT.md the line "${line}" (the file and its approved hash:), then each of its parts as a locked decision; where .planning/research/STACK.md differs, the choice file wins. After a new approval, replace the old stack line and parts there, never add to them\n`);
    assert.deepEqual(steps(wt1, '1', '--no-ui').slice(0, 2), ['stack-context', 'plan'], 'before the plan');
    // the file named, but no hash: still open, and the why says which is missing
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), '# Context\n\n## Decisions\n\n- D-1: offline first\n- D-2: the stack of .planning/STACK-CHOICE.md, locked: Next.js, Postgres\n');
    o = next(wt1, '1', '--no-ui').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack-context'], `named without the hash: open\n${o}`);
    has('…the why: no approval named', o, `note=01-CONTEXT.md names .planning/STACK-CHOICE.md but not the approval it was written from (no "${line}" line)`);
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\n## Decisions\n\n- D-1: offline first\n- D-2: ${line}\n  - web app: Next.js; database: Postgres\n`);
    o = next(wt1, '1', '--no-ui').stdout;
    assert.deepEqual(vals(o, 'step'), ['plan'], o);
    has('the plan follows the choice', vals(o, 'note').join(' '), /the plan follows \.planning\/STACK-CHOICE\.md, the owner's approved stack \(locked in 01-CONTEXT\.md\); where \.planning\/research\/STACK\.md differs, the choice file wins$/m);
    write(path.join(wt2, '.planning/phases/02-catalog/02-CONTEXT.md'), '# ctx\n');
    assert.doesNotMatch(vals(next(wt2, '2', '--no-ui').stdout, 'note').join(' '), /STACK-CHOICE/, 'another phase has no foundation stack instruction');
    // the full hash counts too
    const full = (/^hash: ([0-9a-f]{64})$/m.exec(read(path.join(wt1, FILE)))?.[1] ?? '');
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\nStack: .planning/STACK-CHOICE.md @ ${full}\n`);
    assert.deepEqual(vals(next(wt1, '1', '--no-ui').stdout, 'step'), ['plan'], 'the full hash: closed');
  });

  it('a re-approval after discuss opens stack-context again until CONTEXT.md names the new hash', () => {
    const { wt1 } = approved('carry-reapprove', 'base = develop\ninstall = none\nflow = strict\n');
    const old = stackLine(wt1);
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\n- D-1: ${old}\n  - database: Postgres\n`);
    assert.deepEqual(vals(next(wt1, '1', '--no-ui').stdout, 'step'), ['plan'], 'the current hash: closed');
    // the owner switches the database and approves again
    writeFileSync(path.join(wt1, FILE), read(path.join(wt1, FILE)).replace('Postgres — SQL', 'MySQL — SQL'));
    assert.equal(stack(wt1, 'approve', '--by', 'the owner').status, 0);
    const now = stackLine(wt1);
    assert.notEqual(now, old);
    const o = next(wt1, '1', '--no-ui').stdout;
    assert.deepEqual(vals(o, 'step'), ['stack-context'], `an older hash: open\n${o}`);
    has('…the why: an older approval', o, "note=01-CONTEXT.md names an older approval of .planning/STACK-CHOICE.md: the owner approved the stack again after it was written");
    has('…the new line', o, `the line "${now}"`);
    const g = gsdt('worktree-guard', ['--command', 'gsd-plan-phase', '--args', '1', '--repo', wt1]);
    assert.equal(g.status, 2, `strict: the plan is refused\n${g.out}`);
    has('…names the new line', g.stderr, `write "${now}" into 01-CONTEXT.md`);
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\n- D-1: ${now}\n  - database: MySQL\n`);
    assert.deepEqual(vals(next(wt1, '1', '--no-ui').stdout, 'step'), ['plan'], 'the new hash: closed');
    assert.equal(gsdt('worktree-guard', ['--command', 'gsd-plan-phase', '--args', '1', '--repo', wt1]).status, 0, '…the plan runs');
    // a plan exists: never open, whatever CONTEXT.md says
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\n- D-1: ${old}\n`);
    write(path.join(wt1, PD1, '01-01-PLAN.md'), '# plan\n');
    assert.ok(!steps(wt1, '1', '--no-ui').includes('stack-context'), 'a plan: never');
  });

  it('never once a plan exists, never in a repo with code, never before the yes', () => {
    const p = approved('carry-plan');
    write(path.join(p.wt1, PD1, '01-CONTEXT.md'), '# Context\n');
    write(path.join(p.wt1, PD1, '01-01-PLAN.md'), '# plan\n');
    assert.ok(!steps(p.wt1, '1', '--no-ui').includes('stack-context'), 'a plan: never');
    const code = project('carry-code', 'base = develop\ninstall = none\n', { 'package.json': '{}\n' });
    stack(code.wt1, 'init');
    fill(code.wt1);
    stack(code.wt1, 'approve');
    hasnt('a repo with code: discuss as before', next(code.wt1, '1').stdout, 'STACK-CHOICE');
    write(path.join(code.wt1, PD1, '01-CONTEXT.md'), '# Context\n');
    assert.ok(!steps(code.wt1, '1', '--no-ui').includes('stack-context'), 'a repo with code: no step');
    const un = project('carry-unapproved');
    stack(un.wt1, 'init');
    fill(un.wt1);
    write(path.join(un.wt1, PD1, '01-CONTEXT.md'), '# Context\n');
    assert.deepEqual(steps(un.wt1, '1', '--no-ui').slice(0, 2), ['stack', 'plan'], 'not approved: the stack step, as before');
  });

  it('flow = strict: the guard refuses the plan only, never discuss', () => {
    const { wt1 } = approved('carry-guard', 'base = develop\ninstall = none\nflow = strict\n');
    const guard = (cmd: string, args: string): Run => gsdt('worktree-guard', ['--command', cmd, '--args', args, '--repo', wt1]);
    assert.equal(guard('gsd-discuss-phase', '1').status, 0, 'discuss writes CONTEXT.md: never refused');
    write(path.join(wt1, PD1, '01-CONTEXT.md'), '# Context\n');
    assert.equal(guard('gsd-discuss-phase', '1').status, 0, '…also with a CONTEXT.md that does not name the file');
    const g = guard('gsd-plan-phase', '1');
    assert.equal(g.status, 2, g.out);
    has('the plan is refused', g.stderr, "BLOCKED (flow = strict): /gsd-plan-phase 1 comes after the owner's approved stack is in 01-CONTEXT.md — 01-CONTEXT.md does not name .planning/STACK-CHOICE.md");
    has('…the way out', g.stderr, 'Run: gsdt-flow-next 1 and do the stack-context step first');
    writeFileSync(path.join(wt1, PD1, '01-CONTEXT.md'), `# Context\n\n- D-1: ${stackLine(wt1)} (locked)\n`);
    assert.equal(guard('gsd-plan-phase', '1').status, 0, 'named with the current hash: the plan runs');
  });
});

describe('flow = strict: the guard and the finish gate', () => {
  const guard = (wt: string, cmd: string, args: string): Run => gsdt('worktree-guard', ['--command', cmd, '--args', args, '--repo', wt]);
  it('the guard refuses discuss, plan and execute of the Foundation phase while the step is open', () => {
    const { wt1, wt2 } = project('guard', 'base = develop\ninstall = none\nflow = strict\n');
    for (const [cmd, args] of [['gsd-discuss-phase', '1'], ['gsd-plan-phase', '1'], ['gsd-plan-phase', '1 --prd x.md'], ['gsd-execute-phase', '1']] as const) {
      const g = guard(wt1, cmd, args);
      assert.equal(g.status, 2, `${cmd} ${args}: ${g.out}`);
      has(cmd, g.stderr, `BLOCKED (flow = strict): /${cmd} 1 comes after the owner's choice of the tech stack — .planning/STACK-CHOICE.md is missing.`);
      has(`${cmd}: the way out`, g.stderr, 'Run: gsdt-flow-next 1 and do the stack step first');
    }
    assert.equal(guard(wt2, 'gsd-discuss-phase', '2').status, 0, 'another phase: no stack rule');
    assert.equal(gsdt('worktree-guard', ['--command', 'gsd-discuss-phase', '--args', '1', '--repo', wt1], { env: { GSD_SKIP_GUARD: '1' } }).status, 0, 'GSD_SKIP_GUARD=1');
    stack(wt1, 'init');
    fill(wt1);
    assert.equal(guard(wt1, 'gsd-discuss-phase', '1').status, 2, 'filled, not approved: still refused');
    stack(wt1, 'approve');
    assert.equal(guard(wt1, 'gsd-discuss-phase', '1').status, 0, 'approved: discuss runs');
    hasnt('plan: no stack line once approved', guard(wt1, 'gsd-plan-phase', '1').stderr, 'tech stack');
  });

  it('without flow = strict: nothing is refused (the flow names the step)', () => {
    const { wt1 } = project('guard-off');
    assert.equal(guard(wt1, 'gsd-discuss-phase', '1').status, 0);
    assert.equal(guard(wt1, 'gsd-execute-phase', '1').status, 0);
  });

  it('the finish gate: refused under strict, a warning otherwise, gone after the yes', () => {
    const { main, wt1, wt2 } = project('finish', 'base = develop\ninstall = none\nflow = strict\n');
    let g = flowFinishGate(main, 'phase-1-foundation', wt1);
    assert.equal(g.ok, false, g.stderr);
    has('refused', g.stderr, "✗ phase 1's tech stack is not the owner's choice yet (flow = strict): .planning/STACK-CHOICE.md is missing.");
    const skip = process.env.GSD_SKIP_GUARD;
    process.env.GSD_SKIP_GUARD = '1';
    try {
      g = flowFinishGate(main, 'phase-1-foundation', wt1);
    } finally {
      if (skip === undefined) delete process.env.GSD_SKIP_GUARD;
      else process.env.GSD_SKIP_GUARD = skip;
    }
    assert.equal(g.ok, true, 'GSD_SKIP_GUARD=1');
    has('…with a warning', g.stderr, "⚠ phase 1's tech stack is not the owner's choice yet: .planning/STACK-CHOICE.md is missing (GSD_SKIP_GUARD=1 — finishing anyway)");
    hasnt('another phase', flowFinishGate(main, 'phase-2-catalog', wt2).stderr, 'tech stack');
    writeFileSync(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\n');
    g = flowFinishGate(main, 'phase-1-foundation', wt1);
    assert.equal(g.ok, true, 'not strict');
    has('…a warning', g.stderr, "⚠ phase 1's tech stack is not the owner's choice yet: .planning/STACK-CHOICE.md is missing — gsdt-flow-next 1 (finishing anyway)");
    stack(wt1, 'init');
    fill(wt1);
    stack(wt1, 'approve');
    writeFileSync(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nflow = strict\n');
    g = flowFinishGate(main, 'phase-1-foundation', wt1);
    hasnt('approved: no stack line', g.stderr, 'tech stack');
    rmSync(path.join(wt1, FILE));
  });
});
