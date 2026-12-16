// The owner test's step (docs/plan-acceptance.md §6), black box: gsdt-flow-next's `acceptance` step
// in each state (none, missing, stale, failed, the run that could not run, ok with and without
// unclear lines), its place (after the look, before verify-work), --all and --json, the verify-work
// note that asks only the unclear lines, a phase with no screens unchanged; the guard and the finish
// gate with and without `flow = strict`; gsdt-ui sheet with the result lines on top. Throwaway
// repos with a throwaway HOME. Run: node --test tests/node/accept-step.test.ts
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { flowFinishGate } from '../../src/common.ts';
import { uiCodeState } from '../../src/ui.ts';
import { env, git, gitAt, gsdt, lf, tmp, touch, vals, write } from './g1-helpers.ts';
import type { Run } from './g1-helpers.ts';
import { ACCEPT_LINES, uiFixAccept, uiFixCheck, uiFixLook } from './ui-fixture.ts';

const has = (what: string, text: string, pat: string | RegExp): void => assert.ok(typeof pat === 'string' ? text.includes(pat) : pat.test(text), `${what}: no ${String(pat)} in:\n${text}`);
const hasnt = (what: string, text: string, pat: string | RegExp): void => assert.ok(!(typeof pat === 'string' ? text.includes(pat) : pat.test(text)), `${what}: unexpected ${String(pat)} in:\n${text}`);
const SPEC = '# Requirements\n\n1. A thing can be bought.\n';
const FAIL = [...ACCEPT_LINES, { id: 'A3', verdict: 'fail' as const, name: 'A thing cannot be bought twice', saw: 'it was bought twice', picture: 'a3-3.png' }];

/**
 * A repo with phase 5 (screens) built, reviewed, verified, its pages checked and looked at: the
 * next step is the owner test. `pd` is the phase folder in the worktree.
 */
function phase(name: string, conf = 'base = develop\ninstall = none\n'): { main: string; wt: string; pd: string } {
  const main = tmp(name);
  git(main, 'init', '-q', '-b', 'develop');
  write(path.join(main, '.gsd.conf'), conf);
  write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 5: Shop\n\n**Goal**: buy things\n');
  write(path.join(main, '.planning/phases/05-shop/.keep'), '');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'plan');
  const wt = `${main}-phase-5`;
  git(main, 'worktree', 'add', '-q', '-b', 'phase-5-shop', wt);
  const pd = path.join(wt, '.planning/phases/05-shop');
  for (const f of ['05-CONTEXT.md', '05-UI-SPEC.md', '05-01-PLAN.md', '05-01-SUMMARY.md', '05-REVIEWS.md', '05-VERIFICATION.md']) touch(path.join(pd, f));
  write(path.join(pd, '05-SPEC.md'), SPEC);
  git(wt, 'add', '-A');
  git(wt, 'commit', '-qm', 'built');
  uiFixCheck(pd, '05', 'passed', 'cap1', uiCodeState(wt, env()));
  uiFixLook(pd, '05', 'cap1');
  return { main, wt, pd };
}
const next = (wt: string, ...args: string[]): Run => gsdt('flow-next', ['5', '--repo', wt, ...args], { env: { GSD_TRACKER: undefined } });
const step = (wt: string): string => vals(next(wt).stdout, 'step')[0] ?? '';
const all = (wt: string): string[] => vals(next(wt, '--all').stdout, 'step');

describe('gsdt-flow-next — the acceptance step', () => {
  it('each state, in order: missing, failed (could not run), stale (capture, requirements), failed, ok', () => {
    const { wt, pd } = phase('states');
    let o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['acceptance'], o);
    assert.deepEqual(vals(o, 'run'), ['gsdt-accept run 5']);
    assert.deepEqual(vals(o, 'then'), ['commit .planning/phases/05-shop/05-ACCEPTANCE.md and .planning/phases/05-shop/05-ACCEPTANCE-TESTS.md']);
    has('missing: why', o, /^note=the owner test never ran \(no 05-ACCEPTANCE\.md\): run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): the owner test: the reviewer \(codex\) plays the business owner who never saw the code/m);
    has('…load the part accept of the gsdt-domain skill first', o, /^note=[^\n]*run gsdt-rules skill gsdt-domain --part accept and follow what it prints/m);
    has('…a fail: fix or take it to the owner', o, 'gsdt-accept overrule 5 <A-id> --by "<who>: <why>". Never argue with the reviewer in the file');
    has('…the fallback for a reviewer that cannot run', o, 'gsdt-accept run 5 --print-brief, then gsdt-accept run 5 --from <file> --reviewer "<agent> (fallback: <why>)"');
    has('…how to start the helper, and stop when none can run', o, /takes the room \(how to start one: gsdt-rules helper\).*once per reviewer stage; if no helper can run, tell the user and stop/);
    // status: error → what could not run
    uiFixAccept(wt, pd, '05', { error: 'nothing answers at http://localhost:3005' });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'run'), ['gsdt-accept run 5'], o);
    has('error: what could not run', o, /^note=the last owner test could not run: nothing answers at http:\/\/localhost:3005: run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): fix what could not run/m);
    // a file that does not count reads as missing
    writeFileSync(path.join(pd, '05-ACCEPTANCE.md'), 'status: retry\n');
    has('a file that does not count', next(wt).stdout, /^note=05-ACCEPTANCE\.md: 0 scenario\(s\) wait for their retry/m);
    // stale: another capture
    uiFixAccept(wt, pd, '05', { capture: 'cap0' });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'run'), ['gsdt-accept run 5']);
    has('stale capture: why, and run it again', o, /^note=05-ACCEPTANCE\.md tested other pictures \(capture cap0, now cap1\): run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): run it again/m);
    // stale: other requirements
    uiFixAccept(wt, pd, '05', { spec: 'old' });
    has('stale requirements', next(wt).stdout, /^note=the requirements changed after the owner test: run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): run it again/m);
    // failed: fix the screen, or the owner's word
    uiFixAccept(wt, pd, '05', { results: FAIL });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['acceptance']);
    assert.deepEqual(vals(o, 'run'), [], 'failed: nothing to run until the screen is fixed');
    assert.deepEqual(vals(o, 'then'), ['gsdt-ui check 5, gsdt-ui look 5, then gsdt-accept run 5']);
    has('failed: the line', o, /^note=failed: A3 A thing cannot be bought twice \(see \.planning\/phases\/05-shop\/05-ACCEPTANCE\.md\)\. run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): fix the screen/m);
    has('…or the owner', o, 'gsdt-accept overrule 5 <A-id> --by "<who>: <why>". Never argue with the reviewer in the file');
    // ok after the owner's word: verify-work asks only the unclear line
    uiFixAccept(wt, pd, '05', { results: FAIL, owner: [{ id: 'A3', text: 'accepted 2026-12-08 Mo: a second order is fine' }] });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['verify-work'], o);
    has('ok with an unclear line: ask only it', o, /try every item yourself.*\. The owner test \(05-ACCEPTANCE\.md\) passed — \d+ of \d+ judged on a screen, 1 not\. Of what was agreed, ask the user only these: A2 — The buyer gets an email: not on a screen$/m);
    // passed with more unclear lines than passed ones: said plainly
    const many = [ACCEPT_LINES[0] as never, ...['A2', 'A3', 'A4'].map((id) => ({ id, verdict: 'unclear' as const, name: `Thing ${id}`, saw: 'not on a screen', picture: '' }))];
    uiFixAccept(wt, pd, '05', { results: many });
    has('mostly unclear: the count and the warning', next(wt).stdout, /\. The owner test \(05-ACCEPTANCE\.md\) passed — 1 of 4 judged on a screen, 3 not; ⚠ more lines are unclear \(3\) than were judged on a screen \(1\): no line failed, but most of what was agreed was not seen working on a screen\. Of what was agreed, ask the user only these: A2 — /m);
    // only "cannot test" lines (no walk): 0 judged on a screen, each asked in verify-work
    const cannot = ['A1', 'A2'].map((id) => ({ id, verdict: 'unclear' as const, name: `"Rule ${id}" — a measured contrast`, saw: 'no screen can show it: nothing was walked or judged', picture: '' }));
    uiFixAccept(wt, pd, '05', { results: cannot });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['verify-work'], o);
    has('no walk: 0 judged, the warning, both lines asked', o, /\. The owner test \(05-ACCEPTANCE\.md\) passed — 0 of 2 judged on a screen, 2 not; ⚠ more lines are unclear \(2\) than were judged on a screen \(0\): no line failed, but most of what was agreed was not seen working on a screen\. Of what was agreed, ask the user only these: A1 — "Rule A1" — a measured contrast: no screen can show it: nothing was walked or judged; A2 — "Rule A2"/m);
    // a file with the record per requirement: counted against the requirements; the ones with no test asked too
    uiFixAccept(wt, pd, '05', { results: ACCEPT_LINES, reqs: [
      { id: 'R1', state: 'passed', by: ['A1'], text: 'A thing is bought' },
      { id: 'R2', state: 'needs other evidence', by: ['A2'], text: 'The buyer gets an email' },
      { id: 'R3', state: 'no test', by: [], text: 'A thing can be returned' },
    ] });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['verify-work'], o);
    has('by requirement: the line, the warning, the untested asked', o, /\. The owner test \(05-ACCEPTANCE\.md\) passed — 1 of 3 requirements seen working on a screen; 1 needs other evidence; 1 has no test: R3 \(the user checks them in verify-work\); ⚠ no line failed, but most of what was agreed was not seen working on a screen: 2 of 3 requirements need other evidence or have no test\. Of what was agreed, ask the user only these: A2 — The buyer gets an email: not on a screen; R3 — A thing can be returned \(no scenario tested it\)$/m);
    // stale: the check ran again on changed code (same capture); a file with no code: line is current
    uiFixAccept(wt, pd, '05', { code: 'other-code' });
    has('stale code: why, and run it again', next(wt).stdout, /^note=05-ACCEPTANCE\.md tested older code \(the UI check ran again on changed code\): run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): run it again — a new capture or changed code walks/m);
    uiFixAccept(wt, pd, '05', { code: uiCodeState(wt, env()) });
    assert.deepEqual(all(wt).includes('acceptance'), false, 'the same code: ok');
    // ok, nothing unclear: the verify-work note as before
    uiFixAccept(wt, pd, '05', { results: [ACCEPT_LINES[0] as never] });
    o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['verify-work']);
    hasnt('ok, nothing unclear', o, 'ask the user only these');
    // an open UAT: the unclear lines too
    uiFixAccept(wt, pd, '05');
    write(path.join(pd, '05-UAT.md'), '---\nstatus: partial\n---\n');
    has('open UAT items + the unclear line', next(wt).stdout, /^note=open UAT items: 05-UAT\.md\(partial\)\. The owner test .* ask the user only these: A2 — /m);
    // --json carries the step
    rmSync(path.join(pd, '05-ACCEPTANCE.md'));
    assert.equal((JSON.parse(next(wt, '--json').stdout.trim()) as { step: string }).step, 'acceptance');
  });

  it('an owner test committed after a complete UAT, with unclear lines, opens verify-work again for those lines only', () => {
    const { wt, pd } = phase('uat-newer');
    const commitAt = (date: string, msg: string): void => {
      git(wt, 'add', '-A');
      gitAt(wt, date, 'commit', '-q', '--allow-empty', '-m', msg);
    };
    uiFixAccept(wt, pd, '05'); // passed, A2 unclear
    commitAt('2026-01-01T10:00:00', 'owner test');
    write(path.join(pd, '05-UAT.md'), '---\nstatus: complete\n---\n');
    commitAt('2026-01-01T11:00:00', 'uat');
    assert.equal(step(wt), 'code-review', 'the UAT came after the owner test: nothing to ask again');
    // the owner test ran again after the complete UAT and has an unclear line
    writeFileSync(path.join(pd, '05-ACCEPTANCE.md'), `${readFileSync(path.join(pd, '05-ACCEPTANCE.md'), 'utf8')}\n`);
    assert.equal(step(wt), 'code-review', 'not committed yet: taken as current, nothing reopens');
    commitAt('2026-01-01T12:00:00', 'owner test again');
    const o = next(wt).stdout;
    assert.deepEqual(vals(o, 'step'), ['verify-work'], o);
    assert.deepEqual(vals(o, 'run'), ['/gsd-verify-work 5']);
    has('…why, and only the unclear line', o, /^note=05-ACCEPTANCE\.md was committed after the last complete UAT: the owner test ran again and has unclear lines the user was not asked about\. The owner test \(05-ACCEPTANCE\.md\) passed — .* ask the user only these: A2 — The buyer gets an email: not on a screen$/m);
    // nothing unclear in the newer run: nothing to ask
    uiFixAccept(wt, pd, '05', { results: [ACCEPT_LINES[0] as never] });
    commitAt('2026-01-01T13:00:00', 'owner test, all passed');
    assert.equal(step(wt), 'code-review', 'a newer owner test with no unclear line: nothing reopens');
    // a UAT not committed is current
    uiFixAccept(wt, pd, '05');
    commitAt('2026-01-01T14:00:00', 'owner test, unclear again');
    assert.equal(step(wt), 'verify-work', 'newer again');
    writeFileSync(path.join(pd, '05-UAT.md'), '---\nstatus: complete\n---\n\nasked A2: fine\n');
    assert.equal(step(wt), 'verify-work', 'a committed UAT is older still (the edit is not committed)');
    commitAt('2026-01-01T15:00:00', 'uat again');
    assert.equal(step(wt), 'code-review', 'the UAT answered after it: closed');
  });

  it('the reviewer per session: the other agent when not set; the same AI is said first in the note', () => {
    const at = (wt: string, session: string): string => gsdt('flow-next', ['5', '--repo', wt], { env: { GSD_SESSION_PROVIDER: session, GSD_TRACKER: undefined } }).stdout;
    const SAME = /^note=the reviewer is the same AI as the builder \(review_provider = codex, and codex runs this session\): name another reviewer in \.gsd\.conf, or remove the key\. the owner test never ran/m;
    const unset = phase('rv-unset');
    has('a Codex session, not set: the reviewer is claude', at(unset.wt, 'codex'), 'the reviewer (claude) plays the business owner');
    has('a Claude session, not set: codex', at(unset.wt, 'claude'), 'the reviewer (codex) plays the business owner');
    hasnt('…no warning', at(unset.wt, 'codex'), 'same AI');
    const own = phase('rv-own', 'base = develop\ninstall = none\nreview_provider = codex\n');
    const o = at(own.wt, 'codex');
    assert.deepEqual(vals(o, 'step'), ['acceptance'], o);
    has('a Codex session, review_provider = codex: the warning first', o, SAME);
    hasnt('a Claude session, review_provider = codex: no warning', at(own.wt, 'claude'), 'same AI');
    hasnt('a session not known: no warning', at(own.wt, ''), 'same AI');
  });
  it('gsdt-list: the in-flight line of the phase names the step (it asks flowNext)', () => {
    const { main } = phase('list');
    const r = gsdt('list', [], { cwd: main, env: { GSD_TRACKER: undefined } });
    assert.equal(r.status, 0, r.out);
    has('in flight', r.stdout, /^ +· 5 +next: acceptance$/m);
  });

  it('its place: after the look, before verify-work; --all previews it while the check or look is open', () => {
    const { wt, pd } = phase('place');
    const a = all(wt);
    assert.equal(a.indexOf('verify-work'), a.indexOf('acceptance') + 1, a.join(' '));
    assert.equal(a[0], 'acceptance', a.join(' '));
    has('--all --json', next(wt, '--all', '--json').stdout, '{"phase":"5","step":"acceptance","run":"gsdt-accept run 5"');
    // the look is open: the look first, the owner test after it (even when it is done for this capture)
    uiFixLook(pd, '05', 'cap0');
    assert.equal(step(wt), 'ui-look');
    uiFixAccept(wt, pd, '05');
    const b = all(wt);
    assert.deepEqual(b.slice(0, 3), ['ui-look', 'acceptance', 'verify-work'], b.join(' '));
    has('…a preview says after the look', next(wt, '--all').stdout, /^note=after the look: run gsdt-rules skill gsdt-domain --part accept and follow what it prints \(run it again after a compact or a \/clear\): the owner test/m);
    // the check is stale (new code): check, look, then the owner test again
    write(path.join(wt, 'app.js'), 'code\n');
    assert.equal(step(wt), 'ui-check');
    assert.deepEqual(all(wt).slice(0, 3), ['ui-check', 'ui-look', 'acceptance']);
  });

  it('absent: no screens (output unchanged), acceptance = off, ui_gates = off, a skipped check, the UI exemption', () => {
    const { main, wt, pd } = phase('absent');
    // a phase with no screens: no step, and the output is the one it was
    for (const f of ['05-UI-SPEC.md', '05-UI-CHECK.md', '05-UI-LOOK.md']) rmSync(path.join(pd, f));
    const plain = next(wt, '--all').stdout;
    hasnt('no screens', plain, 'acceptance');
    hasnt('…nor in verify-work', plain, 'owner test');
    assert.equal(plain, next(wt, '--all', '--no-ui').stdout, 'the same with --no-ui');
    touch(path.join(pd, '05-UI-SPEC.md'));
    uiFixCheck(pd, '05', 'passed', 'cap1', uiCodeState(wt, env()));
    uiFixLook(pd, '05', 'cap1');
    assert.equal(step(wt), 'acceptance');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nacceptance = off\n');
    assert.equal(step(wt), 'verify-work', 'acceptance = off in the main checkout');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nui_gates = off\n');
    assert.ok(!all(wt).includes('acceptance'), 'ui_gates = off');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\n');
    write(path.join(pd, '05-UI-CHECK.md'), '---\nstatus: skipped\nskipped: the app needs a VPN\n---\n');
    assert.ok(!all(wt).includes('acceptance'), 'the user agreed the pages cannot be checked: nothing to test on');
    uiFixCheck(pd, '05', 'passed', 'cap1', uiCodeState(wt, env()));
    assert.equal(step(wt), 'acceptance');
    // the UI review on the base: the phase predates the checks
    touch(path.join(pd, '05-UI-REVIEW.md'));
    git(wt, 'add', '-A');
    git(wt, 'commit', '-qm', 'review');
    git(main, 'merge', '-q', '--ff-only', 'phase-5-shop');
    assert.ok(!all(wt).includes('acceptance'), 'the UI exemption');
  });
});

describe('the guard and the finish gate', () => {
  const guard = (wt: string, cmd: string, args: string, extra: Record<string, string> = {}): Run => gsdt('worktree-guard', ['--command', cmd, '--args', args, '--repo', wt], { env: extra });
  it('flow = strict: /gsd-verify-work is refused while the step is open', () => {
    const { wt, pd } = phase('guard', 'base = develop\ninstall = none\nflow = strict\n');
    let g = guard(wt, 'gsd-verify-work', '5');
    assert.equal(g.status, 2, g.out);
    has('missing', g.stderr, 'BLOCKED (flow = strict): /gsd-verify-work 5 comes after the owner test — the acceptance step is missing: the owner test never ran (no 05-ACCEPTANCE.md).');
    has('…the way out', g.stderr, 'Run: gsdt-flow-next 5 and do the acceptance step first (gsdt-accept run 5;');
    assert.equal(guard(wt, 'gsd-verify-work', '5', { GSD_SKIP_GUARD: '1' }).status, 0, 'GSD_SKIP_GUARD=1');
    uiFixAccept(wt, pd, '05', { results: FAIL });
    g = guard(wt, 'gsd-verify-work', '5');
    assert.equal(g.status, 2, 'failed: still refused');
    has('failed', g.stderr, 'the acceptance step is failed: failed: A3 A thing cannot be bought twice');
    uiFixAccept(wt, pd, '05');
    assert.equal(guard(wt, 'gsd-verify-work', '5').status, 0, 'ok: verify-work runs');
    // the flow's own verify-work step passes the guard
    assert.deepEqual(vals(next(wt).stdout, 'step'), ['verify-work']);
    assert.equal(guard(wt, 'gsd-code-review', '5').status, 0, 'other commands: no owner-test rule');
  });

  it('without flow = strict: nothing is refused (the flow names the step)', () => {
    const { wt } = phase('guard-off');
    assert.equal(guard(wt, 'gsd-verify-work', '5').status, 0);
  });

  it('the finish gate: refused under strict, a warning otherwise, gone when ok', () => {
    const { main, wt, pd } = phase('finish', 'base = develop\ninstall = none\nflow = strict\n');
    let g = flowFinishGate(main, 'phase-5-shop', wt);
    assert.equal(g.ok, false, g.stderr);
    has('refused', g.stderr, "✗ phase 5's owner test is not done (flow = strict): the acceptance step is missing — the owner test never ran (no 05-ACCEPTANCE.md).");
    has('…the way out', g.stderr, 'In the phase worktree: gsdt-flow-next 5 (its acceptance step: gsdt-accept run 5)');
    const skip = process.env.GSD_SKIP_GUARD;
    process.env.GSD_SKIP_GUARD = '1';
    try {
      g = flowFinishGate(main, 'phase-5-shop', wt);
    } finally {
      if (skip === undefined) delete process.env.GSD_SKIP_GUARD;
      else process.env.GSD_SKIP_GUARD = skip;
    }
    assert.equal(g.ok, true, 'GSD_SKIP_GUARD=1');
    has('…with a warning', g.stderr, "⚠ phase 5's owner test is not done: the acceptance step is missing — the owner test never ran (no 05-ACCEPTANCE.md) (GSD_SKIP_GUARD=1 — finishing anyway)");
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\n');
    g = flowFinishGate(main, 'phase-5-shop', wt);
    assert.equal(g.ok, true, 'not strict');
    has('…a warning', g.stderr, "⚠ phase 5's owner test is not done: the acceptance step is missing — the owner test never ran (no 05-ACCEPTANCE.md) — gsdt-flow-next 5 (finishing anyway)");
    uiFixAccept(wt, pd, '05');
    write(path.join(main, '.gsd.conf'), 'base = develop\ninstall = none\nflow = strict\n');
    g = flowFinishGate(main, 'phase-5-shop', wt);
    hasnt('ok: no owner-test line', g.stderr, 'owner test');
  });
});

describe('gsdt-ui sheet: the owner test on top', () => {
  it('the result lines when the file counts for this capture, escaped; gone when it does not', () => {
    const { wt, pd } = phase('sheet');
    const shots = path.join(pd, '05-SHOTS');
    const sheet = path.join(shots, 'index.html');
    const page = '<!doctype html>\n<html><head></head><body>\n<h1>Phase 5 — pictures</h1>\n<p><span class="status">passed</span> <span class="meta">capture cap1</span></p>\n<p class="part">The jobs, step by step</p>\n</body></html>\n';
    write(sheet, page);
    write(path.join(shots, 'accept/a3-3.png'), 'png');
    const open = (): string => {
      const r = gsdt('ui', ['sheet', '5', '--repo', wt]);
      assert.equal(r.status, 0, r.out);
      return lf(readFileSync(sheet, 'utf8'));
    };
    assert.equal(open(), page, 'no owner test: the sheet as the check wrote it');
    uiFixAccept(wt, pd, '05', {
      results: [...ACCEPT_LINES, { id: 'A3', verdict: 'fail', name: 'A <b>thing</b> & more', saw: 'it was "bought" twice', picture: 'a3-3.png' }],
      owner: [{ id: 'A3', text: 'accepted 2026-12-08 Mo: <fine>' }],
    });
    let h = open();
    const top = h.indexOf('<p class="part">The owner test</p>');
    assert.ok(top > h.indexOf('class="status"') && top < h.indexOf('The jobs, step by step'), `on top, under the status line:\n${h}`);
    has('pass', h, '<b style="color:#15803d">pass</b> · A1 A thing is bought — &quot;Bought&quot; shows (a1-2.png)</li>');
    has('unclear', h, '<b style="color:#a16207">unclear</b> · A2 The buyer gets an email — not on a screen</li>');
    has('fail, escaped, the picture linked, the owner said so', h, '<b style="color:#b91c1c">fail</b> · A3 A &lt;b&gt;thing&lt;/b&gt; &amp; more — it was &quot;bought&quot; twice (<a href="accept/a3-3.png">a3-3.png</a>) — <b>accepted by the owner:</b> accepted 2026-12-08 Mo: &lt;fine&gt;</li>');
    has('the counts', h, '1 pass, 1 fail, 1 unclear.');
    has('how much was judged on a screen', h, '<p>2 of 3 judged on a screen; 1 not judged: they are for you to try.</p>');
    hasnt('…no warning: not more unclear than passed', h, '⚠');
    hasnt('nothing raw', h, '<fine>');
    assert.equal(open(), h, 'opened again: one block, not two');
    // another capture: the block goes
    uiFixAccept(wt, pd, '05', { capture: 'cap0' });
    h = open();
    assert.equal(h, page, 'a test of other pictures is not shown');
  });
});

describe('doctor T040: the owner test of a merged phase', () => {
  it('only a fail line with no owner line — never status: error, missing or stale', () => {
    const { main, wt, pd } = phase('doctor', 'base = develop\ninstall = none\nflow = strict\n');
    write(path.join(wt, '.planning/ROADMAP.md'), '# Roadmap\n\n- [x] **Phase 5: Shop**\n\n### Phase 5: Shop\n\n**Goal**: buy things\n');
    const land = (): void => {
      git(wt, 'add', '-A');
      git(wt, 'commit', '-qm', 'landed', '--allow-empty');
      git(main, 'merge', '-q', '--ff-only', 'phase-5-shop');
    };
    type F = { code: string; message: string; fix: string };
    const t040 = (): F | undefined => {
      const r = gsdt('doctor', ['--json', '--repo', main], { env: { GSD_TRACKER: undefined } });
      const j = JSON.parse(r.stdout) as { findings: F[] };
      return j.findings.find((f) => f.code === 'T040' && f.message.startsWith('Phase 5 '));
    };
    // landed with no owner test (before the step existed): no acceptance debt
    land();
    let f = t040();
    hasnt('no file: not listed', f?.message ?? '', 'acceptance');
    hasnt('…no run fix', f?.fix ?? '', 'gsdt-accept');
    // a fail line with no owner line: listed, with the overrule (an audit shows the result, the overrule records it)
    uiFixAccept(wt, pd, '05', { results: FAIL });
    land();
    f = t040();
    has('failed: listed', f?.message ?? '', 'acceptance(failed)');
    has('…the overrule on the base; an audit only shows the result', f?.fix ?? '', 'the owner test failed (A3): with the owner\'s yes, in the main checkout, gsdt-accept overrule 5 <A-id> --by "<who>: <why>"; after a fix, gsdt-accept audit --phase 5 shows the result and the overrule records it');
    hasnt('…never gsdt-accept run', f?.fix ?? '', 'gsdt-accept run');
    // stale (another capture) but failed: still listed
    uiFixAccept(wt, pd, '05', { results: FAIL, capture: 'cap0' });
    land();
    has('stale and failed: listed', t040()?.message ?? '', 'acceptance(failed)');
    // stale and passed: not listed
    uiFixAccept(wt, pd, '05', { capture: 'cap0' });
    land();
    hasnt('stale, no fail: not listed', t040()?.message ?? '', 'acceptance');
    // the owner's word: not listed
    uiFixAccept(wt, pd, '05', { results: FAIL, owner: [{ id: 'A3', text: 'accepted 2026-12-08 Mo: fine' }] });
    land();
    hasnt('overruled: not listed', t040()?.message ?? '', 'acceptance');
    // could not run: a test that never ran is no debt (nothing could clear it)
    uiFixAccept(wt, pd, '05', { error: 'nothing answers' });
    land();
    f = t040();
    hasnt('error: not listed', f?.message ?? '', 'acceptance');
    hasnt('…no owner-test fix', f?.fix ?? '', 'gsdt-accept');
  });
});
