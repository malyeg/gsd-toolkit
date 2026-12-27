// gsdt-plan — EXPERIMENTAL: plan one phase. Code runs the steps, the AI does small bounded jobs with short
// prompts (src/planner.ts, the engine). This file: the arguments, the inputs, the order of the steps, the
// checks that need gsd-core, what is written into the repo (all of it or nothing) and the run record.
// Launcher: bin/gsdt-plan -> src/launch.mjs plan. gsdt-flow-next names it only with `planner = gsdt` in
// .gsd.conf (flowPlanner, src/common.ts); else the flow's planner is /gsd-plan-phase.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chomp, cli as gsdCli, cliMissing, confProviders, git, isFile, lf, PLAN_OPEN, planOpen, run as sh, SCREENS_NO, screensNo, testCmd, wordCount, workflowFlag } from '../common.ts';
import { layoutPagesOf } from '../accept.ts';
import { planWordsMost } from '../context.ts';
import { coreVersion } from '../core.ts';
import { throughLink } from '../local-files.ts';
import { DOMAIN_DIR, domainRead, exampleCoverage, fileKey } from '../domain.ts';
import { cli, phasePlace, readText, runCli, say } from '../domain-cli.ts';
import type { PhasePlace } from '../domain-cli.ts';
import { CHANGE_SCHEMA, LAST_KINDS, LAST_SCHEMA, MAX, PLAN_SCHEMA, READERS, READER_ORDER, answerEffort, answerPrompt, arrange, askClaude, bothWays, changeForm, changeHidden, changeReaderPrompt, changedText, checkPlan, findingList, fixPrompt, forCritic, insideRepo, lastCommit, lastPrompt, LEDGER_SUFFIX, ledgerOf, ledgerRounds, longFiles, lookPrompt, mendPrompt, mergePlan, oldLedger, overWords, packFiles, phaseItems, plannerPrompt, readerPrompt, renderLedgerFile, renderPlans, repoFacts, requirementsOf, reviewFindings, roadmapSection, roadmapWithPlans, samePlan, secondLook, sizeProblems, threatIds, typecheckCmd, usesChanged } from '../planner.ts';
import type { AiAsk, AiRun, Finding, Item, OwnerWord, PlanCtx, PlanData, Reader, RenderMeta, Seen } from '../planner.ts';
import { FINDINGS_SUFFIX, findingsWith, planAnswerLines } from '../findings.ts';
import { matchingSummaries, roadmapPhaseTitle } from '../roadmap.ts';
import { selfArgv, spawnSyncX } from '../spawn.ts';
import { err } from '../stdio.ts';
import { DESIGN_NO, uiAgreeState } from '../ui.ts';
import { gsdVersion } from '../version.ts';

export const HELP = `
gsdt-plan — EXPERIMENTAL: plan one phase, in its phase-<N>-* worktree, when
gsdt-flow-next <N> says step=plan (with --replan: step=replan). The flow runs it
by itself in a project with "planner = gsdt" in .gsd.conf.

Code runs the steps; the AI does small bounded jobs with short prompts:
  1. code collects the inputs (the phase's files, the ids to prove, the facts,
     the repo's files and commands)
  2. Claude studies the code (read-only) and returns the plan as data
  3. code checks it: every id is proved, every path is real, the order works,
     every task has a check, every risk is handled, no plan has far more words
     than one builder can hold (8,000 at a compact point of 300,000; no limit
     below 260,000); problems go back to the same session, at most twice. Up to
     a quarter over the limit, or still over it after that: saved with a warning
  4. three fresh readers look for what would break; their findings go back once,
     and they look once more at what the answers changed
  5. when the planner's last answer changed the plan, one fresh reader looks at
     that change: did it bring a serious fault, or drop a condition? One mend,
     one look at the mend, no more
  6. code writes the PLAN.md files, ROADMAP.md and STATE.md and commits them
     as gsd-core does. All of it or nothing. A serious fault that is left is
     written into the plan ("${PLAN_OPEN.slice(3)}"): the replan step stays
     open, and gsdt-plan <N> --replan takes it up

Usage:
  gsdt-plan <N> [options]

  --model <m>       the model for every run but the reader of the rules, which is
                    always Sonnet (default: what your Claude uses)
  --replan          fold in <P>-REVIEWS.md: the current plans + its findings;
                    each finding's answer goes into <P>-FINDINGS.md, the rounds
                    with the answers in full into <P>-PLAN-LEDGER.md
                    Only what the findings change is written again when the last
                    plan is kept (gsdt-plan/ in .git) and nobody edited its files
  --findings        only list the findings of <P>-REVIEWS.md with their ids
  --decline "F2: <the owner's words>"   (--replan) the owner said no to this
                    finding: the plan leaves it out. Once for each finding
  --owner "F3: <the owner's words>"     (--replan) how the owner wants it done
  --foreman, --foreman-wrong, --foreman-later "F4: <why>"
                    (--replan) what gsdt-foreman settled itself; never written
                    as the owner's word
  --said "<words>"  (--replan) what the owner said about no finding in
                    particular
  --ui, --no-ui     has the phase screens? as for gsdt-flow-next
  --dry-run         do everything, but write the plans to a folder outside the
                    repo and change nothing in it
  --record <file>   where the run record (JSON) goes; outside the repo's files
                    (default: gsdt-plan/ in the repo's .git folder)
  --timeout <min>   the most one AI run may take (default 20); then it is killed
  --allow-api-key   run although ANTHROPIC_API_KEY is set (it is then billed)
  --repo <dir>      the worktree (default: the current one)

Exit: 0 planned; 1 not planned (nothing was changed, the reason is said);
3 the plans are written, but gsdt-flow-next still names the same step, or
--replan left a serious fault open: not ready to build;
64 usage.
`;

const C = cli('gsdt-plan');
const { die, usage } = C;
/** the reason a run stopped after it began: it goes into the record */
class Failed extends Error {}
const fail = (why: string): never => {
  throw new Failed(why);
};

type Args = { n: string; model: string; replan: boolean; dry: boolean; record: string; minutes: number; allowKey: boolean; repo: string; list: boolean; ui: string[]; owner: OwnerWord[]; said: string[] };
function parse(argv: string[]): Args {
  const a: Args = { n: '', model: '', replan: false, dry: false, record: '', minutes: 20, allowKey: false, repo: '', list: false, ui: [], owner: [], said: [] };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i] as string;
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined || v === '') return usage(`${x} needs a value`);
      return v;
    };
    if (x === '--model') a.model = val();
    else if (x === '--replan') a.replan = true;
    else if (x === '--findings') a.list = true;
    else if (x === '--ui' || x === '--no-ui') a.ui = [x];
    else if (['--decline', '--owner', '--foreman', '--foreman-wrong', '--foreman-later'].includes(x)) {
      const v = val();
      const m = /^\s*(F\d+)\s*:\s*(\S[\s\S]*)$/i.exec(v) ?? usage(`${x} ${v}: write it as "${/^\s*F\d+/i.exec(v)?.[0].trim() ?? 'F1'}: <their words>" (gsdt-plan <N> --findings lists the ids)`);
      const finding = (m[1] as string).toUpperCase();
      if (a.owner.some((o) => o.finding === finding)) usage(`${finding} is answered twice (--owner, --decline)`);
      // --foreman*: what gsdt-foreman settled itself; never written as the owner's word
      const by = x.startsWith('--foreman') ? { by: 'foreman' as const, ...(x === '--foreman-later' ? { later: true } : {}) } : {};
      a.owner.push({ finding, declined: ['--decline', '--foreman-wrong', '--foreman-later'].includes(x), words: (m[2] as string).trim().replace(/\s+/g, ' '), ...by });
    }
    else if (x === '--said') a.said.push(val().trim().replace(/\s+/g, ' '));
    else if (x === '--dry-run') a.dry = true;
    else if (x === '--record') a.record = path.resolve(val());
    else if (x === '--timeout') {
      a.minutes = Number(val());
      if (!(a.minutes > 0)) usage('--timeout needs a number of minutes');
    } else if (x === '--allow-api-key') a.allowKey = true;
    else if (x === '--repo') a.repo = val();
    else if (x.startsWith('-')) usage(`unknown option: ${x} (see gsdt-plan --help)`);
    else if (a.n === '') a.n = x;
    else usage(`one phase at a time: ${x}`);
  }
  if (a.said.length > 0 && !a.replan) usage('--said answers the review: it needs --replan');
  if (a.owner.length > 0 && !a.replan) usage('--owner and --decline answer the review: they need --replan');
  if (a.model.startsWith('-')) usage(`--model: not a model name: ${a.model}`);
  return a;
}

const REFUSED = '(what this plan changes in the agreed screens was refused)';
/**
 * What this round is about: the findings of the review, and after them what the last look at the plan left open.
 * A review that is folded in already does not come back: then only what is open.
 */
function roundFindings(top: string, pd: string, P: string): { review: Finding[]; open: Finding[] } {
  const left = planOpen(pd, P);
  const file = `${pd}/${P}-REVIEWS.md`, saw = lastCommit(top, file);
  // folded in: the ledger of a plan names the commit of this very review; a date or a later commit of the plan proves nothing
  const past = left.length > 0 && saw !== '' && notInGit(top, path.relative(top, file)) === '' && readdirSync(pd).some((f) => PLAN_RE(P).test(f) && ledgerOf(readText(`${pd}/${f}`)).split('\n').some((l) => /^### Round \d+ — /.test(l) && l.endsWith(` ${saw}`)));
  return { review: past ? [] : reviewFindings(readText(file)), open: left.map((x) => ({ id: x.id, severity: 'high', text: x.file === `${P}-${SCREENS_NO}` ? `${REFUSED} ${x.text}` : `(left open by the last look at the plan) ${x.text.replace(/^\(left open by the last look at the plan\) /, '')}` })) };
}

/** The step gsdt-flow-next names now ('' = it gave none, with its words). With --json: the plain form says a line about
 *  a big file once, for a person to see, and nobody reads it here. */
function flowStep(top: string, n: string, ui: string[]): { step: string; words: string } {
  const [cmd, args] = selfArgv('flow-next', [n, '--json', ...ui]);
  const r = sh(cmd, args, { cwd: top, env: { ...process.env, GSDT_FLOW_FRESH: '0' } });
  let step = '';
  try {
    step = (JSON.parse(r.stdout.split('\n')[0] ?? '') as { step?: string }).step ?? '';
  } catch {
    /* no step: its words say why */
  }
  return { step, words: chomp(r.stderr || r.stdout) };
}

type Json = Record<string, unknown>;
type Gsd = (args: string[], cwd?: string) => { ok: boolean; json: Json | null; words: string };
function gsdRunner(program: string, top: string): Gsd {
  return (args, cwd = top) => {
    const r = spawnSyncX(program, args, { cwd, encoding: 'utf8', input: '', maxBuffer: 64 * 1024 * 1024 });
    let json: Json | null = null;
    try {
      json = JSON.parse(r.stdout) as Json;
    } catch {
      // no JSON: the words say why
    }
    return { ok: r.status === 0, json, words: chomp(r.stderr || r.stdout || r.error?.message || '').slice(0, 800) };
  };
}

// ── 1. the inputs ───────────────────────────────────────────────────────────

type Inputs = {
  place: PhasePlace; dir: string; title: string; items: Item[]; read: string[]; reference: string[]; facts: string[];
  planNames: string[]; findings: Finding[]; meta: RenderMeta; ctx: PlanCtx; files: string[]; prompt: string;
  /** a replan: the plan as data, when it was kept */
  prev: PlanData | null;
  /** what the plan rests on, as a hash: the ids with their texts, the phase's documents */
  basis: string;
  /** a replan: those of the findings that the last look at the plan left open, not the review */
  leftOpen: Finding[];
};
const PLAN_RE = (P: string): RegExp => new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);

/** where the last plan is kept as data: a replan changes that, and does not write the whole plan again */
const keptFile = (top: string, P: string): string => path.join(path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-plan', `${P}-plan.json`);
const hashOf = (t: string): string => createHash('sha256').update(lf(t)).digest('hex');
/** The kept plan, only when nobody edited it, the plan files are byte for byte the ones it wrote, and the agreement (`basis`) says what it said then; else null, and the plan is made whole. */
function keptPlan(top: string, pd: string, P: string, now: string[], basis: string): PlanData | null {
  try {
    const k = JSON.parse(readFileSync(keptFile(top, P), 'utf8')) as { schema?: number; files?: Record<string, string>; basis?: string; data?: PlanData; sum?: string };
    const names = Object.keys(k.files ?? {}).sort();
    if (k.schema !== 1 || k.data === undefined || names.length === 0 || names.join() !== [...now].sort().join()) return null;
    if (k.basis !== basis || k.sum !== hashOf(JSON.stringify([k.files, k.basis, k.data]))) return null;
    if (names.some((f) => hashOf(readText(`${pd}/${f}`)) !== k.files?.[f])) return null;
    const d = arrange(k.data).data;
    return d.shape === undefined ? { ...d, answers: [] } : null;
  } catch {
    return null; // none kept (another clone, an older version, a plan written by hand)
  }
}

function collect(pl: PhasePlace, a: Args, gsd: Gsd): Inputs {
  const { top, pd, p: P, n } = pl;
  const rel = pl.rel(pd);
  const dir = path.basename(pd);
  const text = (s: string): string => readText(`${pd}/${P}-${s}`);
  const has = (f: string): boolean => isFile(`${top}/${f}`);
  const roadmap = readText(`${top}/.planning/ROADMAP.md`);
  const sectionText = roadmapSection(roadmap, n);
  if (sectionText === '') fail(`phase ${n} has no section in .planning/ROADMAP.md`);
  const title = roadmapPhaseTitle(lf(roadmap), n) ?? dir;
  const items = phaseItems({ n, roadmap, requirements: readText(`${top}/.planning/REQUIREMENTS.md`), spec: text('SPEC.md'), context: text('CONTEXT.md'), layout: text('LAYOUT.md'), ui: text('UI-SPEC.md') });
  const mine = (suffixes: string[]): string[] => suffixes.map((s) => `${rel}/${P}-${s}`).filter(has);
  // what binds the plan; without a SPEC the drafts it would have come from
  const read = mine(['SPEC.md', 'CONTEXT.md', 'UI-SPEC.md', 'LAYOUT.md', 'AI-SPEC.md', 'DOMAIN.md']);
  if (!has(`${rel}/${P}-SPEC.md`)) read.push(...mine(['REQS-DRAFT.md', 'BRIEFING.md']));
  const ui = has(`${rel}/${P}-UI-SPEC.md`) || has(`${rel}/${P}-LAYOUT.md`);
  read.push(...['.planning/STACK-CHOICE.md', ...(ui ? ['.planning/design/DESIGN.md'] : []), 'AGENTS.md', 'CLAUDE.md', '.claude/CLAUDE.md'].filter(has));
  const reference = [...mine(['SCREENS.md', 'RESEARCH.md', 'PATTERNS.md', 'VALIDATION.md']), ...['.planning/PROJECT.md', '.planning/REQUIREMENTS.md', 'README.md'].filter(has)];

  // the facts everyone agreed; many of them: the files, not the lines
  const st = domainRead(top);
  const sure = st.facts.filter((f) => f.state === 'confirmed').map((f) => `${f.key} — ${f.text}`);
  const facts = sure.join('\n').length <= 7000 ? sure : [`${sure.length} facts in ${[...new Set(st.facts.map((f) => f.file))].join(', ')} (${DOMAIN_DIR}/INDEX.md says which holds what): read the ones this phase touches`];

  const repo = repoFacts(top);
  const init = gsd(['query', 'init.plan-phase', P]).json;
  const prior = Array.isArray(init?.prior_verify_commands) ? (init.prior_verify_commands as Json[]).map((x) => (typeof x.command === 'string' ? x.command : '')) : [];
  const proven = [...new Set(prior.filter((x) => x !== '' && !/^missing\b/i.test(x)))].slice(-6);
  const planNames = readdirSync(pd).filter((f) => PLAN_RE(P).test(f)).sort();
  let findings: Finding[] = [], leftOpen: Finding[] = [];
  let ledger: RenderMeta['ledger'] = null;
  if (a.replan) {
    const now = roundFindings(top, pd, P);
    leftOpen = now.open;
    findings = [...now.review, ...now.open];
    // the owner's own no, in their words: said once, to gsdt-ui agree --no
    if (screensNo(pd, P).at(-1)?.by !== DESIGN_NO) for (const f of now.open) if (f.text.startsWith(REFUSED) && !a.owner.some((o) => o.finding === f.id)) a.owner.push({ finding: f.id, declined: false, words: f.text.slice(REFUSED.length + 1) });
    ledger = { sha: lastCommit(top, `${rel}/${P}-REVIEWS.md`) || 'not committed', findings, owner: a.owner };
  }
  const basis = hashOf(JSON.stringify([items, lf(readText(`${top}/.planning/REQUIREMENTS.md`)), read.filter((f) => f.startsWith('.planning/')).map((f) => [f, lf(readText(`${top}/${f}`))])]));
  const plansNow = Object.fromEntries(planNames.map((f) => [f, readText(`${pd}/${f}`)]));
  const prev = a.replan ? keptPlan(top, pd, P, planNames, basis) : null;
  const tdd = workflowFlag(top, 'tdd_mode') === 'true';
  const agreed = uiAgreeState(top, pd, P) === 'ok' ? fileKey(`${pd}/${P}-UI-AGREED.md`, 'spec') : '';
  const security = workflowFlag(top, 'security_enforcement') !== 'false';
  const agent = (confProviders(pl.main).split(/[\s,]+/).find((x) => (x === 'claude' || x === 'codex') && coreVersion(x) !== '')) ?? 'claude';
  const context = ['.planning/PROJECT.md', '.planning/ROADMAP.md', '.planning/STATE.md'].filter(has).concat(read.filter((f) => f.startsWith('.planning/')));
  const prompt = plannerPrompt({
    n, title, roadmap: sectionText, read, reference, items, facts, files: repo.files, pages: layoutPagesOf(`${pd}/${P}-LAYOUT.md`), testCmd: testCmd(top), typecheck: typecheckCmd(top, repo), proven, tdd, agreed: agreed !== '',
    replan: a.replan ? { plans: planNames.map((f) => `${rel}/${f}`), reviews: `${rel}/${P}-REVIEWS.md`, ledger: has(`${rel}/${P}${LEDGER_SUFFIX}`) ? `${rel}/${P}${LEDGER_SUFFIX}` : '', findings, owner: a.owner, said: a.said, data: prev } : null,
  });
  const meta: RenderMeta = {
    P, dir, phaseTitle: title, core: `~/.${agent}/gsd-core`, tdd, security, context,
    agreedPackages: [readText(`${top}/.planning/STACK-CHOICE.md`), text('SPEC.md'), text('CONTEXT.md')].join('\n'),
    agreedScreens: agreed, ledger, ...oldLedger(plansNow, ledgerNow(`${pd}/${P}${LEDGER_SUFFIX}`)),
  };
  // a plan that was too big before this replan is no reason to stop a phase that is under way: the flow warns of it
  const most = planWordsMost(top), over = planNames.filter((f) => wordCount(plansNow[f] ?? '') - wordCount(ledgerOf(plansNow[f] ?? '')) > most);
  return {
    prev, basis, leftOpen, meta,
    place: pl, dir, title, items, read, reference, facts, planNames, findings, files: repo.files, prompt,
    ctx: { items, tdd, security, agreed, ask: findings.map((f) => f.id), must: findings.filter((f) => f.text.startsWith(REFUSED)).map((f) => f.id), declined: a.owner.filter((o) => o.declined).map((o) => o.finding), foreman: a.owner.filter((o) => o.declined && o.by !== undefined).map((o) => o.finding), pages: layoutPagesOf(`${pd}/${P}-LAYOUT.md`), exists: repo.exists, lines: repo.lines, ignored: repo.ignored, scripts: repo.scripts, ...(most > 0 ? { size: { most, over, meta } } : {}) },
  };
}

// ── 3. the checks that need files: a copy of the planning folder beside the repo ─

/**
 * What gsd-core and the toolkit say about the files as they would be: a throwaway folder that holds the
 * planning files with the new plans in place, the rest of the repo by link. Nothing in the repo is touched.
 */
function fileProblems(inp: Inputs, files: Map<string, string>, gsd: Gsd): string[] {
  const { top, pd, p: P } = inp.place;
  const out: string[] = [];
  const stage = mkdtempSync(path.join(tmpdir(), 'gsdt-plan-'));
  try {
    for (const e of readdirSync(top, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === '.planning') continue;
      try {
        if (process.platform === 'win32' && !e.isDirectory()) cpSync(`${top}/${e.name}`, `${stage}/${e.name}`);
        else symlinkSync(`${top}/${e.name}`, `${stage}/${e.name}`, process.platform === 'win32' ? 'junction' : null);
      } catch {
        // one entry less to look at: the checks on paths ran on the repo itself
      }
    }
    const dir = `${stage}/.planning/phases/${inp.dir}`;
    mkdirSync(dir, { recursive: true });
    for (const f of ['config.json', 'ROADMAP.md', 'STATE.md', 'REQUIREMENTS.md', 'PROJECT.md']) if (isFile(`${top}/.planning/${f}`)) cpSync(`${top}/.planning/${f}`, `${stage}/.planning/${f}`);
    for (const f of readdirSync(pd)) if (isFile(`${pd}/${f}`) && f.endsWith('.md') && !PLAN_RE(P).test(f)) cpSync(`${pd}/${f}`, `${dir}/${f}`);
    for (const [f, t] of files) writeFileSync(`${dir}/${f}`, t);

    const could = (what: string, r: { json: Json | null; words: string }): Json => r.json ?? fail(`gsd-core could not check the plans (${what}): ${r.words}`);
    const words = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : []);
    for (const f of files.keys()) {
      const s = could('verify.plan-structure', gsd(['query', 'verify.plan-structure', `${dir}/${f}`], stage));
      if (s.valid !== true) for (const e of words(s.errors)) out.push(`${f}: ${e}`);
      const m = could('frontmatter.validate', gsd(['query', 'frontmatter.validate', `${dir}/${f}`, '--schema', 'plan'], stage));
      if (m.valid !== true) out.push(`${f}: the header misses ${[...words(m.missing), ...words(m.invalidValue)].join(', ')}`);
    }
    for (const q of ['verify-command-paths', 'verify-failure-directions']) {
      const r = could(q, gsd(['check', q, P, '--raw'], stage));
      for (const x of Array.isArray(r.commands) ? (r.commands as Json[]) : []) if (x.severity === 'blocker') out.push(`${String(x.plan)}: the check "${String(x.command)}": ${String(x.reason ?? x.status)}`);
    }
    if (isFile(`${dir}/${P}-CONTEXT.md`) && workflowFlag(top, 'context_coverage_gate') !== 'false') {
      const r = could('check.decision-coverage-plan', gsd(['query', 'check.decision-coverage-plan', dir, `${dir}/${P}-CONTEXT.md`], stage));
      if (r.passed !== true) out.push(String(r.message ?? 'a decision of CONTEXT.md is in no plan'));
    }
    const ex = exampleCoverage(stage, dir, P);
    for (const id of ex.noPlan) out.push(`${id}: no plan names it`);
    for (const x of ex.planMismatches) out.push(`a plan gives another outcome than the SPEC: ${x}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  return [...new Set(out)];
}

/** gsd-core's per-phase test strategy, as a draft: only where the test audit is on and there is none. */
function validationDraft(inp: Inputs, d: PlanData): string {
  const { P } = inp.meta;
  const threats = threatIds(d, P);
  const test = testCmd(inp.place.top);
  const rows = d.plans.flatMap((p) => p.tasks.map((t) => {
    const cmd = t.checks.map((k) => `\`${k.command.replace(/\|/g, '\\|')}\``).join('<br>');
    const th = threats.filter((x) => x.task === t.id);
    return `| ${P}-${p.id}-${(t.id.split('.')[1] ?? '').padStart(2, '0')} | ${p.id} | ${p.wave} | ${requirementsOf([t], inp.items).join(', ') || '—'} | ${th.map((x) => x.id).join(', ') || '—'} | ${th.map((x) => x.mitigation.replace(/\|/g, '\\|')).join('; ') || 'N/A'} | automated | ${cmd} | ${t.files.some((f) => f.change === 'create') ? '❌ made by the task' : '✅'} | ⬜ pending |`;
  }));
  const hand = d.plans.flatMap((p) => p.tasks.flatMap((t) => t.by_hand));
  return `---
phase: "${P}"
slug: "${inp.dir.replace(/^[0-9.]+-/, '')}"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "${new Date().toISOString().slice(0, 10)}"
---

# Phase ${P} — Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Full suite command** | ${test === '' ? 'none found' : `\`${test}\``} |

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
${rows.join('\n')}

## Manual-Only Verifications

${hand.length > 0 ? hand.map((h) => `- ${h.replace(/\s+/g, ' ')}`).join('\n') : 'All phase behaviors have automated verification.'}
`;
}

// ── 6. into the repo: all of it or nothing ──────────────────────────────────

/** A file with words that no commit has, as `git status` lists it ('' = none, or no such file). */
/** The answers to earlier reviews ('' = none yet). A file that cannot be read is never "none": it would be written over. */
function ledgerNow(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    return die(`${file} is there and cannot be read (${(e as Error).message}): it holds the answers to earlier reviews, and this command writes it again`);
  }
}

function notInGit(top: string, file: string): string {
  if (isFile(`${top}/${file}`) && git(top, ['ls-files', '--error-unmatch', '--', file]).status !== 0) return `?? ${file}\n`;
  return git(top, ['status', '--porcelain', '--', file]).stdout;
}

function land(inp: Inputs, d: PlanData, files: Map<string, string>, a: Args, gsd: Gsd): string {
  const { top, pd, p: P, n } = inp.place;
  const rel = inp.place.rel(pd);
  const PLANNING = ['.planning/ROADMAP.md', '.planning/STATE.md', '.planning/state.json'];
  const validation = `${rel}/${P}-VALIDATION.md`;
  const makeValidation = workflowFlag(top, 'nyquist_validation') !== 'false' && !isFile(`${top}/${validation}`);
  // the review's findings with their answers, for the proof of the phase (src/proof.ts)
  const ledger = inp.meta.ledger;
  const answers = `${rel}/${P}${FINDINGS_SUFFIX}`;
  const lines = ledger === null ? [] : planAnswerLines(inp.findings.filter((f) => !inp.leftOpen.includes(f)), d.answers, ledger.owner ?? []);
  const rounds = `${rel}/${P}${LEDGER_SUFFIX}`, roundsText = ledger === null ? '' : renderLedgerFile(d, inp.meta);
  const old = inp.planNames.map((f) => `${rel}/${f}`);
  const fresh = [...files.keys()].map((f) => `${rel}/${f}`);
  const gone = old.filter((f) => !fresh.includes(f));
  const touched = [...new Set([...PLANNING, validation, ...(lines.length > 0 ? [answers] : []), ...(roundsText !== '' ? [rounds] : []), ...old, ...fresh])];
  for (const f of [...(lines.length > 0 ? [answers] : []), ...(roundsText !== '' ? [rounds] : [])]) if (notInGit(top, f) !== '') die(`${f} was changed while the planner ran: commit it, then run this again`);
  // also before the undo, which writes the same files
  const linked = touched.filter((f) => throughLink(top, f));
  if (linked.length > 0) die(`a symbolic link is in the way, and what is written there could land outside of the worktree: ${linked.join(', ')}`);
  const before = new Map(touched.map((f) => [f, isFile(`${top}/${f}`) ? readFileSync(`${top}/${f}`) : null]));
  const head = chomp(git(top, ['rev-parse', 'HEAD']).stdout);
  const undo = (): void => {
    // the index too (gsd-core stages before it commits); never a commit
    if (chomp(git(top, ['rev-parse', 'HEAD']).stdout) !== head) return;
    git(top, ['reset', '-q', '--', ...touched.filter((f) => before.get(f) !== null || git(top, ['ls-files', '--', f]).stdout !== '')]);
    for (const [f, b] of before) if (b === null) rmSync(`${top}/${f}`, { force: true }); else writeFileSync(`${top}/${f}`, b);
  };
  try {
    const roadmap = roadmapWithPlans(readFileSync(`${top}/.planning/ROADMAP.md`, 'utf8'), n, d.plans.map((p) => ({ file: `${P}-${p.id}-PLAN.md`, title: p.title })));
    if (roadmap === null) return fail(`phase ${n} has no section in .planning/ROADMAP.md`);
    // first of all: the old plans may hold these answers, and nobody else does
    if (roundsText !== '') writeFileSync(`${top}/${rounds}`, roundsText);
    for (const f of gone) rmSync(`${top}/${f}`, { force: true });
    for (const [f, t] of files) writeFileSync(`${pd}/${f}`, t);
    writeFileSync(`${top}/.planning/ROADMAP.md`, roadmap);
    if (makeValidation) writeFileSync(`${top}/${validation}`, validationDraft(inp, d));
    if (lines.length > 0) writeFileSync(`${top}/${answers}`, findingsWith(readText(`${top}/${answers}`), P, 'plan', ledger?.sha ?? '', lines, chomp(git(top, ['rev-parse', '--verify', '--quiet', `${ledger?.sha}^{commit}`]).stdout) || undefined));
    const must = (what: string, args: string[]): Json => {
      const r = gsd(args);
      if (!r.ok) fail(`gsd-core: ${what} failed: ${r.words}`);
      return r.json ?? {};
    };
    if (isFile(`${top}/.planning/STATE.md`)) must('state.planned-phase', ['query', 'state.planned-phase', '--phase', P, '--name', inp.title, '--plans', String(files.size)]);
    must('roadmap.annotate-dependencies', ['query', 'roadmap.annotate-dependencies', P]);
    if (!a.replan) {
      const f = flowStep(top, n, a.ui);
      if (f.step !== 'review' && !(f.step === 'ui-agree' && (d.screen_changes ?? []).length > 0)) fail(`the plans are written, but gsdt-flow-next ${n} says ${f.step === '' ? f.words : `step=${f.step}`}, not step=review`);
    }
    const dirty = (f: string): boolean => git(top, ['status', '--porcelain', '--', f]).stdout !== '';
    const add = [...fresh, ...PLANNING, ...(makeValidation ? [validation] : []), ...(lines.length > 0 ? [answers] : []), ...(roundsText !== '' ? [rounds] : [])].filter((f) => isFile(`${top}/${f}`) && dirty(f));
    const c = must('commit', ['query', 'commit', `docs(${P}): ${a.replan ? 'fold the plan review into the plans' : 'create phase plan'}`, '--files', ...add, ...(gone.length > 0 ? ['--files-removed', ...gone] : [])]);
    if (c.committed === true) return 'committed';
    if (c.skipped === true) return `not committed: ${String(c.reason)}`;
    return fail(`gsd-core did not commit the plans: ${String(c.reason ?? '')} ${String(c.error ?? '')}`.trim());
  } catch (e) {
    undo();
    throw e;
  }
}

// ── the steps ───────────────────────────────────────────────────────────────

const TRIES = 2;
/** What is left open gets a number that no review has, and keeps it: an answer to F4 of a review never lands on it. */
const openId = (id: string): string => (Number(id.slice(1)) > 100 ? id : `F${100 + Number(id.slice(1))}`);
const notReady = (open: Finding[]): string => `NOT ready to build: the last look found what one mend did not close:\n${open.map((f) => `  - ${f.text}`).join('\n')}`;

async function plan(a: Args): Promise<number> {
  const pl = phasePlace(C, a.repo, a.n, '<N>');
  const { top, pd, p: P, n } = pl;
  if (a.list || a.owner.length > 0) {
    const review = readText(`${pd}/${P}-REVIEWS.md`);
    if (review === '') die(`there is no ${P}-REVIEWS.md`);
    const now = roundFindings(top, pd, P), found = [...now.review, ...now.open];
    if (a.list) {
      say(findingList(found));
      return 0;
    }
    for (const o of a.owner) if (!found.some((f) => f.id === o.finding)) usage(`${P}-REVIEWS.md has no finding ${o.finding} (gsdt-plan ${n} --findings lists them)`);
  }
  if (a.record !== '' && insideRepo(top, a.record)) usage(`--record: ${a.record} is inside the repo; name a file outside it`);
  if ((process.env.ANTHROPIC_API_KEY ?? '') !== '' && !a.allowKey) die('ANTHROPIC_API_KEY is set, so every run would be billed to that key. Unset it, or say --allow-api-key');
  const program = gsdCli();
  if (program === null) return die(cliMissing());
  const gsd = gsdRunner(program, top);
  const want = a.replan ? 'replan' : 'plan';
  const f0 = flowStep(top, n, a.ui);
  if (f0.step !== want) die(f0.step === '' ? `gsdt-flow-next ${n} gives no step: ${f0.words}` : `gsdt-flow-next ${n} says step=${f0.step}, not step=${want}${f0.step === 'replan' ? ' (add --replan)' : ''}`);
  const names = readdirSync(pd);
  const plansNow = names.filter((f) => PLAN_RE(P).test(f));
  if (matchingSummaries(plansNow, names.filter((f) => isFile(`${pd}/${f}`))).length > 0) die('a plan of this phase already ran (it has a SUMMARY): this command plans only before the build');
  if (!a.dry) {
    const open = git(top, ['status', '--porcelain', '--untracked-files=no', '--', '.planning/ROADMAP.md', '.planning/STATE.md', '.planning/state.json', ...plansNow.map((f) => `${pl.rel(pd)}/${f}`)]).stdout;
    // untracked and ignored too: what is written by hand there must not be replaced or committed along
    const own = a.replan ? [FINDINGS_SUFFIX, LEDGER_SUFFIX].map((x) => notInGit(top, `${pl.rel(pd)}/${P}${x}`)).join('') : '';
    const review = `${pl.rel(pd)}/${P}-REVIEWS.md`;
    if (a.replan && planOpen(pd, P).length > 0 && notInGit(top, review) !== '') die(`${review} changed and is not committed: commit it first, else its answers take the place of those to the review before it`);
    // the plans go into git without the answers, and the next replan cannot start; where git ignores the plans too, nothing is committed at all
    const rounds = `${pl.rel(pd)}/${P}${LEDGER_SUFFIX}`, ignored = (f: string): boolean => git(top, ['check-ignore', '-q', '--', f]).status === 0;
    if (a.replan && ignored(rounds) && plansNow.some((f) => !ignored(`${pl.rel(pd)}/${f}`))) die(`git ignores ${rounds}, and the answers to the review are written there: take the rule out of .gitignore, then run this again`);
    if (open + own !== '') die(`uncommitted changes in files this command writes: commit them or put them back first\n${chomp(open + own)}`);
  }

  const started = new Date();
  const recordFile = a.record !== '' ? a.record : path.join(path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-plan', `${P}-${started.toISOString().replace(/[:.]/g, '-')}.json`);
  const record: Json & { runs: AiRun[]; critic: Json[]; critic_checked: Partial<Record<Reader, unknown[]>> } = {
    schema: 2, command: 'gsdt-plan', toolkit: gsdVersion(), phase: P, mode: a.replan ? 'replan' : 'plan', dry_run: a.dry, model_asked: a.model === '' ? 'default' : a.model,
    head: chomp(git(top, ['rev-parse', 'HEAD']).stdout), started: started.toISOString(), ended: null, seconds: null, outcome: 'running', reason: '', runs: [], totals: null, ordered: [], critic: [], critic_checked: {}, answers: [], owner: a.owner, plans: [], commit: '',
  };
  const save = (): void => {
    const sum = <T extends number>(xs: (T | 'unknown')[]): number | 'unknown' => (xs.includes('unknown') ? 'unknown' : Math.round((xs as number[]).reduce((s, x) => s + x, 0) * 1e6) / 1e6);
    const tok = (k: 'input' | 'output' | 'cache_read' | 'cache_write'): number | 'unknown' => sum(record.runs.map((r) => (r.tokens === 'unknown' ? 'unknown' : r.tokens[k])));
    record.totals = { runs: record.runs.length, ai_seconds: sum(record.runs.map((r) => r.seconds)), cost_usd: sum(record.runs.map((r) => r.cost_usd)), tokens: { input: tok('input'), output: tok('output'), cache_read: tok('cache_read'), cache_write: tok('cache_write') } };
    mkdirSync(path.dirname(recordFile), { recursive: true });
    writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);
  };
  const close = (outcome: string, reason = ''): void => {
    const end = new Date();
    Object.assign(record, { ended: end.toISOString(), seconds: Math.round((end.getTime() - started.getTime()) / 100) / 10, outcome, reason });
    save();
  };
  try {
    save();
  } catch (e) {
    die(`--record: cannot write ${recordFile}: ${(e as Error).message}`);
  }

  /** what stops each AI program that runs now */
  const kills = new Set<() => void>();
  const onSignal = (): void => {
    for (const k of kills) k();
    if (startDir !== '') rmSync(startDir, { recursive: true, force: true });
    close('stopped', 'stopped by a signal; nothing was changed');
    process.exit(130);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);

  const start = (o: Pick<AiAsk, 'role' | 'prompt' | 'schema' | 'resume' | 'seen' | 'model' | 'system' | 'effort' | 'onBegin'>): ReturnType<typeof askClaude> => {
    let mine: (() => void) | null = null;
    return askClaude({ ...o, cwd: top, timeoutMs: a.minutes * 60_000 }, (k) => {
      if (mine !== null) kills.delete(mine);
      mine = k;
      if (k !== null) kills.add(k);
    });
  };
  const tell = (r: AiRun, who = ''): void => say(`  ${r.result === 'ok' ? '✔' : '✖'} ${who === '' ? '' : `${who}: `}${Math.round(r.seconds)} s, ${r.cost_usd === 'unknown' ? 'cost unknown' : `$${r.cost_usd.toFixed(2)}`}`);
  const ask = async (o: Pick<AiAsk, 'role' | 'prompt' | 'schema' | 'resume' | 'seen' | 'effort'>): Promise<{ run: AiRun; data: unknown; seen: Seen | null }> => {
    say(`▶ ${{ planner: 'Claude studies the code and plans', fix: 'the problems go back to the planner', critic: '', answer: 'the planner answers the findings' }[o.role]}…`);
    const r = await start({ ...o, model: a.model });
    record.runs.push(r.run);
    save();
    tell(r.run);
    if (r.data === null) fail(`the ${o.role} run gave no plan data: ${r.run.reason}`);
    return r;
  };

  /** a replan of a kept plan: the file with the start that all readers share */
  let startFile = '', startDir = '', over = false;
  /** each reader's session, to go on in the second look */
  const sessions: Partial<Record<Reader, { id: string; seen: Seen | null }>> = {};
  /**
   * One look of all readers at the same time. One without a usable answer is asked once more; when that
   * fails too, or its time is over, the others are stopped and waited for, and the run fails: what was not
   * looked at is never "nothing found". The findings come in the order of the readers, not of their ends.
   */
  const look = async (nr: 1 | 2, kinds: Reader[], prompt: (k: Reader) => string, from: number): Promise<(Finding & { reader: Reader; look: number })[]> => {
    const small = startFile !== '';
    say(nr === 1 ? '▶ three readers look for what would break…' : small ? `▶ ${kinds.join(', ')}: a look at what the answers changed…` : '▶ the readers look at what changed…');
    let dead = '';
    // the reader of tests starts when the one of promises got its first sign: only then can it read the same start from the cache
    let begin = (): void => {};
    const begun = new Promise<void>((ok) => { begin = ok; });
    const share = nr === 1 && small;
    const one = async (kind: Reader): Promise<Json[]> => {
      if (share && kind === 'tests') {
        let t: NodeJS.Timeout | undefined;
        await Promise.race([begun, new Promise<void>((ok) => { t = setTimeout(ok, Number(process.env.GSDT_PLAN_SIGN_MS) || 60_000); })]);
        clearTimeout(t);
        if (dead !== '' || over) return [];
      }
      for (const attempt of [1, 2] as const) {
        const s = nr === 2 ? sessions[kind] : undefined;
        const r = await start({ role: 'critic', prompt: prompt(kind), schema: small ? changeForm(kind) : READERS[kind].schema, model: READERS[kind].model || a.model, resume: s?.id ?? '', seen: s?.seen ?? null, system: startFile, ...(share && kind === 'promises' ? { onBegin: begin } : {}) });
        if (kind === 'promises') begin(); // ended without a sign: nobody waits for it
        const data = r.data as Json | null;
        Object.assign(r.run, { reader: kind, look: nr, attempt });
        const its = READERS[kind].list, other = its === 'proofs' ? 'promises' : 'proofs';
        if (data !== null && small && Array.isArray(data[other]) && (data[other] as unknown[]).length > 0 && !((data[its] as unknown[] | undefined)?.length)) Object.assign(r.run, { result: 'error', reason: `the reader of ${kind} did the job of another one` });
        if (data !== null && !Array.isArray(data.findings)) Object.assign(r.run, { result: 'error', reason: 'the answer has no list of findings' });
        record.runs.push(r.run);
        save();
        tell(r.run, kind);
        if (r.run.result === 'ok' && data !== null) {
          if (r.run.session !== 'unknown') sessions[kind] = { id: r.run.session, seen: r.seen };
          const l = data[READERS[kind].list];
          record.critic_checked[kind] = [...(record.critic_checked[kind] ?? []), ...(Array.isArray(l) ? l : [])];
          return (data.findings as Json[]).slice(0, nr === 1 ? MAX.findings : MAX.again);
        }
        if (s !== undefined) s.seen = r.seen;
        if (dead !== '') return [];
        if (attempt === 2 || r.run.result === 'timeout') {
          dead = `the reader "${kind}" gave no usable answer, so it is not known whether the plan holds: ${r.run.reason}`;
          for (const k of kills) k();
        }
        if (dead !== '') return [];
      }
      return [];
    };
    const got = await Promise.all(kinds.map(one));
    if (dead !== '') fail(dead);
    const found = got.flatMap((xs, i) => xs.map((x) => ({ reader: kinds[i] as Reader, x })))
      .map(({ reader, x }, i) => ({ id: `F${from + i + 1}`, severity: String(x.severity ?? ''), text: `${String(x.what ?? '')} [${String(x.where ?? '')}]${x.fix ? ` Proposed: ${String(x.fix)}` : ''}`, reader, look: nr }));
    record.critic.push(...found);
    save();
    say(`  ${found.length} finding(s)`);
    return found;
  };

  try {
    const inp = collect(pl, a, gsd);
    say(`Phase ${n}: ${inp.title} — ${inp.items.length} ids to prove${a.replan ? `, ${inp.findings.length} review finding(s)` : ''}`);
    // a plan that is made whole goes the way of 0.45.0; only a replan of a kept plan sends and reads just what changes
    const prev = inp.prev;
    const standing = (): string => readdirSync(pd).filter((f) => PLAN_RE(P).test(f) || f === `${P}-REVIEWS.md` || f === `${P}${LEDGER_SUFFIX}`).sort().map((f) => `${f} ${hashOf(readText(`${pd}/${f}`))}`).join('\n');
    const was = standing();
    let session = '';
    let seen: Seen | null = null;
    const named = new Set<string>();
    const turn = async (role: AiRun['role'], prompt: string, effort = ''): Promise<{ data: PlanData; run: AiRun }> => {
      const r = await ask({ role, prompt, schema: prev === null ? PLAN_SCHEMA : CHANGE_SCHEMA, resume: session, seen, effort }); // a failed one goes on as 'fix', at the normal effort
      seen = r.seen;
      if (r.run.session !== 'unknown') session = r.run.session;
      const d = arrange(r.data as PlanData).data;
      for (const id of [...(d.changes ?? []).map((c) => c.task), ...(d.tasks ?? []).map((t) => t.id), ...d.plans.flatMap((p) => p.tasks.map((t) => t.id))]) named.add(id);
      return { data: r.data as PlanData, run: r.run };
    };
    /** the checks; what is wrong goes back to the same session, at most TRIES times */
    const settle = async (first: PlanData, run0: AiRun, before: PlanData | null = null): Promise<{ data: PlanData; files: Map<string, string> }> => {
      let raw = first;
      let run = run0;
      let base = before; // a replan: the plan under the last revision
      for (let tries = 0; ; tries++) {
        const { data, ordered } = arrange(raw);
        record.ordered = ordered;
        const long = sizeProblems(data, inp.ctx);
        let problems = checkPlan(data, inp.ctx);
        let files = new Map<string, string>();
        if (problems.every((x) => long.includes(x))) {
          files = renderPlans(data, inp.items, inp.meta);
          problems = [...problems, ...fileProblems(inp, files, gsd)];
        }
        run.problems = problems;
        save();
        // a paid plan is not thrown away for its size alone, and nobody asks for that again in this run
        if (problems.length === long.length && (tries === TRIES || session === '')) {
          inp.ctx.size?.over.push(...overWords(data, inp.ctx).map((x) => x.file));
          return { data, files };
        }
        if (problems.length === 0) return { data, files };
        say(`  ${problems.length} problem(s) found by the checks`);
        const listed = problems.map((x) => `  - ${x}`).join('\n');
        if (tries === TRIES) fail(`the plan still fails the checks after ${TRIES} tries:\n${listed}`);
        if (session === '') fail(`the plan fails the checks and Claude named no session to go back to:\n${listed}`);
        const fixed = await turn('fix', fixPrompt(problems, prev !== null, prev !== null && data.shape !== undefined));
        // a small change that does not fit is not taken in part: the next one goes over the plan before it
        if (prev === null || data.shape === undefined) base = data;
        raw = mergePlan(base ?? data, fixed.data, prev !== null);
        run = fixed.run;
      }
    };

    if (a.replan) say(prev === null ? '  the last plan is not kept as data here: the whole plan is made again' : '  only what the review changes is written again');
    if (prev !== null) Object.assign(inp.ctx, { before: prev, fresh: inp.findings.map((f) => f.id) });
    const first = await turn('planner', inp.prompt);
    let done = await settle(prev === null ? first.data : mergePlan(prev, first.data, true), first.run, prev);

    /** the findings of one look go to the planner in one turn; the plan before it says whether a real one changed it */
    /** the findings of the last answer: the last look reads them beside what it changed */
    let asked: Finding[] = [];
    const answer = async (found: Finding[]): Promise<void> => {
      if (found.length === 0) return;
      asked = found;
      const ids = found.map((f) => f.id);
      inp.ctx.ask.push(...ids);
      Object.assign(inp.ctx, { before: done.data, fresh: ids });
      const answered = await turn('answer', answerPrompt(found, prev !== null), prev === null ? '' : answerEffort(found));
      done = await settle(mergePlan(done.data, answered.data, prev !== null), answered.run, done.data);
    };
    const read1 = done;
    const whole = (k: Reader, { data, files }: typeof done): string => readerPrompt(k, { n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, plans: forCritic(files, ledgerRounds(data, inp.meta)) });
    /** a replan of a kept plan: the readers get what changed, and the tasks that use it */
    const touched = prev === null ? null : usesChanged(prev, read1.data);
    const some = (k: Reader): string => {
      const uses = read1.data.plans.flatMap((p) => p.tasks).filter((t) => touched?.uses.includes(t.id));
      return changeReaderPrompt(k, { n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, plans: inp.planNames.map((f) => `${pl.rel(pd)}/${f}`), changed: changedText(prev as PlanData, read1.data, true), uses: uses.map((t) => JSON.stringify(t)).join('\n'), findings: inp.findings.map((f) => { const x = read1.data.answers.find((y) => y.finding === f.id); return `- ${f.id}: ${f.text}\n  ${x?.real === true ? `real, task ${x.task}` : 'not real'}: ${x?.how ?? ''}`; }).join('\n') });
    };
    const idle = prev !== null && samePlan(prev, read1.data);
    if (idle) say('  the review changed nothing in the plan: no reader is needed');
    else if (touched !== null) {
      const docs = inp.read.filter((f) => f.startsWith('.planning/'));
      const part: PlanData = { ...read1.data, plans: read1.data.plans.map((p) => ({ ...p, tasks: p.tasks.filter((t) => touched.changed.includes(t.id) || touched.uses.includes(t.id)) })) };
      startDir = mkdtempSync(path.join(tmpdir(), 'gsdt-plan-start-'));
      startFile = path.join(startDir, 'start.md');
      writeFileSync(startFile, `You check a plan for one phase of a software project. Nobody has built it yet. You only read. Here stand the agreement (binding) and the code that the plan names, with line numbers. Do not open these again; look with Read, Grep and Glob for what is not here.\n\n${packFiles(top, part, docs)}\n`, { mode: 0o600 });
    }
    let count = Math.max(0, ...inp.findings.map((f) => Number(f.id.slice(1))));
    const found = idle ? [] : await look(1, READER_ORDER, (k) => (prev === null ? whole(k, read1) : some(k)), count);
    await answer(found);
    // the last plan that the readers know whole; what comes after it nobody has looked at
    let known = prev !== null && changeHidden(prev, read1.data, true) ? prev : read1.data;
    count += found.length;
    const changed = changedText(read1.data, done.data, prev !== null);
    if (changed !== '') {
      const answers = done.data.answers;
      const again = (k: Reader): string => lookPrompt(found.filter((f) => f.reader === k).map((f) => ({ finding: f, answer: answers.find((x) => x.finding === f.id) })), changed);
      const read2 = done;
      // a reader whose session Claude did not name reads the whole plan again
      const kinds = prev === null ? READER_ORDER : secondLook(found, answers, read1.data, done.data);
      if (prev !== null) record.second_look = kinds;
      const more = await look(2, kinds, (k) => (sessions[k] === undefined ? `${whole(k, read2)}\n${again(k)}` : again(k)), count);
      count += more.length;
      // a first plan's second look has the words of 0.45.0, which leave out a new plan's frame and one of two entries with one name
      if (known === read1.data && !changeHidden(read1.data, read2.data, prev !== null)) known = read2.data;
      await answer(more);
    }
    // what an earlier run left open is not closed by the planner's own "not real"; only by the owner's no, or by a reader
    const doubt = inp.leftOpen.filter((f) => done.data.answers.some((x) => x.finding === f.id && !x.real) && !a.owner.some((o) => o.declined && o.by === undefined && o.finding === f.id));
    const mine = (fs: Finding[]): { finding: Finding; answer: PlanData['answers'][number] | undefined }[] => fs.map((f) => ({ finding: f, answer: done.data.answers.find((x) => x.finding === f.id) }));
    let open: Finding[] = [];
    if (!samePlan(known, done.data) || doubt.length > 0) {
      record.plan = done.data;
      let s: { id: string; seen: Seen | null } | null = null;
      /** one look; an answer that is cut, unreadable or compared nothing is asked for once more, then the run fails: never "nothing found" */
      const lastLook = async (nr: 1 | 2, changed: string, prompt: string): Promise<Finding[]> => {
        say(nr === 1 ? "▶ a fresh reader looks at what the planner's last answer changed…" : '▶ the same reader looks at the mend…');
        for (const attempt of [1, 2] as const) {
          const r = await start({ role: 'critic', prompt, schema: LAST_SCHEMA, model: a.model, resume: s?.id ?? '', seen: s?.seen ?? null });
          const data = r.data as Json | null, xs = data?.findings;
          Object.assign(r.run, { reader: 'last', look: nr, attempt });
          if (data !== null) {
            const bad = !Array.isArray(xs) ? 'the answer has no list of findings' : xs.some((x: Json) => !(LAST_KINDS as readonly unknown[]).includes(x?.kind) || String(x?.what ?? '').trim() === '') ? 'a finding says no kind or no words'
              : !Array.isArray(data.compared) || data.compared.some((x: Json | null) => typeof x?.old !== 'string' || typeof x.now !== 'string') ? 'the answer does not say what it compared'
              : changed !== '' && !data.compared.some((x: Json | null) => `${String(x?.old ?? '')}${String(x?.now ?? '')}`.trim() !== '') ? 'it compared nothing of what changed' : '';
            if (bad !== '') Object.assign(r.run, { result: 'error', reason: bad });
          }
          record.runs.push(r.run);
          save();
          tell(r.run);
          if (r.run.result === 'ok') {
            s = r.run.session !== 'unknown' ? { id: r.run.session, seen: r.seen } : null;
            const small = (xs as Json[]).filter((x) => x.kind === 'small').slice(0, MAX.again); // of the serious ones none is cut
            const all = [...(xs as Json[]).filter((x) => x.kind !== 'small'), ...small].map((x, i) => ({ id: `F${count + i + 1}`, severity: x.kind === 'small' ? 'low' : 'high', text: `${String(x.what)} [${String(x.where ?? '')}]${x.fix ? ` Proposed: ${String(x.fix)}` : ''}`, reader: 'last', look: nr, kind: String(x.kind) }));
            count += all.length;
            record.critic.push(...all);
            const bad = all.filter((x) => x.kind !== 'small');
            say(`  ${bad.length === 0 ? 'nothing serious' : `${bad.length} serious finding(s)`}`);
            for (const x of all) if (x.kind === 'small') say(`  small, not changed: ${x.text}`);
            return bad;
          }
          if (s !== null) s.seen = r.seen;
          if (attempt === 2 || r.run.result === 'timeout') fail(`nobody could look at the planner's last answer, so it is not known whether the plan holds: ${r.run.reason}`);
        }
        return [];
      };
      const text = bothWays(known, done.data);
      const fresh = (fs: Finding[], t: string): string => lastPrompt({ n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, mine: mine(fs), changed: t, plans: forCritic(done.files, ledgerRounds(done.data, inp.meta)) });
      const bad = await lastLook(1, text, fresh([...new Set([...doubt, ...asked])], text));
      if (bad.length > 0) {
        const before = done.data;
        await answer(bad);
        record.plan = done.data;
        const mend = bothWays(before, done.data);
        open = (await lastLook(2, mend, s === null ? fresh(bad, mend) : mendPrompt(mine(bad), mend))).map((f) => ({ ...f, id: openId(f.id) }));
      }
      record.last_look = { looks: bad.length > 0 ? 2 : 1, open };
      if (open.length > 0) {
        done = { ...done, files: renderPlans(done.data, inp.items, { ...inp.meta, open }) };
        const wrong = fileProblems(inp, done.files, gsd);
        if (wrong.length > 0) fail(`the plan does not pass the checks with what is left open written into it:\n${wrong.map((x) => `  - ${x}`).join('\n')}`);
      }
    }
    record.answers = done.data.answers;
    record.plan = done.data;
    if (prev !== null) {
      const u = usesChanged(prev, done.data);
      // a task nobody named is the same as before: held here, not hoped for
      const stray = u.changed.filter((id) => !named.has(id) && prev.plans.some((p) => p.tasks.some((t) => t.id === id)));
      if (stray.length > 0) fail(`task ${stray.join(', ')} changed, but no answer named it`);
      record.tasks = u;
      say(`  tasks: ${u.changed.length} changed${u.uses.length + u.same.length > 0 ? `, as before: ${[...u.uses, ...u.same].sort().join(', ')}` : ''}`);
    }
    record.plans = [...done.files.keys()];
    // of the files as they are saved: what was left open stands in them too
    const long = inp.ctx.size === undefined ? [] : longFiles(done.files, inp.ctx.size.most);
    record.too_long = long;
    for (const x of long) say(`  ⚠ ${x.file} has ${x.words} words, ${inp.ctx.size?.most} is the most that fits in a builder's memory beside the code: it is saved, but its build may be squeezed`);

    if (a.dry) {
      const out = `${recordFile.replace(/\.json$/, '')}-plans`;
      rmSync(out, { recursive: true, force: true });
      mkdirSync(out, { recursive: true });
      for (const [f, t] of done.files) writeFileSync(`${out}/${f}`, t);
      const rounds = inp.meta.ledger === null ? '' : renderLedgerFile(done.data, inp.meta);
      if (rounds !== '') writeFileSync(`${out}/${P}${LEDGER_SUFFIX}`, rounds);
      record.plans_dir = out;
      close('dry-run');
      say(`${open.length > 0 ? '⚠' : '✔'} dry run: ${done.files.size} plan(s) in ${out}; the repo is as it was`);
      if (open.length > 0) say(notReady(open));
      say(`  record: ${recordFile}`);
      return 0;
    }
    if (standing() !== was) fail('the plan files or the review changed while Claude worked: nothing is written over them; run it again');
    record.commit = land(inp, done.data, done.files, a, gsd);
    try {
      mkdirSync(path.dirname(keptFile(top, P)), { recursive: true });
const kept = { files: Object.fromEntries([...done.files].map(([f, t]) => [f, hashOf(t)])), basis: inp.basis, data: done.data };
      writeFileSync(keptFile(top, P), `${JSON.stringify({ schema: 1, ...kept, sum: hashOf(JSON.stringify([kept.files, kept.basis, kept.data])) })}\n`);
    } catch {
      // not kept: the next replan makes the whole plan again
    }
    const next = flowStep(top, n, a.ui);
    if (open.length > 0) {
      const left = `${done.files.size} plan(s) ${String(record.commit)}, but ${notReady(open)}`;
      close('planned-not-ready', left);
      if (a.replan) {
        err(`✖ gsdt-plan: ${left}\n  ${next.step === 'replan' ? 'next:' : `gsdt-flow-next ${n} says step=${next.step || '? '} first; then`} gsdt-plan ${n} --replan takes them up, the build waits for that (--findings lists them; --decline "${open[0]?.id}: <the owner's words>" when the owner says it may stay)\n  record: ${recordFile}\n`);
        return 3;
      }
      say(`⚠ ${left}\n  they stand in the plan; the review comes next, and the replan after it takes them up\n  record: ${recordFile}`);
      say(next.step === '' ? `  gsdt-flow-next ${n} gives no step: ${next.words}` : `  next: step=${next.step} (gsdt-flow-next ${n})`);
      return 0;
    }
    if (next.step === want) {
      const why = `the plans are written (${String(record.commit)}), but gsdt-flow-next ${n} still says step=${next.step}`;
      close('planned-but-open', why);
      err(`✖ gsdt-plan: ${why}\n  record: ${recordFile}\n`);
      return 3;
    }
    close('planned');
    say(`✔ ${done.files.size} plan(s) ${String(record.commit)}: ${[...done.files.keys()].join(', ')}`);
    say(`  record: ${recordFile}`);
    say(next.step === '' ? `  gsdt-flow-next ${n} gives no step: ${next.words}` : `  next: step=${next.step} (gsdt-flow-next ${n})`);
    return 0;
  } catch (e) {
    if (!(e instanceof Failed)) {
      close('failed', `an error in gsdt-plan: ${(e as Error).message}`);
      throw e;
    }
    close('failed', e.message);
    err(`✖ gsdt-plan: no plan for phase ${n}: ${e.message}\n  record: ${recordFile}\n`);
    return 1;
  } finally {
    over = true;
    for (const k of [...kills]) k(); // a reader that still runs after a failure
    if (startDir !== '') rmSync(startDir, { recursive: true, force: true });
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    process.off('SIGHUP', onSignal);
  }
}

export function main(argv: string[]): number | Promise<number> {
  if (argv.includes('-h') || argv.includes('--help')) {
    say(HELP.trim());
    return 0;
  }
  const r = runCli(() => plan(parse(argv)));
  // runCli catches only what a synchronous body throws
  return r instanceof Promise ? r.catch((e: unknown) => runCli(() => { throw e; })) : r;
}
