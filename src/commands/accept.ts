// gsdt-accept — the owner test of a phase with screens (docs/plan-acceptance.md): the repo's
// reviewer (review_provider) plays the business owner. In a room outside the repo, with only the
// requirements, the user and jobs, the knowledge base and the pictures of the last passed UI check
// (never the code), it writes test scenarios; the toolkit walks them in a browser (the gsdt-ui
// check runner, accept mode); the reviewer judges the pictures. Phase worktree only.
// The steps and the files are src/accept.ts (acceptStep is THE answer to "is the step open");
// the briefs are src/accept-text.ts; what it shares with gsdt-reqs is src/domain-cli.ts.
// Launcher: bin/gsdt-accept -> src/launch.mjs accept.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { acceptanceProblem, confGet, isDir, isFile } from '../common.ts';
import {
  AcceptCannot, AcceptNotTaken, acceptFiles, acceptParse, acceptPaths, acceptPipeline, acceptRecordError, acceptRoomWall,
  acceptSecretNames, acceptSpec, acceptStage, acceptStep, acceptText, acceptWidth, checkPictures, layoutJobs, layoutPagesOf,
} from '../accept.ts';
import type { AcceptFiles, AcceptOwner, AcceptResult, AcceptWalker } from '../accept.ts';
import { DOMAIN_DIR, domainToday } from '../domain.ts';
import { cli, phasePlace, Quit, readFromFile, readText, runCli, say } from '../domain-cli.ts';
import { err, out } from '../stdio.ts';
import { uiCheckState, uiField, uiFm, uiTasks } from '../ui.ts';
import { acceptWalk, resolveUrl } from './ui.ts';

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
                     unclear). A new capture walks and judges the kept
                     scenarios again; changed requirements (or --fresh) start
                     over. One retry round for scenarios whose steps were wrong
  gsdt-accept run [<N>] --print-brief [--fresh]
                     build the room, keep it, and print the brief the test waits
                     for (a fallback helper works in that room)
  gsdt-accept run [<N>] --from <file> --reviewer "<who> (fallback: <why>)" [--fresh]
                     hand in that helper's answer
  gsdt-accept overrule [<N>] <A-id> --by "<who>: <why>"
                     after the owner's yes: a fail line the owner accepts
  gsdt-accept status [<N>]
                     the state of the step and the result lines (read-only)

  <N>      phase number; default: from the current phase-<N>-* branch
  --repo   the checkout to work in (default: the current one)

All run only in the phase's own phase-<N>-* worktree, after a passed
gsdt-ui check. gsdt-flow-next says when the step is open.

Exit: 0 done; 1 wrong place, missing file or refused (run: also when a
scenario failed — read <P>-ACCEPTANCE.md); 3 the test could not run —
reason=no-check | no-requirements | walk | usage-limit | not-installed |
no-run-for-provider | empty | incomplete — <P>-ACCEPTANCE.md says status: error
(a fallback answer that does not count records nothing); 64 usage.

\`acceptance = off\` in .gsd.conf turns the test off for the repo.
`;

const C = cli('gsdt-accept');
const { die, usage } = C;

// ── run ─────────────────────────────────────────────────────────────────────

type RunOpts = { fresh: boolean; printBrief: boolean; from: string; reviewer: string };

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
  if (step.state === 'none') die(`phase ${n} has no owner test: ${step.why}`);
  const rp = confGet(main, 'review_provider') || 'codex';
  const fallback = o.printBrief || o.from !== '';
  const who = o.from !== '' ? o.reviewer.trim() : rp;
  const cmd = `gsdt-accept run ${n}`;
  // with --print-brief, stdout is the brief: every other line goes to stderr
  const note = (x: string): void => (o.printBrief ? err(`${x}\n`) : say(x));
  const cannot = (e: AcceptCannot): never => {
    acceptRecordError(paths, { n, p, who: who || rp, reason: e.reason, detail: e.detail });
    err(`✖ gsdt-accept run: the owner test could not run — reason=${e.reason}: ${e.detail}\n`);
    err(`  recorded in ${rel(F.acc)} (status: error)\n`);
    if (e.next !== '') err(`  next: ${e.next}\n`);
    throw new Quit(3);
  };

  try {
    const spec = acceptSpec(top, pd, p);
    if (spec.text.trim() === '') throw new AcceptCannot('no-requirements', `no ${p}-SPEC.md and no phase ${n} section in .planning/ROADMAP.md: nothing to test against`, `gsdt-flow-next ${n} (the requirements come first)`);
    const cs = uiCheckState(top, pd, p);
    if (cs !== 'passed') throw new AcceptCannot('no-check', `the UI check is ${cs}: the test starts from the pictures of a passed check`, `gsdt-ui check ${n}`);
    const capture = uiFm(F.check, 'capture');
    const width = acceptWidth(F.layout);
    const st = acceptStage(paths, spec, capture, width, o.fresh);
    if (st.stage === 'done' && !o.fresh) {
      if (fallback) die(`${rel(F.acc)} is done for capture ${capture}: no brief waits for a reviewer (--fresh starts over)`);
      if (step.state === 'ok') {
        say(`✔ ${rel(F.acc)} already holds the owner test of capture ${capture} — nothing to do (--fresh writes new scenarios)`);
        return 0;
      }
      die(`${rel(F.acc)}: ${step.why}. Fix the screen, run gsdt-ui check ${n}, then ${cmd} again; or, with the owner's yes: gsdt-accept overrule ${n} <A-id> --by "<who>: <why>"`);
    }
    const jobs = layoutJobs(F.layout);
    const lay = uiTasks(F.layout);
    const walker: AcceptWalker = (scenarios, w, outDir) => {
      const signProblems = lay.problems.filter((x) => x.startsWith('Sign in') || x.startsWith('two ## Sign in'));
      if (signProblems.length > 0) return { ok: false, error: `## Sign in in ${path.basename(F.layout)} cannot be walked: ${signProblems.join('; ')}` };
      const u = resolveUrl(top, F.layout, parseInt(n.split('.')[0] as string, 10));
      if (!u.ok) return { ok: false, error: u.error };
      // the pictures stay local, like the check's
      mkdirSync(F.shots, { recursive: true });
      if (!isFile(`${F.shots}/.gitignore`)) writeFileSync(`${F.shots}/.gitignore`, '*\n');
      return acceptWalk({
        repoDir: top, url: u.url, signin: lay.signin, user: jobs.user, approot: uiField(F.layout, 'app'), approotFrom: `app: in ${path.basename(F.layout)}`,
        label: n, scenarios, width: w, outDir,
      });
    };
    const domainDir = `${top}/${DOMAIN_DIR}`;
    const res = acceptPipeline({
      n, p, label: `phase ${n}`, spec,
      room: {
        user: jobs.user, jobs: jobs.jobs, pages: layoutPagesOf(F.layout), domainDir: isDir(domainDir) ? domainDir : '',
        pictures: { dir: F.shots, list: checkPictures(F.check) }, hide: [top, main],
      },
      capture, width, paths, walker, rp, who, wall: acceptRoomWall(), secrets: acceptSecretNames(F.layout),
      fresh: o.fresh, printBrief: o.printBrief, from: o.from !== '' ? readFromFile(C, o.from) : null, cmd, note, print: out,
    });
    if (res.kind === 'printed') return 0;
    if (res.kind === 'waiting') {
      say(`✔ the answer is in. Next, ${res.what}: give a fresh helper the text of ${cmd} --print-brief, then: ${cmd} --from <file> --reviewer "<who> (fallback: <why>)"`);
      return 0;
    }
    return report(F, rel, n, res.results, res.owner);
  } catch (e) {
    if (e instanceof AcceptCannot) return cannot(e);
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
  if (open.length > 0) {
    say(`  Fix the screen (or take the line to the owner — never argue with the reviewer in the file), run gsdt-ui check ${n},`);
    say(`  then gsdt-accept run ${n} again. The owner accepts a fail with: gsdt-accept overrule ${n} <A-id> --by "<who>: <why>"`);
    return 1;
  }
  if (count('unclear') > 0) say('  verify-work asks the user only the unclear lines');
  return 0;
}

// ── overrule: the owner's last word ────────────────────────────────

function doOverrule(repo: string, n0: string, id0: string, by0: string): number {
  const { n, pd, p, rel } = phasePlace(C, repo, n0, 'overrule');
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
  writeFileSync(F.acc, acceptText({ n, p, reviewer: h('reviewer'), status: h('status') as 'passed' | 'failed', capture: h('capture'), spec: h('spec'), read: h('read'), date: h('date'), results: d.results, owner }));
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
    if (h('read') !== '') say(`read        ${h('read')}`);
    const over = new Map(d.owner.map((x) => [x.id, x.text] as [string, string]));
    for (const r of d.results) say(`  ${r.id} | ${r.verdict} | ${r.name} | ${r.saw}${r.picture !== '' ? ` (${r.picture})` : ''}${over.has(r.id) ? ` — owner: ${over.get(r.id)}` : ''}`);
  }
  if (s.unclear.length > 0) {
    say('unclear     verify-work asks the user only these:');
    for (const u of s.unclear) say(`  ? ${u}`);
  }
  return 0;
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
  switch (sub) {
    case 'run': {
      if (bySet) usage('--by goes with overrule');
      if (pos.length > 1) usage(`one phase number only (got ${pos.join(' ')})`);
      if (o.printBrief && o.from !== '') usage('--print-brief and --from do not go together');
      if (o.from !== '' && o.reviewer.trim() === '') usage('--from needs --reviewer "<who> (fallback: <why>)"');
      if (o.from === '' && reviewerSet) usage('--reviewer goes with --from');
      return doRun(repo, pos[0] ?? '', o);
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
      return usage(`unknown subcommand: ${sub} (run, overrule, status)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
