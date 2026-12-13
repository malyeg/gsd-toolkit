// gsdt-domain — the project's knowledge base of its field, `.planning/domain/`
// (docs/plan-gsdt-domain.md): seed it once, look at it (status, sources,
// facts, skill), care for it in the main checkout (fold, resolve). A phase's
// requirements (the gap review, the owner's yes) are gsdt-reqs
// (src/commands/reqs.ts); `gsdt-domain review|approve` only say so. The
// know-how is the gsdt-domain skill (`gsdt-domain skill` prints its path);
// which step is open is src/domain.ts domainGate.
// Launcher: bin/gsdt-domain -> src/launch.mjs domain.
import { planningPushNotice } from '../planning-push.ts';
import { isatty } from 'node:tty';
import path from 'node:path';
import { acquireLock, base, chomp, commandOnPath, confGet, git, gsdPkg, skillFileOf, isDir, isFile, releaseLock } from '../common.ts';
import { DOMAIN_DIR, domainDisputed, domainFold, domainRead, domainResolveWrite, domainSeeded, domainSeedInFlight, domainSources, SEED_REPORT, domainStatus, domainToday } from '../domain.ts';
import type { SeedInFlight } from '../domain.ts';
import { cli, place as placeOf, runCli, say } from '../domain-cli.ts';
import type { Place } from '../domain-cli.ts';
import { GSD_GEMINI_GONE, modelResolve, providerArgv, providerGone, providerPrompt, providerRender, providerResolve, sessionResolve, shellQuote } from '../provider.ts';
import { relUnder, selfArgv, spawnSyncX as spawnSync } from '../spawn.ts';
import { err, out, runSession } from '../stdio.ts';

export const HELP = `
gsdt-domain — the project's knowledge base of its field (.planning/domain/):
the facts every phase reads before it asks, filled once, then kept up by the
phases themselves.

The know-how is the gsdt-domain skill; gsdt-flow-next says which step is open.

Once per project:
  gsdt-domain seed [--resume] [--provider <p>] [--print] [--no-finish]
                     fill the knowledge base once: in the main checkout, makes
                     a batch-<date>-domain-seed worktree and opens a session
                     there. --resume: open a session in the seed that is
                     already in flight. gsdt-init runs it after the plan.
                     A CLEAN seed lands itself (the session runs gsdt-finish
                     as its last action; --finish, the default): the
                     knowledge base is committed, its lines all parse,
                     nothing is left uncommitted, no question is open.
                     Otherwise it prints the gsdt-finish line and why.
                     --no-finish: never; it prints the gsdt-finish line

Look at it (anywhere):
  gsdt-domain status [--json]
                     what the project knows: facts by kind and state, lines
                     that do not fit, disputed facts, phase files not folded
  gsdt-domain sources
                     the trusted sources, each with its full path and
                     "exists" or "missing here"
  gsdt-domain facts [--base] [--topic <t>] [--all]
                     the facts (--base: as the base branch has them now;
                     --all: with disputed and replaced ones)
  gsdt-domain skill  the path of the skill file (for an agent with no skill folder)

Care, in the main checkout:
  gsdt-domain fold   fold the phases' <P>-DOMAIN.md files into the knowledge
                     base and commit .planning/domain/ (gsdt-finish does it;
                     also runs in a batch worktree)
  gsdt-domain resolve <key> [--keep <n>]
                     list the disputed claims of a key; --keep <n> after the
                     user chose

  --repo   the checkout to work in (default: the current one)

seed, fold and resolve run in the main checkout on the base branch (fold also
in a batch worktree); status, sources, facts and skill run anywhere.

Exit: 0 done; 1 wrong place, missing file or refused; 64 usage.

\`study = off\` in .gsd.conf turns the steps off for the repo.

A phase's requirements are gsdt-reqs: gsdt-reqs review (the gap review of the
draft) and gsdt-reqs approve (after the owner's yes).
`;

const C = cli('gsdt-domain');
const { die, usage } = C;
const place = (repo: string): Place => placeOf(C, repo);

/** the subcommands that moved to gsdt-reqs (0.19.0): they only say where */
const MOVED = new Set(['review', 'approve']);

/** the base branch's ref that is there: origin's, else the local one ('' = none) */
function baseRef(main: string): string {
  const b = base(main);
  for (const ref of [`refs/remotes/origin/${b}`, `refs/heads/${b}`]) {
    if (git(main, ['rev-parse', '--verify', '--quiet', ref]).status === 0) return ref;
  }
  return '';
}

// ── status, sources, facts, skill ───────────────────────────────────────────

function doStatus(repo: string, json: boolean): number {
  const pl = place(repo);
  const s = domainStatus(pl.top, pl.main);
  if (json) {
    out(`${JSON.stringify(s)}\n`);
    return 0;
  }
  if (!isFile(`${pl.top}/${DOMAIN_DIR}/INDEX.md`)) {
    say(`no knowledge base here (${DOMAIN_DIR}/INDEX.md)${s.seeded ? ' — the base branch has one: this checkout was branched before the seed' : ' — seed it once: gsdt-domain seed (main checkout)'}`);
    return 0;
  }
  say(`knowledge base: ${s.topics} topic file(s), ${s.facts} fact(s)${s.seeded ? '' : ' — not on the base branch yet (not seeded)'}${s.on ? '' : confGet(pl.main, 'study') === 'off' ? ' — study = off' : ''}`);
  const kinds = ['decision', 'rule', 'product', 'code'].map((k) => `${k} ${s.byKind[k] ?? 0}`).join(' · ');
  const states = ['confirmed', 'not-confirmed', 'disputed', 'replaced'].map((k) => `${k} ${s.byState[k] ?? 0}`).join(' · ');
  say(`  by kind:  ${kinds}`);
  say(`  by state: ${states}`);
  if (s.indexBytes > 2048) say(`  ⚠ INDEX.md is ${s.indexBytes} bytes (keep it under about 2 KB: every session reads it)`);
  for (const m of s.malformed) say(`  ✖ ${m}`);
  for (const k of s.disputed) say(`  ⚠ disputed: ${k} — ask the user which holds, then gsdt-domain resolve ${k} (main checkout)`);
  for (const u of s.unfolded) say(`  · not folded yet: ${u}`);
  if (isFile(`${pl.top}/${SEED_REPORT}`)) say(`  the seed's report (missing, wrong, better): ${SEED_REPORT}`);
  return 0;
}

function doSources(repo: string): number {
  const pl = place(repo);
  const src = domainSources(pl.top);
  if (src.length === 0) {
    say(`no sources (${DOMAIN_DIR}/SOURCES.md)`);
    return 0;
  }
  for (const s of src) {
    const where = s.kind === 'url' ? 'url' : s.exists ? 'exists' : 'missing here';
    say(`- ${s.target}${s.what !== '' ? ` — ${s.what}` : ''}`);
    say(`    ${s.kind === 'url' ? 'url' : 'path'}: ${s.resolved} (${where})`);
  }
  return 0;
}

function doFacts(repo: string, onBase: boolean, topic: string, all: boolean): number {
  const pl = place(repo);
  let ref = '';
  if (onBase) {
    ref = baseRef(pl.main);
    if (ref === '') die(`no base branch '${base(pl.main)}'`);
  }
  const st = domainRead(onBase ? pl.main : pl.top, ref);
  let file = '';
  for (const f of st.facts) {
    if (topic !== '' && f.topic !== topic) continue;
    if (!all && (f.state === 'disputed' || f.state === 'replaced')) continue;
    if (f.file !== file) {
      if (file !== '') say('');
      say(`## ${f.file}${ref !== '' ? ` (${ref.replace(/^refs\/(remotes\/|heads\/)/, '')})` : ''}`);
      file = f.file;
    }
    say(f.line);
  }
  if (file === '') say(topic !== '' ? `no facts on ${topic}` : 'no facts');
  return 0;
}

/** the packaged skill file */
export const skillFile = (pkg: string = gsdPkg()): string => skillFileOf('gsdt-domain', pkg);


// ── seed ────────────────────────────────────────────────────────────────────

function doSeed(repo: string, resume: boolean, providerOpt: string, print: boolean, finish: boolean): number | Promise<number> {
  const pl = place(repo);
  const MAIN = pl.main;
  const BASE = base(MAIN);
  if (BASE === '') die(`could not tell the base branch — set 'base = <branch>' in ${MAIN}/.gsd.conf`);
  const inFlight = (): SeedInFlight | null => domainSeedInFlight(MAIN);
  if (providerGone(providerOpt)) die(GSD_GEMINI_GONE, 64);
  const pr = providerResolve(MAIN, providerOpt, '');
  if (!pr.ok) die(pr.message, 64);
  const P = (pr as { value: { provider: string; command: string } }).value.provider;
  const AGENT = (pr as { value: { provider: string; command: string } }).value.command;
  const mr = modelResolve(MAIN, P, '');
  if (!mr.ok) die(mr.message, 64);
  const launch = (dest: string): number | Promise<number> => {
    // --finish (the default): the skill lands a CLEAN seed itself, as gsdt-batch --finish does
    const prompt = providerPrompt(P, 'domain-seed', skillFile(), finish);
    const sn = sessionResolve(MAIN, path.basename(dest));
    if (!sn.ok) die(sn.message, 64);
    const av = providerArgv(P, AGENT, prompt, (mr as { value: string }).value, '', (sn as { value: { name: string; remote: boolean } }).value);
    if (!av.ok) die(av.message, 64);
    const argv = (av as { value: string[] }).value;
    if (print || !isatty(0) || !isatty(1)) {
      out(`${providerRender(dest, ...argv)}\n`);
      return 0;
    }
    if (commandOnPath(AGENT) === null) die(`${AGENT} not found on PATH`, 69);
    say(`▶ opening a ${P} session that seeds the knowledge base in ${dest}…`);
    const br = chomp(git(dest, ['branch', '--show-current']).stdout) || path.basename(dest);
    if (finish) say(`  a clean seed lands by itself (--finish); if it does not: gsdt-finish ${br}`);
    else say(`  land it afterwards: gsdt-finish ${br}`);
    return runSession(argv[0] as string, argv.slice(1), dest);
  };

  if (resume) {
    const f = inFlight();
    if (f === null) die('no seed in flight (no batch-*-domain-seed branch): gsdt-domain seed');
    const fl = f as { br: string; wt: string };
    if (fl.wt === '' || !isDir(fl.wt)) die(`the seed branch ${fl.br} has no worktree here: gsdt-wt-new --batch ${fl.br}, then gsdt-domain seed --resume`);
    return launch(fl.wt);
  }
  if (pl.top !== MAIN || pl.branch !== BASE) die(`gsdt-domain seed runs in the main checkout on '${BASE}' (here: ${pl.top} on '${pl.branch}')`);
  const notice = planningPushNotice(MAIN);
  if (notice) err(`${notice}\n`);
  if (!acquireLock(MAIN)) return 1;
  let dest = '';
  try {
    if (chomp(git(MAIN, ['ls-tree', '-d', BASE, '--', '.planning']).stdout) === '') {
      die(`'.planning/' is not committed on '${BASE}': the seed worktree would have none. Commit .planning/ first (GSD's commit_docs = true).`);
    }
    if (domainSeeded(MAIN)) die(`already seeded (${DOMAIN_DIR}/INDEX.md is on '${BASE}'): new facts come in through phases`);
    const f = inFlight();
    if (f !== null) {
      die(`a seed is already in flight: branch ${f.br}${f.wt !== '' ? `, worktree ${f.wt}` : ''}. Open a session there: gsdt-domain seed --resume`);
    }
    const BR = `batch-${domainToday()}-domain-seed`;
    if (!print) {
      const r = spawnSync(...selfArgv('wt-new', ['--batch', BR]), {
        cwd: MAIN,
        env: { ...process.env, GSD_LOCK_HELD: '1', GSD_WT_NEW_SUPPRESS_NEXT: '1' },
        stdio: ['inherit', 2, 'inherit'],
      });
      if (r.error || r.status !== 0) die(`could not make the seed worktree ${BR}`);
      dest = inFlight()?.wt ?? '';
      if (dest === '') die(`the seed worktree for ${BR} was not made`);
    } else {
      dest = `${path.dirname(MAIN)}/${confGet(MAIN, 'wtdir') || `${path.basename(MAIN)}-worktrees`}/${BR}`;
      err(`gsdt-domain: would make worktree ${dest} (branch '${BR}' off ${BASE})\n`);
    }
  } finally {
    releaseLock();
  }
  return launch(dest);
}

// ── fold, resolve ───────────────────────────────────────────────────────────

function doFold(repo: string): number {
  const pl = place(repo);
  const BASE = base(pl.main);
  const onBase = pl.top === pl.main && pl.branch === BASE;
  if (!onBase && !pl.branch.startsWith('batch-')) die(`gsdt-domain fold runs on '${BASE}' in the main checkout, or in a batch worktree (here: '${pl.branch}')`);
  if (!acquireLock(pl.main)) return 1;
  try {
    const r = domainFold(pl.top);
    for (const m of r.malformed) say(`  ✖ skipped, not a fact line: ${m}`);
    if (!r.ok) {
      err(`✖ fold failed — ${r.error}. ${DOMAIN_DIR}/ is as HEAD has it; run gsdt-domain fold again\n`);
      return 1;
    }
    if (r.files.length === 0) {
      say('nothing to fold');
      return 0;
    }
    say(`✔ folded ${r.files.length} phase file(s): ${r.added} line(s) added, ${r.changed} changed — commit ${r.commit.slice(0, 12)} (not pushed)`);
    for (const k of r.clashes) say(`  ⚠ a clash: ${k} — both claims are disputed now. Ask the user which holds, then: gsdt-domain resolve ${k}`);
    return 0;
  } finally {
    releaseLock();
  }
}

function doResolve(repo: string, key: string, keepS: string): number {
  if (key === '') usage('gsdt-domain resolve <key> [--keep <n>]');
  const pl = place(repo);
  const BASE = base(pl.main);
  if (pl.top !== pl.main || pl.branch !== BASE) die(`gsdt-domain resolve runs in the main checkout on '${BASE}'`);
  const list = domainDisputed(pl.main, key);
  if (list.length === 0) die(`no disputed claim for ${key}`);
  if (keepS === '') {
    say(`disputed claims of ${key}:`);
    list.forEach((e, i) => say(`  ${i + 1}. ${e.fact.text} (${e.fact.source}, ${e.fact.date})`));
    say(`ask the user which holds, then: gsdt-domain resolve ${key} --keep <n>`);
    return 0;
  }
  if (!/^[0-9]+$/.test(keepS)) usage('--keep needs a number');
  if (!acquireLock(pl.main)) return 1;
  try {
    const r = domainResolveWrite(pl.main, key, parseInt(keepS, 10));
    if (!r.ok) die(r.error);
    const rel = relUnder(pl.main, r.file);
    const c = git(pl.main, ['commit', '-q', '-m', `domain: resolve ${key} (kept claim ${keepS})`, '--', rel]);
    if (c.status !== 0) {
      git(pl.main, ['checkout', '-q', 'HEAD', '--', rel]);
      die(`the commit failed: ${chomp(c.stderr || c.stdout)}`);
    }
    say(`✔ ${key}: claim ${keepS} kept; the others are replaced — committed ${rel} (not pushed)`);
    return 0;
  } finally {
    releaseLock();
  }
}

// ── main ────────────────────────────────────────────────────────────────────

function run(argv: string[]): number | Promise<number> {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  if (MOVED.has(sub)) {
    // no alias: one line that names the new command with the same arguments, so
    // an agent reading an older skill text recovers by itself
    err(`gsdt-domain ${sub} moved: run  gsdt-reqs ${[sub, ...args].map(shellQuote).join(' ')}\n`);
    return 64;
  }
  let repo = '';
  let n = '';
  let json = false;
  let onBase = false;
  let all = false;
  let topic = '';
  let resume = false;
  let print = false;
  let provider = '';
  let keep = '';
  let finish = true; // the seed lands itself when clean; --no-finish keeps the gsdt-finish line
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
      case '--json':
        json = true;
        break;
      case '--base':
        onBase = true;
        break;
      case '--all':
        all = true;
        break;
      case '--topic':
        topic = need(i++, 'a topic');
        break;
      case '--resume':
        resume = true;
        break;
      case '--print':
        print = true;
        break;
      case '--provider':
        provider = need(i++, 'a name');
        break;
      case '--finish':
        finish = true;
        break;
      case '--no-finish':
        finish = false;
        break;
      case '--keep':
        keep = need(i++, 'a number');
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        if (n !== '') usage(`one ${sub === 'resolve' ? 'key' : 'argument'} only (got '${n}' and '${a}')`);
        n = a;
    }
  }
  switch (sub) {
    case 'status':
      return doStatus(repo, json);
    case 'sources':
      return doSources(repo);
    case 'facts':
      return doFacts(repo, onBase, topic, all);
    case 'skill':
      say(skillFile());
      return 0;
    case 'seed':
      return doSeed(repo, resume, provider, print, finish);
    case 'fold':
      return doFold(repo);
    case 'resolve':
      return doResolve(repo, n, keep);
    default:
      return usage(`unknown subcommand: ${sub} (seed, status, sources, facts, skill, fold, resolve; a phase's requirements: gsdt-reqs)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
