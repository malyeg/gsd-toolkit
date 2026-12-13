// gsdt-accept — the owner test of a phase with screens (docs/plan-acceptance.md): the repo's
// reviewer (review_provider) plays the business owner. In a room outside the repo, with only the
// requirements, the user and jobs, the knowledge base and the pictures of the last passed UI check
// (never the code), it writes test scenarios; the toolkit walks them in a browser (the gsdt-ui
// check runner, accept mode); the reviewer judges the pictures. Phase worktree only.
// The steps and the files are src/accept.ts (acceptStep is THE answer to "is the step open");
// the briefs are src/accept-text.ts; what it shares with gsdt-reqs is src/domain-cli.ts.
// Launcher: bin/gsdt-accept -> src/launch.mjs accept.
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { acceptanceProblem, base, chomp, commandOnPath, git, isDir, isFile, phaseBranch, phaseDir, toolkitRepo } from '../common.ts';
import {
  AcceptCannot, AcceptNotTaken, acceptAuditInputs, acceptCoverage, acceptFiles, acceptFixesText, acceptParse, acceptPaths, acceptPipeline, acceptRecordError,
  acceptRoomRemove, acceptRoomWall, acceptSecretNames, acceptSpec, acceptStage, acceptStep, acceptTestsRead, acceptText, acceptUrlLocal, acceptWalkFromReport, acceptWidth,
  checkPictures, layoutJobs, layoutPagesOf,
} from '../accept.ts';
import type { AcceptFiles, AcceptOwner, AcceptPaths, AcceptResult, AcceptWalker } from '../accept.ts';
import { DOMAIN_DIR, domainToday } from '../domain.ts';
import { cli, phasePlace, place, Quit, readFromFile, readText, runCli, say } from '../domain-cli.ts';
import type { PhasePlace } from '../domain-cli.ts';
import { GSD_GEMINI_GONE, providerGone, REVIEWER_CHOICES, REVIEW_PROVIDER_AMBIGUOUS, reviewerFor, reviewerKnown, reviewerPick, reviewerRun, sessionProvider, shellQuote } from '../provider.ts';
import { relUnder } from '../spawn.ts';
import { err, out } from '../stdio.ts';
import { uiCheckState, uiField, uiFm, uiInputsState, uiTasks } from '../ui.ts';
import { acceptWalk, pagesWalk, resolveUrl } from './ui.ts';

export const HELP = `
gsdt-accept — the owner test of a phase with screens. The repo's reviewer
(review_provider) plays the business owner who never saw the code: in a room
outside the repo with only the requirements (<P>-SPEC.md, else the roadmap's
goal and success criteria), the user and the jobs, the knowledge base and the
pictures of the last passed UI check, it writes test scenarios; they are walked
in a browser (the gsdt-ui check runner); it judges the pictures.

Usage:
  gsdt-accept run [<N>] [--fresh]
                     run the test: <P>-ACCEPTANCE-TESTS.md (the scenarios) and
                     <P>-ACCEPTANCE.md (one line per scenario: pass, fail or
                     unclear). A new capture, or a check on changed code,
                     walks the kept scenarios again; only those whose
                     pictures changed are judged again (none changed: no
                     reviewer call, the verdicts stand); changed
                     requirements (or --fresh) start over. One retry round
                     for scenarios whose steps were wrong. Only "cannot test"
                     lines: nothing to walk, each is recorded unclear
  gsdt-accept run [<N>] --print-brief [--fresh]
                     build the room, keep it, and print the brief the test waits
                     for (a fallback helper works in that room)
  gsdt-accept run [<N>] --from <file> --reviewer "<who> (fallback: <why>)" [--fresh]
                     hand in that helper's answer
  gsdt-accept recheck <N> <A-id> [<A-id> ...]
                     intermediate browser feedback after a scoped edit
                     (opt in with GSDT_TARGETED_RECHECKS=1). Walk only the
                     named, previously defined scenarios and save their
                     pictures outside the worktree. After edits, the normal
                     UI and owner tests supply the final evidence.
  gsdt-accept overrule [<N>] <A-id> --by "<who>: <why>"
                     after the owner's yes: a fail line the owner accepts. A
                     landed phase (its branch gone, its folder on the base):
                     in the main checkout on the base; it prints the commit
                     line and never commits
  gsdt-accept status [<N>]
                     the state of the step, the result lines and, per
                     requirement id, passed / failed / needs other evidence /
                     no test (read-only)

Coverage is counted against the agreed requirements: each gets an id (the
ones the text has, else its numbered lines R1, R2, …); a scenarios answer
that leaves an id out is sent back once; what is still out is recorded as
no test (never a fail by itself) and verify-work asks the user about it.

  <N>      phase number; default: from the current phase-<N>-* branch
  --repo   the checkout to work in (default: the current one)

run and status run only in the phase's own phase-<N>-* worktree, after a
passed gsdt-ui check. gsdt-flow-next says when the step is open.

Exit: 0 done; 1 wrong place, missing file or refused (run: also when a
scenario failed — read <P>-ACCEPTANCE.md); 3 the test could not run —
reason=no-check | no-requirements | walk | usage-limit | not-installed |
no-run-for-provider | no-wall | empty | incomplete — <P>-ACCEPTANCE.md says
status: error (a fallback answer that does not count, or no requirements,
records nothing); 64 usage. no-wall: before a Codex reviewer enters the room,
codex sandbox must fail to read a file outside it and read one inside it;
when it does not, Codex or the toolkit needs an update and the reviewer is
never started.

\`acceptance = off\` in .gsd.conf turns the test off for the repo.

The audit: the same test with no phase step and no gate — for a landed
phase, or for an app with no phase at all. Fresh pictures of the pages
first (and the ## Tasks walked), then the same room, scenarios, walk and
judging. Nothing is written into the repo; nothing reads an audit.

  gsdt-accept audit --phase <N>                 a closed phase of this checkout:
                     its <P>-SPEC.md (else its roadmap section), its <P>-LAYOUT.md
  gsdt-accept audit <file> --reqs <reqs-file>   no phase at all (any folder)
  gsdt-accept audit --phase <N> <file>          the phase's requirements, your page file
      [--out <dir>] [--reviewer <who>] [--remote] [--print-brief] [--from <f>]

  <file>        LAYOUT-shaped, as for gsdt-ui walk: url:, user:, pages:,
                optional ## Sign in ({env:NAME} values stay in the runner)
                and ## Tasks
  --out         the folder for ACCEPTANCE.md, ACCEPTANCE-TESTS.md, FIXES.md
                (one item per fail line, a list for gsdt-batch --file), the
                pictures (pictures/) and the walk (walk/). Default: a new
                folder in the temp dir. Never inside the repo; a folder that
                is not empty only when an audit wrote it
  --reviewer    outside a set-up repo: the reviewer (claude, codex, agy or
                custom; default: the other agent than the one that runs this
                session, codex when not known). In a set-up repo it is
                review_provider.
                With --from: the helper's name, "<who> (fallback: <why>)"
  --remote      allow a url: that is not this machine (localhost, 127.0.0.1,
                ::1): the test writes to the app — it really books the visit
  --print-brief, --from <f>
                a reviewer with no run here (agy, custom): one stage at a
                time, as for run; keep the same --out

Exit (audit): 0 it ran (also with fail lines — the report is the result);
3 it could not run — reason=no-phase | no-requirements | no-pages | pages |
app | remote | pictures | walk | usage-limit | not-installed |
no-run-for-provider | no-wall | empty | incomplete (ACCEPTANCE.md and FIXES.md in --out
say so); 64 usage.
`;

const C = cli('gsdt-accept');
const { die, usage } = C;

// ── run ─────────────────────────────────────────────────────────────────────

type RunOpts = { fresh: boolean; printBrief: boolean; from: string; reviewer: string };

/** Use the same sign-in, URL, Playwright and steps for final and intermediate walks. */
function phaseWalker(top: string, n: string, layout: string, user: string): AcceptWalker {
  const lay = uiTasks(layout);
  return (scenarios, width, outDir) => {
    const signProblems = lay.problems.filter((x) => x.startsWith('Sign in') || x.startsWith('two ## Sign in'));
    if (signProblems.length > 0) return { ok: false, error: `## Sign in in ${path.basename(layout)} cannot be walked: ${signProblems.join('; ')}` };
    const u = resolveUrl(top, layout, parseInt(n.split('.')[0] as string, 10));
    if (!u.ok) return { ok: false, error: u.error };
    return acceptWalk({
      repoDir: top, url: u.url, signin: lay.signin, user, approot: uiField(layout, 'app'),
      approotFrom: `app: in ${path.basename(layout)}`, label: n, scenarios, width, outDir,
    });
  };
}

function doRecheck(repo: string, phase: string, ids: string[]): number {
  if (process.env.GSDT_TARGETED_RECHECKS !== '1') usage('recheck requires GSDT_TARGETED_RECHECKS=1');
  if (ids.length === 0 || new Set(ids).size !== ids.length || ids.some((id) => !/^A[0-9]+$/.test(id))) {
    usage('recheck needs distinct scenario IDs: gsdt-accept recheck <N> <A-id> [<A-id> ...]');
  }
  const { top, n, pd, p } = phasePlace(C, repo, phase, 'recheck');
  const final = `gsdt-ui check ${n}, gsdt-ui look ${n}, then gsdt-accept run ${n}`;
  const F = acceptFiles(pd, p);
  const tests = acceptTestsRead(F.tests);
  const spec = acceptSpec(top, pd, p);
  const oldLayout = uiFm(F.check, 'code').split('+')[1];
  const inputs = uiInputsState(top, pd, p);
  const newLayout = inputs.split('+')[1];
  const check = uiCheckState(top, pd, p, 'nostale');
  if (tests === null || tests.problems.length > 0 || spec.hash === '' || tests.header.get('spec') !== spec.hash
      || check !== 'passed' || !oldLayout || oldLayout === 'none' || oldLayout !== newLayout) {
    return die(`requirements, scenarios or layout lack matching evidence. Run the full checks: ${final}`);
  }
  const selected = tests.scenarios.filter((s) => ids.includes(s.id));
  if (selected.length !== ids.length) return die(`unknown or unwalkable scenario IDs: ${ids.filter((id) => !selected.some((s) => s.id === id)).join(', ')}`);
  if (selected.length === tests.scenarios.length) return die(`selection covers every scenario. Run the full checks: ${final}`);

  const output = mkdtempSync(path.join(tmpdir(), 'gsdt-recheck-'));
  const { user } = layoutJobs(F.layout);
  const walk = phaseWalker(top, n, F.layout, user)(selected, acceptWidth(F.layout), output);
  if (!walk.ok) {
    rmSync(output, { recursive: true, force: true });
    err(`✖ targeted walk could not run: ${walk.error}\n`);
    return 3;
  }
  const report = path.join(output, 'RECHECK.md');
  writeFileSync(report, walk.report.replace(/^code:[^\r\n]*$/m, `code: ${inputs}`));
  const walked = acceptWalkFromReport(walk.report, new Map(selected.map((s) => [s.id, ''])));
  for (const w of walked) say(`  ${w.id}: ${w.done ? 'walk complete' : w.stopped}`);
  say(`Intermediate browser evidence for ${ids.join(', ')}: ${report}`);
  say(`Inspect the pictures against each expected outcome. Final evidence: ${final}`);
  return walked.every((w) => w.done) && /^status: passed\r?$/m.test(walk.report) ? 0 : 1;
}

/**
 * The inputs of the pipeline, gathered from the phase (the only place that reads the phase
 * folder): the requirements, the user and jobs and pages of the LAYOUT, the knowledge base, the
 * pictures of the last passed check, the app and its sign-in, the width, the files.
 */
function doRun(repo: string, n0: string, o: RunOpts): number {
  const { top, main, n, pd, p, rel } = phasePlace(C, repo, n0, 'run');
  const F = acceptFiles(pd, p);
  const paths = acceptPaths(F);
  const step = acceptStep(top, pd, p, main);
  if (step.noRequirements) {
    // nothing to test against: no file is written (the step is none, so the flow goes on)
    err(`✖ gsdt-accept run: the owner test could not run — reason=no-requirements: ${step.why}\n`);
    err(`  nothing recorded; write ${p}-SPEC.md (or the phase's section in .planning/ROADMAP.md) first\n`);
    throw new Quit(3);
  }
  if (step.state === 'none') die(`phase ${n} has no owner test: ${step.why}`);
  const rv = reviewerFor(main, sessionProvider());
  const rp = rv.reviewer;
  const fallback = o.printBrief || o.from !== '';
  const who = o.from !== '' ? o.reviewer.trim() : rp;
  // the reviewer is the builder's own AI: said on stderr and in the file (words, never a gate)
  const sameAi = rv.warning !== '' && !fallback;
  if (sameAi) err(`⚠ gsdt-accept run: ${rv.warning} (review_provider = ${rp}, and ${rp} runs this session); name another reviewer in .gsd.conf, or remove the key\n`);
  const cmd = `gsdt-accept run ${n}`;
  // with --print-brief, stdout is the brief: every other line goes to stderr
  const note = (x: string): void => (o.printBrief ? err(`${x}\n`) : say(x));
  const cannot = (e: AcceptCannot): never => {
    acceptRecordError(paths, { n, p, who: who || rp, reason: e.reason, detail: e.detail, sameAi });
    err(`✖ gsdt-accept run: the owner test could not run — reason=${e.reason}: ${e.detail}\n`);
    err(`  recorded in ${rel(F.acc)} (status: error)\n`);
    if (e.next !== '') err(`  next: ${e.next}\n`);
    throw new Quit(3);
  };

  try {
    const spec = acceptSpec(top, pd, p);
    const cs = uiCheckState(top, pd, p);
    if (cs !== 'passed') throw new AcceptCannot('no-check', `the UI check is ${cs}: the test starts from the pictures of a passed check`, `gsdt-ui check ${n}`);
    const capture = uiFm(F.check, 'capture');
    // the check's inputs hash: changed code walks again; only the walks that changed are judged again
    const code = uiFm(F.check, 'code');
    const width = acceptWidth(F.layout);
    const st = acceptStage(paths, spec, capture, width, o.fresh, code);
    if (st.stage === 'done' && !o.fresh) {
      if (fallback) die(`${rel(F.acc)} is done for capture ${capture}: no brief waits for a reviewer (--fresh starts over)`);
      if (step.state === 'ok') {
        say(`✔ ${rel(F.acc)} already holds the owner test of capture ${capture} — nothing to do (--fresh writes new scenarios)`);
        return 0;
      }
      die(`${rel(F.acc)}: ${step.why}. Fix the screen, run gsdt-ui check ${n}, then ${cmd} again; or, with the owner's yes: gsdt-accept overrule ${n} <A-id> --by "<who>: <why>"`);
    }
    const jobs = layoutJobs(F.layout);
    const walkPhase = phaseWalker(top, n, F.layout, jobs.user);
    const walker: AcceptWalker = (scenarios, width, outDir) => {
      // The pictures stay local, like the check's.
      mkdirSync(F.shots, { recursive: true });
      if (!isFile(`${F.shots}/.gitignore`)) writeFileSync(`${F.shots}/.gitignore`, '*\n');
      return walkPhase(scenarios, width, outDir);
    };
    const domainDir = `${top}/${DOMAIN_DIR}`;
    const res = acceptPipeline({
      n, p, label: `phase ${n}`, spec,
      room: {
        user: jobs.user, jobs: jobs.jobs, pages: layoutPagesOf(F.layout), domainDir: isDir(domainDir) ? domainDir : '',
        pictures: { dir: F.shots, list: checkPictures(F.check) }, hide: [top, main],
      },
      capture, code, width, paths, walker, rp, who, sameAi, wall: acceptRoomWall(), secrets: acceptSecretNames(F.layout),
      fresh: o.fresh, printBrief: o.printBrief, from: o.from !== '' ? readFromFile(C, o.from) : null, cmd, note, print: out,
    });
    if (res.kind === 'printed') return 0;
    if (res.kind === 'waiting') {
      say(`✔ the answer is in. Next, ${res.what}: give a fresh helper (how to start one: gsdt-rules helper) the text of ${cmd} --print-brief, then: ${cmd} --from <file> --reviewer "<who> (fallback: <why>)"`);
      return 0;
    }
    if (res.kept !== undefined) {
      say(`✔ ${res.kept.walked} scenario(s) walked again: all screens the same, the verdicts stand — no reviewer call (last judged ${res.kept.judged})`);
    }
    return report(F, rel, n, res.results, res.owner);
  } catch (e) {
    if (e instanceof AcceptCannot) {
      if (e.reason === 'ambiguous-provider') usage(e.detail);
      return cannot(e);
    }
    if (e instanceof AcceptNotTaken) {
      err(`✖ gsdt-accept run: the answer does not count — reason=incomplete: ${e.message}\n`);
      err(`  nothing recorded; have the helper answer in the brief's form (${cmd} --print-brief), then hand it in again\n`);
      throw new Quit(3);
    }
    throw e;
  }
}

/** the result lines, said; exit 1 when a line failed with no owner line */
function report(F: AcceptFiles, rel: (f: string) => string, n: string, results: AcceptResult[], owner: AcceptOwner[]): number {
  const count = (v: string): number => results.filter((r) => r.verdict === v).length;
  const over = new Set(owner.map((x) => x.id));
  const open = results.filter((r) => r.verdict === 'fail' && !over.has(r.id));
  say(`${open.length > 0 ? '✖' : '✔'} ${rel(F.acc)}: ${count('pass')} pass, ${count('fail')} fail, ${count('unclear')} unclear — commit it with ${rel(F.tests)}`);
  for (const r of results.filter((x) => x.verdict === 'fail')) say(`  ✖ ${r.id} ${r.name}: ${r.saw}${r.picture !== '' ? ` (${r.picture})` : ''}${over.has(r.id) ? ' — accepted by the owner' : ''}`);
  for (const r of results.filter((x) => x.verdict === 'unclear')) say(`  ? ${r.id} ${r.name}: ${r.saw}`);
  // counted against the requirements when the file records them (since the ids), else the lines
  const reqs = acceptParse(readText(F.acc)).reqs;
  for (const q of reqs.filter((x) => x.state === 'no test')) say(`  ? ${q.id} ${q.text}: no scenario tested it`);
  const cov = acceptCoverage(results, undefined, reqs);
  say(`  ${cov.line}`);
  if (cov.warning !== '') say(`  ⚠ ${cov.warning}`);
  if (open.length > 0) {
    say(`  Fix the screen (or take the line to the owner — never argue with the reviewer in the file), run gsdt-ui check ${n},`);
    say(`  then gsdt-accept run ${n} again. The owner accepts a fail with: gsdt-accept overrule ${n} <A-id> --by "<who>: <why>"`);
    return 1;
  }
  if (count('unclear') > 0 || cov.untested.length > 0) say(`  verify-work asks the user only the unclear lines${cov.untested.length > 0 ? ' and the requirements with no test' : ''}`);
  return 0;
}

// ── overrule: the owner's last word ────────────────────────────────

/** phase numbers compared as numbers (08 = 8, 02.1 = 2.1) */
const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(parseInt(x, 10)))
    .join('.');

/**
 * Where overrule may run: the phase's own worktree (as run), or — for a landed phase, whose branch
 * and worktree are gone and whose folder is on the base — the main checkout on the base branch, so
 * the debt doctor T040 lists for a merged phase can be cleared (docs/plan-acceptance.md §6).
 */
function overrulePlace(repo: string, n0: string): PhasePlace & { landed: boolean } {
  const pl = place(C, repo);
  if (/^phase-[0-9]+(?:\.[0-9]+)?-/.test(pl.branch) || n0 === '') return { ...phasePlace(C, repo, n0, 'overrule'), landed: false };
  if (!/^[0-9]+(\.[0-9]+)?$/.test(n0)) usage(`invalid phase number: ${n0}`);
  const n = n0;
  const b = base(pl.main);
  const here = `in the phase-${n}-* worktree, or — once the phase has landed — in the main checkout on ${b}`;
  if (pl.top !== pl.main || pl.branch !== b) die(`gsdt-accept overrule ${n} runs ${here} (you are on '${pl.branch || 'a detached HEAD'}')`);
  const br = phaseBranch(pl.main, normN(n));
  if (br !== '') die(`phase ${n} has not landed: its branch ${br} is here — overrule in its worktree (gsdt-start -p ${n})`);
  const ph = phaseDir(pl.top, `phase-${n}-`);
  if (ph === null) die(`no .planning/phases/ folder for phase ${n} in ${pl.top}`);
  const { pd, p } = ph as { pd: string; p: string };
  const rel = (f: string): string => relUnder(pl.top, f);
  const acc = acceptFiles(pd, p).acc;
  if (chomp(git(pl.top, ['ls-files', '--', rel(acc)]).stdout) === '') die(`${rel(acc)} is not on ${b}: a landed phase's owner test is overruled on the base only`);
  return { ...pl, n, pd, p, rel, landed: true };
}

function doOverrule(repo: string, n0: string, id0: string, by0: string): number {
  const { n, pd, p, rel, landed } = overrulePlace(repo, n0);
  const F = acceptFiles(pd, p);
  const id = id0.trim();
  if (!/^A[0-9]+$/.test(id)) usage(`overrule takes a result id (A1, A2, …), not "${id}"`);
  const by = by0.trim();
  if (!/^[^:]+?[ \t]*:[ \t]*\S/.test(by)) usage('overrule needs --by "<who>: <why>" (the owner, and why the line is accepted)');
  const why = acceptanceProblem(F.acc);
  if (why !== null) die(`${why} — there is no result to overrule`);
  const d = acceptParse(readText(F.acc));
  const r = d.results.find((x) => x.id === id);
  if (r === undefined) die(`${rel(F.acc)} has no line ${id} (${d.results.map((x) => x.id).join(', ')})`);
  if ((r as AcceptResult).verdict !== 'fail') die(`${id} says ${(r as AcceptResult).verdict}: only a fail line is overruled`);
  if (d.owner.some((x) => x.id === id)) die(`${id} already has the owner's word: ${d.owner.find((x) => x.id === id)?.text}`);
  const owner = [...d.owner, { id, text: `accepted ${domainToday()} ${by}` }];
  const h = (k: string): string => d.header.get(k) ?? '';
  writeFileSync(F.acc, acceptText({ n, p, reviewer: h('reviewer'), sameAi: h('same-ai') === 'yes', status: h('status') as 'passed' | 'failed', capture: h('capture'), code: h('code'), spec: h('spec'), read: h('read'), date: h('date'), results: d.results, owner,
    walks: d.walks, reqs: d.reqs, kept: h('kept').split(/[ \t]+/).filter((x) => x !== ''), judged: h('judged') }));
  if (landed) {
    say(`✔ ${rel(F.acc)}: ${id} accepted by the owner (${by}) — commit it on the base:`);
    say(`  git add ${shellQuote(rel(F.acc))} && git commit -m "accept: phase ${n} ${id} accepted by the owner"`);
    return 0;
  }
  say(`✔ ${rel(F.acc)}: ${id} accepted by the owner (${by}) — commit it`);
  return 0;
}

// ── status: read-only ───────────────────────────────────────────────────────

function doStatus(repo: string, n0: string): number {
  const { top, main, pd, p, rel } = phasePlace(C, repo, n0, 'status');
  const F = acceptFiles(pd, p);
  const s = acceptStep(top, pd, p, main);
  say(`state       ${s.state}${s.why !== '' ? ` — ${s.why}` : ''}`);
  say(`file        ${rel(F.acc)}${isFile(F.acc) ? '' : ' (none)'}`);
  say(`scenarios   ${rel(F.tests)}${isFile(F.tests) ? '' : ' (none)'}`);
  if (isFile(F.acc)) {
    const d = acceptParse(readText(F.acc));
    const h = (k: string): string => d.header.get(k) ?? '';
    say(`reviewer    ${h('reviewer')}`);
    say(`status      ${h('status')}${h('status') === 'error' ? ` — ${h('error')}` : ''}`);
    if (h('capture') !== '') say(`capture     ${h('capture')} (the check now: ${uiFm(F.check, 'capture') || 'none'})`);
    if (h('code') !== '') say(`code        ${h('code')} (the check now: ${uiFm(F.check, 'code') || 'none'})`);
    if (h('read') !== '') say(`read        ${h('read')}`);
    const over = new Map(d.owner.map((x) => [x.id, x.text] as [string, string]));
    for (const r of d.results) say(`  ${r.id} | ${r.verdict} | ${r.name} | ${r.saw}${r.picture !== '' ? ` (${r.picture})` : ''}${over.has(r.id) ? ` — owner: ${over.get(r.id)}` : ''}`);
    if (d.results.length > 0) {
      const cov = acceptCoverage(d.results, undefined, d.reqs);
      say(`judged      ${cov.line}`);
      if (cov.warning !== '') say(`⚠           ${cov.warning}`);
    }
    if (d.reqs.length > 0) {
      say('requirements');
      for (const q of d.reqs) say(`  ${q.id} | ${q.state} | ${q.by.length > 0 ? q.by.join(', ') : '-'} | ${q.text}`);
    }
  }
  const ask = [...s.unclear, ...(s.untested ?? []).map((x) => `${x} (no scenario tested it)`)];
  if (ask.length > 0) {
    say('unclear     verify-work asks the user only these:');
    for (const u of ask) say(`  ? ${u}`);
  }
  return 0;
}

// ── audit: a closed phase, or no phase at all (docs/plan-acceptance.md §8) ────

type AuditOpts = {
  phase: string;
  file: string;
  reqs: string;
  out: string;
  remote: boolean;
  /** --reviewer as given ('' = none) */
  reviewer: string;
  reviewerSet: boolean;
  printBrief: boolean;
  from: string;
};

/** the mark an audit leaves in its folder: a non-empty --out without it is refused */
const AUDIT_MARK = '.gsdt-audit';

/** the real path of `p`, also when its last parts do not exist yet */
function realish(p: string): string {
  const rest: string[] = [];
  let cur = p;
  for (;;) {
    try {
      return path.join(realpathSync(cur), ...rest);
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return p;
      rest.unshift(path.basename(cur));
      cur = up;
    }
  }
}
/** `p` is `root` or inside it (both real paths) */
function within(root: string, p: string): boolean {
  const r = path.relative(root, p);
  return r === '' || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
}

/**
 * The same owner test with no phase step and no gate: the requirements and the page file from a
 * closed phase or from files, fresh pictures first, then acceptPipeline. Everything goes to a folder
 * outside the repo; nothing reads it. Exit 0 ran (also with fails), 3 could not run, 64 usage.
 */
function doAudit(repo: string, o: AuditOpts): number {
  const cwd = process.cwd();
  // the checkout, when there is one (the file form works in any folder)
  const t = git(repo !== '' ? repo : cwd, ['rev-parse', '--show-toplevel']);
  if (repo !== '' && t.status !== 0) usage(`--repo ${repo}: not inside a git repository`);
  const top = t.status === 0 ? chomp(t.stdout) : '';
  const main = top !== '' ? place(C, top).main : '';

  // the reviewer (reviewerFor): the repo's review_provider; outside a set-up repo --reviewer
  // (default: the other agent than the one that runs this session)
  const setUp = main !== '' && toolkitRepo(main);
  const session = sessionProvider();
  let rv = setUp ? reviewerFor(main, session) : reviewerPick('', session);
  let rp = rv.reviewer;
  const picked = o.reviewerSet && o.from === '';
  if (picked) {
    if (setUp) usage(`--reviewer: this repo's reviewer is its review_provider (${rp}); --reviewer picks one only outside a set-up repo (with --from it names the helper)`);
    rv = reviewerPick(o.reviewer.trim(), session);
    rp = rv.reviewer;
  }
  if (providerGone(rp)) usage(`${picked ? '--reviewer' : 'review_provider'} = gemini: ${GSD_GEMINI_GONE}; use ${REVIEWER_CHOICES}`);
  if (picked && rp !== '' && !reviewerKnown(rp)) usage(`--reviewer ${rp}: unknown; use ${REVIEWER_CHOICES}`);
  if (rp === '' && !o.printBrief && o.from === '') usage(REVIEW_PROVIDER_AMBIGUOUS);
  const who = o.from !== '' ? o.reviewer.trim() : rp;
  const sameAi = rv.warning !== '' && o.from === '' && !o.printBrief;
  if (sameAi) err(`⚠ gsdt-accept audit: ${rv.warning} (${picked ? '--reviewer' : 'review_provider'} = ${rp}, and ${rp} runs this session)\n`);
  // the helper's answer is read first: a missing file is the command line's fault (64)
  if (o.from !== '' && !isFile(o.from)) usage(`--from: no such file: ${o.from}`);
  const fromText = o.from !== '' ? readText(o.from) : null;

  // the out folder: never inside the repo; a folder that is not empty only when an audit wrote it
  const given = o.out !== '' ? path.resolve(o.out) : '';
  const roots = [top, main].filter((x) => x !== '').map((x) => realish(x));
  const refuseIn = (dir: string, what: string): void => {
    const r = realish(dir);
    if (roots.some((x) => within(x, r))) usage(`${what} ${dir} is inside the repo: an audit writes nothing into the repo — give a folder outside it (default: a new one in the temp dir)`);
  };
  if (given !== '') {
    refuseIn(given, '--out');
    let had: string[] = [];
    try {
      had = readdirSync(given);
    } catch {
      had = [];
    }
    if (had.length > 0 && !had.includes(AUDIT_MARK)) usage(`--out ${o.out} is not empty and no audit wrote it — give a new folder (an audit replaces its files)`);
  }

  let outDir = given;
  const fixesOf = (d: string): string => `${d}/FIXES.md`;
  const pathsOf = (d: string): AcceptPaths => ({ tests: `${d}/ACCEPTANCE-TESTS.md`, acc: `${d}/ACCEPTANCE.md`, walk: `${d}/walk/WALK.md`, walkDir: `${d}/walk`, roomMark: `${d}/walk/.room` });
  let cmd = 'gsdt-accept audit';
  let n = '';
  let p = '';
  let label = 'these screens';
  // with --print-brief, stdout is the brief: every other line goes to stderr
  const note = (x: string): void => (o.printBrief ? err(`${x}\n`) : say(x));
  /** could not run: exit 3; the result files in the out folder (when there is one) say so */
  const cannot = (reason: string, detail: string, next: string): never => {
    err(`✖ gsdt-accept audit: the owner test could not run — reason=${reason}: ${detail}\n`);
    if (outDir !== '' && isDir(outDir)) {
      acceptRecordError(pathsOf(outDir), { n, p, who: who || rp, reason, detail, by: cmd, label, sameAi });
      writeFileSync(fixesOf(outDir), acceptFixesText({ label, cmd, date: domainToday(), results: [], tests: null, picDir: 'walk', error: `reason=${reason}: ${detail}` }));
      writeFileSync(`${outDir}/${AUDIT_MARK}`, `${cmd}\n`);
      err(`  recorded in ${outDir}/ACCEPTANCE.md (status: error)\n`);
    }
    if (next !== '') err(`  next: ${next}\n`);
    throw new Quit(3);
  };

  const inp = acceptAuditInputs({ checkout: top, phase: o.phase, file: o.file, reqs: o.reqs, cwd });
  if (!inp.ok) {
    if (inp.code === 64) usage(inp.error);
    return cannot(inp.reason, inp.error, '');
  }
  ({ n, p, label } = inp);
  const q = (x: string): string => shellQuote(x);
  const form = inp.form === 'phase' ? `--phase ${n}` : inp.form === 'file' ? `${q(inp.pages)} --reqs ${q(path.resolve(cwd, o.reqs))}` : `--phase ${n} ${q(inp.pages)}`;
  const baseCmd = `gsdt-accept audit ${form}${repo !== '' ? ` --repo ${q(path.resolve(repo))}` : ''}${o.remote ? ' --remote' : ''}`;
  cmd = given !== '' ? `${baseCmd} --out ${q(given)}` : baseCmd;

  // the app: on this machine, or --remote (the test writes to it)
  const repoDir = top !== '' ? top : cwd;
  const int = n !== '' ? parseInt(n.split('.')[0] as string, 10) : 0;
  const u0 = resolveUrl(repoDir, inp.pages, int, false);
  if (!u0.ok) return cannot('app', u0.error, '');
  const loc = acceptUrlLocal(u0.url);
  if (!loc.local && !o.remote) {
    return cannot('remote', `${u0.url} is not this machine${loc.host !== '' ? ` (${loc.host})` : ''}: an audit writes to the app (it really books the visit) — add --remote to run it there`, '');
  }

  // the out folder, now that the inputs are good
  if (outDir === '') {
    const name = path.basename(inp.pages).replace(/\.md$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-') || 'audit';
    refuseIn(tmpdir(), 'the temp dir');
    outDir = mkdtempSync(path.join(tmpdir(), `gsdt-audit-${n !== '' ? `${n}-` : ''}${name}-`));
  }
  mkdirSync(outDir, { recursive: true });
  outDir = realpathSync(outDir);
  cmd = `${baseCmd} --out ${q(outDir)}`;
  writeFileSync(`${outDir}/${AUDIT_MARK}`, `${cmd}\n`);
  const P = pathsOf(outDir);
  const PIC = `${outDir}/pictures`;
  const SHOTS = `${PIC}/SHOTS.md`;
  const capture = 'audit';
  const width = acceptWidth(inp.pages);

  // a fallback helper goes on where the audit in this folder stands; anything else starts over
  const fallback = o.printBrief || o.from !== '';
  const st0 = acceptStage(P, inp.spec, capture, width, false);
  if (o.from !== '' && st0.stage === 'done') usage(`the audit in ${outDir} is done: no brief waits for a helper (--print-brief starts a new one)`);
  const midway = st0.stage === 'walk' || st0.stage === 'judge' || st0.stage === 'judge-retry';
  const goOn = fallback && (midway || (o.from !== '' && st0.stage === 'tests' && isFile(SHOTS)));
  try {
    if (!fallback) {
      // a reviewer that cannot run here is said before the pictures are taken (acceptAsk says the same)
      const fallbackNext = `a reviewer that cannot run here: start a fresh helper (how to start one: gsdt-rules helper) that has not seen the code being made, give it the text of ${cmd} --print-brief, save its answer to a file, then: ${cmd} --from <file> --reviewer "<your agent> (fallback: <why>)"`;
      const rs = reviewerRun(rp, outDir, `${outDir}/answer.md`);
      if (rs === null) throw new AcceptCannot('no-run-for-provider', `the reviewer ${rp} has no run in this build`, fallbackNext);
      if (commandOnPath(rs.cmd) === null) throw new AcceptCannot('not-installed', `${rs.cmd} is not on PATH`, fallbackNext);
    }
    if (!goOn) {
      // a new audit: the files of an older one go, then fresh pictures of the pages
      acceptRoomRemove((readText(P.roomMark) ?? '').trim());
      for (const f of [P.acc, P.tests, fixesOf(outDir)]) rmSync(f, { force: true });
      for (const d of [P.walkDir, PIC]) rmSync(d, { recursive: true, force: true });
      const u = resolveUrl(repoDir, inp.pages, int);
      if (!u.ok) throw new AcceptCannot('app', u.error, `start the app, then ${cmd} again`);
      note(`▶ taking fresh pictures of ${label} at ${u.url}…`);
      const w = pagesWalk({ repoDir, file: inp.pages, url: u.url, outDir: PIC, name: n !== '' ? `phase-${n}` : 'audit', reportName: 'SHOTS.md' });
      if (!w.ok) throw new AcceptCannot('pictures', w.error, `fix it, then ${cmd} again`);
      note(`  ${checkPictures(SHOTS).length} picture(s) in ${PIC}${w.rc !== 0 ? ` (the pages have problems: ${uiFm(SHOTS, 'failures') || '?'} — see SHOTS.md)` : ''}`);
    }
    const jobs = layoutJobs(inp.pages);
    const lay = uiTasks(inp.pages);
    const walker: AcceptWalker = (scenarios, w, dir) => {
      const u = resolveUrl(repoDir, inp.pages, int);
      if (!u.ok) return { ok: false, error: u.error };
      return acceptWalk({
        repoDir, url: u.url, signin: lay.signin, user: jobs.user, approot: uiField(inp.pages, 'app'), approotFrom: `app: in ${path.basename(inp.pages)}`,
        label: n !== '' ? n : 'audit', scenarios, width: w, outDir: dir,
      });
    };
    const domainDir = top !== '' ? `${top}/${DOMAIN_DIR}` : '';
    const hide = [top, main, cwd, path.dirname(inp.pages), ...(o.reqs !== '' ? [path.dirname(path.resolve(cwd, o.reqs))] : [])].filter((x) => x !== '');
    const res = acceptPipeline({
      n, p, label, spec: inp.spec,
      room: {
        user: jobs.user, jobs: jobs.jobs, pages: layoutPagesOf(inp.pages), domainDir: domainDir !== '' && isDir(domainDir) ? domainDir : '',
        pictures: { dir: PIC, list: checkPictures(SHOTS) }, hide,
      },
      capture, width, paths: P, walker, rp, who, sameAi, wall: acceptRoomWall(), secrets: acceptSecretNames(inp.pages),
      fresh: !goOn, printBrief: o.printBrief, from: fromText, cmd, note, print: out, audit: true,
    });
    if (res.kind === 'printed') {
      note(`  the audit's folder: ${outDir}. Hand in the helper's answer with: ${cmd} --from <file> --reviewer "<who> (fallback: <why>)"`);
      return 0;
    }
    if (res.kind === 'waiting') {
      say(`✔ the answer is in. Next, ${res.what}: give a fresh helper (how to start one: gsdt-rules helper) the text of ${cmd} --print-brief, then: ${cmd} --from <file> --reviewer "<who> (fallback: <why>)"`);
      return 0;
    }
    const fixes = fixesOf(outDir);
    writeFileSync(fixes, acceptFixesText({ label, cmd, date: domainToday(), results: res.results, tests: acceptTestsRead(P.tests), picDir: 'walk' }));
    const count = (v: string): number => res.results.filter((r) => r.verdict === v).length;
    say(`${count('fail') > 0 ? '✖' : '✔'} the owner test of ${label}: ${count('pass')} pass, ${count('fail')} fail, ${count('unclear')} unclear — ${P.acc}`);
    for (const r of res.results.filter((x) => x.verdict === 'fail')) say(`  ✖ ${r.id} ${r.name}: ${r.saw}${r.picture !== '' ? ` (walk/${r.picture})` : ''}`);
    for (const r of res.results.filter((x) => x.verdict === 'unclear')) say(`  ? ${r.id} ${r.name}: ${r.saw}`);
    const reqs = acceptParse(readText(P.acc)).reqs;
    for (const q of reqs.filter((x) => x.state === 'no test')) say(`  ? ${q.id} ${q.text}: no scenario tested it`);
    const cov = acceptCoverage(res.results, 'check them by hand', reqs);
    say(`  ${cov.line}`);
    if (cov.warning !== '') say(`  ⚠ ${cov.warning}`);
    say(count('fail') > 0 ? `  the fixes, one per fail line: ${fixes} (gsdt-batch --file ${q(fixes)})` : `  nothing to fix: ${fixes}`);
    say(`  pictures: ${PIC}/index.html, the walk: ${P.walkDir}/`);
    return 0;
  } catch (e) {
    if (e instanceof AcceptCannot) return cannot(e.reason, e.detail, e.next);
    if (e instanceof AcceptNotTaken) {
      err(`✖ gsdt-accept audit: the answer does not count — reason=incomplete: ${e.message}\n`);
      err(`  nothing recorded; have the helper answer in the brief's form (${cmd} --print-brief), then hand it in again\n`);
      throw new Quit(3);
    }
    throw e;
  }
}

// ── main ────────────────────────────────────────────────────────────────────

function run(argv: string[]): number {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  let repo = '';
  const pos: string[] = [];
  const o: RunOpts = { fresh: false, printBrief: false, from: '', reviewer: '' };
  let by = '';
  let bySet = false;
  let reviewerSet = false;
  // audit only
  let phase = '';
  let reqs = '';
  let outOpt = '';
  let remote = false;
  let auditOpt = '';
  const need = (i: number, what: string): string => {
    const v = args[i + 1];
    if (v === undefined) usage(`${args[i]} needs ${what}`);
    return v as string;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo':
        repo = need(i++, 'a path');
        break;
      case '--fresh':
        o.fresh = true;
        break;
      case '--print-brief':
        o.printBrief = true;
        break;
      case '--from':
        o.from = need(i++, 'a file');
        break;
      case '--reviewer':
        o.reviewer = need(i++, 'a name');
        reviewerSet = true;
        break;
      case '--by':
        by = need(i++, '"<who>: <why>"');
        bySet = true;
        break;
      case '--phase':
        phase = need(i++, 'a phase number');
        auditOpt ||= a;
        break;
      case '--reqs':
        reqs = need(i++, 'a file');
        auditOpt ||= a;
        break;
      case '--out':
        outOpt = need(i++, 'a folder');
        auditOpt ||= a;
        break;
      case '--remote':
        remote = true;
        auditOpt ||= a;
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        pos.push(a);
    }
  }
  const runOnly = o.fresh || o.printBrief || o.from !== '' || reviewerSet;
  if (auditOpt !== '' && sub !== 'audit') usage(`${auditOpt} goes with audit`);
  switch (sub) {
    case 'audit': {
      if (bySet) usage('--by goes with overrule: an audit gates nothing, so there is nothing to overrule');
      if (o.fresh) usage('--fresh goes with run: an audit always starts over');
      if (pos.length > 1) usage(`one page file only (got ${pos.join(' ')})`);
      if (o.printBrief && o.from !== '') usage('--print-brief and --from do not go together');
      if (o.from !== '' && o.reviewer.trim() === '') usage('--from needs --reviewer "<who> (fallback: <why>)"');
      if (reviewerSet && o.reviewer.trim() === '') usage('--reviewer needs a name');
      return doAudit(repo, { phase, file: pos[0] ?? '', reqs, out: outOpt, remote, reviewer: o.reviewer, reviewerSet, printBrief: o.printBrief, from: o.from });
    }
    case 'run': {
      if (bySet) usage('--by goes with overrule');
      if (pos.length > 1) usage(`one phase number only (got ${pos.join(' ')})`);
      if (o.printBrief && o.from !== '') usage('--print-brief and --from do not go together');
      if (o.from !== '' && o.reviewer.trim() === '') usage('--from needs --reviewer "<who> (fallback: <why>)"');
      if (o.from === '' && reviewerSet) usage('--reviewer goes with --from');
      return doRun(repo, pos[0] ?? '', o);
    }
    case 'recheck': {
      if (runOnly || bySet) usage('recheck takes no options but --repo');
      if (pos.length < 2) usage('recheck needs a phase and scenario IDs');
      return doRecheck(repo, pos[0] as string, pos.slice(1));
    }
    case 'overrule': {
      if (runOnly) usage('--fresh, --print-brief, --from and --reviewer go with run');
      // overrule [<N>] <A-id>
      if (pos.length === 0 || pos.length > 2) usage('overrule needs the result id: gsdt-accept overrule [<N>] <A-id> --by "<who>: <why>"');
      if (!bySet) usage('overrule needs --by "<who>: <why>"');
      const [n, id] = pos.length === 2 ? [pos[0] as string, pos[1] as string] : ['', pos[0] as string];
      return doOverrule(repo, n, id, by);
    }
    case 'status':
      if (runOnly || bySet) usage('status takes no options but --repo');
      if (pos.length > 1) usage(`one phase number only (got ${pos.join(' ')})`);
      return doStatus(repo, pos[0] ?? '');
    default:
      return usage(`unknown subcommand: ${sub} (run, recheck, overrule, status, audit)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
