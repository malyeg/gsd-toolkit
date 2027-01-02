// gsdt-doctor — read-only health check of a repo's GSD setup (port of the bash
// bin/gsdt-doctor; the help text is the header comment of bin/gsdt-doctor, read
// at run time like the bash `usage` did).
//
// Diagnoses; every finding names the command that fixes it. `--fix` is opt-in
// and narrow: it runs only the named safe actions (dispatched by name in
// runSafe, never by evaluating fix text), shows them first, asks, and never
// commits. See bin/gsdt-doctor's header for the finding codes.
//
// Quirks kept on purpose (parity with the bash):
//  - flow_skip / flow_since compare numbers the awk way (leading number, else 0);
//  - globs (`<P>-*` dirs, `skills/*`) sort in byte order, bash sorts by locale.
// Differences (improvements): T062 reads the settings file natively (no python).
import { closeSync, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readdirSync, readSync, readlinkSync, realpathSync, rmSync, statSync, writeSync } from 'node:fs';
import { claudeOverrides, legacyInstructionIssue } from '../instruction-files.ts';
import { tmpdir } from 'node:os';
import { WIN, normalizePath, relUnder, selfArgv, spawnSyncX as spawnSync } from '../spawn.ts';
import path from 'node:path';
import {
  GSD_CORE_INSTALL,
  base as confBase,
  baseLag,
  baseref,
  baserefEnsure,
  chomp,
  claudeConfigured,
  cli,
  commandOnPath,
  confGet,
  findMain,
  git,
  gsdPkg,
  inTheWay,
  isDir,
  isExec,
  isFile,
  toolkitRepo,
  lf,
  pendingTodos,
  phaseCompletionProblem,
  phaseDir,
  phaseFileNames,
  planningStatus,
  run,
  skillDiffers,
  someOf,
  validationProblem,
  wtdir as confWtdir,
  readStdinLine,
  workflowFlag,
} from '../common.ts';
import {
  CLAUDE_MD_BIG_KIB,
  CLAUDE_MEMORY_BIG_KIB,
  CONTEXT_BIG_KIB,
  gsdStackBlockBytes,
  PLANNING_READ_FILES,
  phaseSizes,
  phaseStrays,
  planningSize,
  sizeLines,
  agentHome,
  coreGroupsFor,
  coreHideable,
  coreMissingSkills,
  coreSkillDir,
  listingSize,
  tokensFmt,
} from '../context.ts';
import { ownKinds, strayLines } from '../phase-files.ts';
import {
  compactResolve,
  GSD_GEMINI_GONE,
  REVIEWER_CHOICES,
  canonicalBlock,
  commandGuardsActive,
  modelResolve,
  ownedBlockGet,
  ownedMarkersValid,
  providerEntryBlock,
  providerGone,
  providerHookState,
  providerInstructionFile,
  providerInstructionIntegrated,
  providerInstructionMembers,
  providerKnown,
  providerResolve,
  providerSkillRoot,
  providerUiAddon,
  providerUiTip,
  providerUserHookFile,
  reviewerKnown,
  staleHooks,
  modelValidate,
} from '../provider.ts';
import { terminal, type ColorFlag, type Terminal } from '../terminal.ts';
import { doctorAll } from '../doctor-all.ts';
import { localFiles, missingIn } from '../local-files.ts';
import { roadmapAudit, unmarkedDone } from '../roadmap.ts';
import { repoHasCode, roadmapDesignPhase, roadmapFoundationPhase } from '../reserved.ts';
import { STACK_FILE, stackState, stackWhat } from '../stack.ts';
import { acceptMergedFailed } from '../accept.ts';
import { FILM_RESULT_SUFFIX, FILM_SUFFIX, filmStep } from '../film.ts';
import { PERSONAS_FILE, personasState, personasWhat } from '../personas.ts';
import {
  coreUpdateHow,
  gsdCached,
  gsdInstalled,
  gsdRefresh,
  gsdStale,
  latestCached,
  latestRefresh,
  latestStale,
  updateHow,
  updateRepo,
  versionGt,
} from '../version.ts';
import {
  uiAddonPresent,
  uiApprovalState,
  uiCheckState,
  uiDesignState,
  uiDesignWhat,
  uiGates,
  uiHasScreens,
  uiPhaseScreens,
  uiProjectScreens,
  uiPlaywrightInstalled,
  uiPlaywrightMcp,
  uiStack,
} from '../ui.ts';
import { fullRunNames } from '../full-cmd.ts';
import { fullRules } from '../full-run.ts';
import { VM_RE, shellHasBlock, zshrcShown } from '../node-switch.ts';
import { DOMAIN_DIR, SEED_FIX, SEED_MISSING, domainGate, domainOn, domainSeedNeed, domainSeeded, domainStatus } from '../domain.ts';
import { gsdVersion, installMode, readManifest, setupManifestPath } from '../version.ts';
import { codexHooksMissing } from '../hook-paths.ts';

class Quit extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

// ── output (synchronous, so it interleaves with child processes like bash) ──

function writeAll(fd: number, s: string): void {
  const b = Buffer.from(s, 'utf8');
  let off = 0;
  while (off < b.length) {
    try {
      off += writeSync(fd, b, off, b.length - off);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EAGAIN') continue;
      if ((e as NodeJS.ErrnoException).code === 'EPIPE') return;
      throw e;
    }
  }
}
const out = (s: string): void => writeAll(1, s);
const err = (s: string): void => writeAll(2, s);

/** the header comment of bin/gsdt-doctor up to its `set -uo` line, `# ` stripped (bash `usage`) */
/** win32: the package folder a command shim runs (npm's shim names <prefix>\node_modules\gsd-toolkit\…; a node launch.mjs line names src\launch.mjs), else null */
function shimPackage(shim: string): string | null {
  let text: string;
  try {
    text = readFileSync(shim, 'utf8');
  } catch {
    return null;
  }
  if (/node_modules[\\/]gsd-toolkit[\\/]/.test(text)) return path.join(path.dirname(shim), 'node_modules', 'gsd-toolkit');
  const m = /"([A-Za-z]:[^"\r\n$]*[\\/]src[\\/]launch\.mjs)"/.exec(text);
  return m ? path.dirname(path.dirname(m[1] as string)) : null;
}

export function usageText(pkg: string = gsdPkg()): string {
  let t = '';
  try {
    t = readFileSync(path.join(pkg, 'bin', 'gsdt-doctor'), 'utf8');
  } catch {
    return '';
  }
  const ls = t.split('\n');
  if (ls[ls.length - 1] === '') ls.pop();
  let o = '';
  for (let i = 1; i < ls.length; i++) {
    const l = ls[i] as string;
    if (/^set -uo/.test(l)) break;
    o += `${l.replace(/^# ?/, '')}\n`;
  }
  return o;
}

// ── small helpers ───────────────────────────────────────────────────────────

const SP = '[ \\t\\n\\r\\f\\v]';
/** T036: from here a base behind origin is a finding; fewer is everyday work, a note */
const BASE_FAR_BEHIND = 20;

/** jstr — escape a JSON string body: \ and ", ESC dropped (as the bash did), other control characters escaped */
export function jstr(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\x1b/g, '')
    .replace(/[\x00-\x1f]/g, (c) => ({ '\n': '\\n', '\t': '\\t', '\r': '\\r' })[c] ?? `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/** `for x in $list` with IFS=, : split on commas, one trailing delimiter makes no empty field */
export function splitComma(s: string): string[] {
  if (s === '') return [];
  const p = s.split(',');
  if (p[p.length - 1] === '') p.pop();
  return p;
}

/** default-IFS word splitting */
const words = (s: string): string[] => s.split(/[ \t\n]+/).filter((x) => x !== '');

const lineList = (text: string): string[] => {
  const l = text.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
};

function readFileText(f: string): string | null {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

const realOrSelf = (p: string): string => {
  try {
    return normalizePath(realpathSync.native(p));
  } catch {
    return p;
  }
};

/** bash `[ -e p ]` */
const exists = (p: string): boolean => existsSync(p);

/** kill -0 <pid> succeeded */
function alive(pid: string): boolean {
  if (!/^[0-9]+$/.test(pid)) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

/** stdout+stderr of one command, merged in order (`2>&1`), and its status */
function runMerged(cmd: string, args: string[]): { out: string; rc: number } {
  const d = mkdtempSync(path.join(tmpdir(), 'gsd-doctor-'));
  const f = path.join(d, 'out');
  const fd = openSync(f, 'w');
  try {
    const r = spawnSync(cmd, args, { stdio: ['ignore', fd, fd] });
    closeSync(fd);
    return { out: readFileSync(f, 'utf8'), rc: r.error ? 127 : (r.status ?? 1) };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

/** child with the doctor's own stdio (output order is kept: ours is synchronous) */
function runInheritSelf(name: string, args: string[], cwd?: string): number {
  const [c, a] = selfArgv(name, args);
  return runInherit(c, a, cwd);
}
function runInherit(cmd: string, args: string[], cwd?: string): number {
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd });
  return r.error ? 127 : (r.status ?? 1);
}

/** awk's `x + 0`: the leading number of a string, else 0 */
function awkNum(s: string): number {
  const m = /^[ \t\n\r\f\v]*([+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)/.exec(s);
  return m ? Number(m[1]) : 0;
}

const asInt64 = (s: string): bigint => BigInt.asIntN(64, BigInt(s));

/** pn — normalize a phase number for comparing (07 = 7, 02.1 = 2.1); null when it is none */
function pn(v: string): string | null {
  if (v === '' || /[^0-9.]/.test(v)) return null;
  if (v.includes('.')) {
    const head = v.slice(0, v.indexOf('.'));
    if (head === '') return null; // $((10#)) is an arithmetic error
    return `${asInt64(head)}.${v.slice(v.indexOf('.') + 1)}`;
  }
  return `${asInt64(v)}`;
}

// ── the doctor ──────────────────────────────────────────────────────────────

type Opts = { color?: ColorFlag; repo: string; verbose: boolean; json: boolean; fix: boolean; yes: boolean };

class Doctor {
  readonly pkg = gsdPkg();
  readonly o: Opts;
  readonly ui: Terminal;
  private pendingSection = '';
  private readonly started = Date.now();
  main = '';
  findings = 0;
  fixes: string[] = [];
  safeList: string[] = [];
  notesJson: string[] = [];
  updatesJson: string[] = [];
  jsonItems: string[] = [];
  warnItems: string[] = [];
  warnCount = 0;
  /** --json "domain": the knowledge base (knowledgeBase fills it in a repo with .planning/) */
  domainJson: { seeded: boolean; on: boolean; disputed: string[]; unfolded: string[] } = { seeded: false, on: false, disputed: [], unfolded: [] };
  pmAbs = '';
  basereFix: string[] = [];
  base = '';

  constructor(o: Opts) {
    this.o = o;
    this.ui = terminal(o.color);
  }

  // Only print section titles that actually have visible checks.
  private row(text: string, fix = ''): void {
    if (fix !== this.pendingFix) this.flushFix();
    this.pendingFix = fix;
    if (this.pendingSection) {
      out(`\n  ${this.ui.bold(this.pendingSection)}\n`);
      this.pendingSection = '';
    }
    out(`  ${text}\n`);
  }

  passed = 0;
  pass(m: string): void {
    this.passed++;
    if (this.o.verbose) this.row(`${this.ui.green(this.ui.report ? '✓' : '✔')} ${m}`);
  }
  note(m: string): void {
    if (this.o.json) this.notesJson.push(`"${jstr(m)}"`);
    else this.row(`• ${m}`);
  }
  tip(m: string): void {
    if (this.o.json || this.o.verbose) this.note(m);
  }
  update(name: string, installed: string, latest: string, cmd: string): void {
    const u = this.ui;
    if (!this.o.json) this.row(u.report
      ? `${u.yellow('↑')} ${name}  ${installed} → ${u.yellow(latest)}    ${u.cyan(cmd)}`
      : `${u.yellow('↑')} ${name} ${installed} installed, ${latest} available — update: ${cmd}`);
    this.updatesJson.push(`{"name":"${jstr(name)}","installed":"${jstr(installed)}","latest":"${jstr(latest)}","fix":"${jstr(cmd)}"}`);
  }
  // Wrap prose only. Keep suggested commands intact for copying.
  private message(text: string): string {
    const width = this.ui.width - 8;
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      if (line && line.length + 1 + word.length > width) {
        lines.push(line);
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    return [...lines, line].join('\n          ');
  }
  private issue(msg: string, fix: string, code: string, warning: boolean): void {
    const u = this.ui;
    if (u.report) {
      this.row(`${warning ? u.yellow('!') : u.red('✗')} ${u.dim(code)}  ${this.message(msg)}`, fix);
    } else {
      this.row(`${warning ? u.yellow('⚠') : u.red('✖')} ${msg} ${u.dim(`→ ${fix} [${code}]`)}`);
    }
  }
  // Print a shared fix once, below all adjacent checks that it addresses.
  private pendingFix = '';
  private flushFix(): void {
    if (!this.pendingFix) return;
    out(`          ${this.ui.dim('→')} ${this.ui.cyan(this.pendingFix)}\n`);
    this.pendingFix = '';
  }
  safe(a: string): void {
    if (!this.safeList.includes(a)) this.safeList.push(a);
  }
  fail(msg: string, fix: string, code = 'T000'): void {
    this.findings++;
    switch (code) {
      case 'T010': case 'T011': case 'T012': case 'T013': case 'T014': case 'T016': case 'T052': case 'T058': case 'T061':
        this.safe('init');
        break;
      case 'T020': case 'T029':
        this.safe('repair');
        break;
      case 'T090':
        this.safe('migrate');
        break;
      case 'T030':
        this.safe('unlock');
        break;
      case 'W027':
        this.safe('prune');
        break;
    }
    if (this.o.json) {
      this.jsonItems.push(`{"code":"${code}","message":"${jstr(msg)}","fix":"${jstr(fix)}"}`);
      return;
    }
    this.issue(msg, fix, code, false);
    if (!this.ui.report && !this.fixes.includes(fix)) this.fixes.push(fix);
  }
  /** a warning: shown in yellow with its fix, in --json "warnings"; not a finding (exit status unchanged) */
  warn(msg: string, fix: string, code: string): void {
    this.warnCount++;
    if (this.o.json) this.warnItems.push(`{"code":"${code}","message":"${jstr(msg)}","fix":"${jstr(fix)}"}`);
    else this.issue(msg, fix, code, true);
  }
  section(t: string): void {
    if (this.ui.report) {
      this.flushFix();
      this.pendingSection = t === 'repo setup' ? 'Repository setup' : t[0]!.toUpperCase() + t.slice(1);
    } else if (this.o.verbose) out(`\n${this.ui.bold(t)}\n`);
  }

  // ── the run ───────────────────────────────────────────────────────────────

  run(): number {
    const o = this.o;
    const die = (m: string): never => {
      err(`✖ ${m}\n`);
      throw new Quit(1);
    };
    if (o.fix && o.json) die("--fix and --json don't mix");
    if (o.yes && !o.fix) die('--yes only goes with --fix');
    let repoArg = o.repo;
    if (repoArg === '') {
      const r = git('.', ['rev-parse', '--show-toplevel']);
      repoArg = r.status === 0 ? chomp(r.stdout) : '';
      if (repoArg === '') die('not inside a git repository — pass --repo <path>');
    }
    const REPO = repoArg;
    const MAIN = findMain(REPO);
    if (MAIN === '') die(`not a git repository: ${REPO}`);
    const instructionProblem = legacyInstructionIssue(REPO, MAIN);
    if (instructionProblem && o.fix) die(instructionProblem.message);
    this.main = MAIN;
    const pkg = this.pkg;
    const note = this.note.bind(this);
    const tip = this.tip.bind(this);
    const pass = this.pass.bind(this);
    const fail = this.fail.bind(this);
    const section = this.section.bind(this);
    const safe = this.safe.bind(this);

    // How to (re)install THIS toolkit.
    let REINSTALL: string;
    if (exists(`${pkg}/.git`)) REINSTALL = `${pkg}/install.sh --reuse-install-config`;
    else if (isFile(`${pkg}/install.sh`)) REINSTALL = `bash ${pkg}/install.sh --version ${gsdVersion()} --reuse-install-config`;
    else if (installMode(pkg) === 'npm') REINSTALL = 'gsdt-setup';
    else REINSTALL = `curl -fsSL https://raw.githubusercontent.com/${updateRepo()}/main/install.sh | bash -s --`;

    const RAW_PROVIDERS = confGet(MAIN, 'providers');
    const RAW_LEGACY_PROVIDER = confGet(MAIN, 'provider');
    const RAW_PROVIDER = RAW_PROVIDERS !== '' ? (RAW_PROVIDERS.split(',')[0] as string) : RAW_LEGACY_PROVIDER || 'claude';
    const RAW_COMMAND = confGet(MAIN, 'agent_command');
    let PROVIDER_VALID = true;
    let DOCTOR_PROVIDER: string;
    let DOCTOR_COMMAND: string;
    const pr = providerResolve(MAIN, RAW_PROVIDER, '');
    if (pr.ok) {
      DOCTOR_PROVIDER = pr.value.provider;
      DOCTOR_COMMAND = pr.value.command;
    } else {
      PROVIDER_VALID = false;
      DOCTOR_PROVIDER = RAW_PROVIDER;
      DOCTOR_COMMAND = RAW_COMMAND || 'unknown';
    }
    const PROVIDER_AVAILABLE = commandOnPath(DOCTOR_COMMAND) !== null;
    let DOCTOR_MODEL = '';
    let MODEL_VALID = true;
    const mr = modelResolve(MAIN, DOCTOR_PROVIDER, '');
    if (mr.ok) DOCTOR_MODEL = mr.value;
    else MODEL_VALID = false;

    const curR = git(MAIN, ['branch', '--show-current']);
    const cur = curR.status === 0 ? chomp(curR.stdout) : '';
    const ui = this.ui;
    if (!o.json) {
      if (ui.report) {
        out(ui.heading('Doctor'));
        out(`  ${path.basename(MAIN)}${ui.dim(`  ·  ${cur || 'detached HEAD'}  ·  v${gsdVersion()}`)}\n`);
        if (o.verbose || o.repo) out(`  ${ui.dim(MAIN)}\n`);
      } else out(`${ui.bold('gsdt-doctor')} — ${path.basename(MAIN)}\n${MAIN}\n`);
    }

    // ── toolkit ─────────────────────────────────────────────────────────────
    section('toolkit');
    let resolved = '';
    let live = commandOnPath('gsdt-finish');
    if (live !== null) {
      for (;;) {
        let t: string;
        try {
          t = readlinkSync(live);
        } catch {
          break;
        }
        live = t.startsWith('/') ? t : `${path.dirname(live)}/${t}`;
      }
      let cand = path.resolve(path.dirname(live), '..');
      // the npm entries live in <pkg>/dist/bin/
      if (path.basename(cand) === 'dist' && path.basename(path.dirname(live)) === 'bin') cand = path.dirname(cand);
      if (isDir(path.dirname(live))) resolved = cand;
      if (WIN) {
        // Windows: PATH finds a shim (npm's gsdt-x.cmd / extensionless sh shim, next to the prefix's node_modules),
        // not a link into the package. Read the package folder out of the shim.
        const pkgOfShim = shimPackage(live);
        if (pkgOfShim !== null) resolved = pkgOfShim;
      }
    }
    if (resolved === '') fail('gsd commands are not on PATH', REINSTALL, 'T001');
    else if (realOrSelf(resolved) !== realOrSelf(pkg)) fail(`PATH commands come from ${resolved}, not this package`, REINSTALL, 'T002');
    else pass(`PATH commands resolve to ${pkg}`);
    // A Node version manager installs global packages per Node version: switching versions (nvm use, fnm use)
    // leaves the gsdt-* commands behind, and the Claude hooks (absolute paths into that folder) stop quietly.
    // For nvm + zsh, gsdt-setup --shell adds a ~/.zshrc block that warns and keeps gsdt-* working (src/node-switch.ts).
    const vmNode = process.env.GSD_SETUP_NVM || VM_RE.exec(realOrSelf(pkg))?.[1];
    if (resolved !== '' && vmNode) {
      if (shellHasBlock()) {
        tip(`installed for Node ${vmNode} only (a version manager's folder): the block in ${zshrcShown()} keeps gsdt-* working after \`nvm use\` and warns when a new default Node needs the install; the Claude hooks need Node ≥ 24 where the session starts`);
      } else {
        note(`installed for Node ${vmNode} only (a version manager's folder): after switching Node versions, install again (the curl line in the README, or gsdt-update from the old version) — until then gsdt-* is missing and the Claude hooks do nothing. nvm + zsh: gsdt-setup --shell warns you and keeps gsdt-* working`);
      }
    }

    const gsdAgent = DOCTOR_PROVIDER === 'codex' ? 'codex' : 'claude';
    const gsdRun = cli();
    if (gsdRun !== null) pass(`gsd-core ${gsdInstalled()} (${gsdRun})`);
    else fail('GSD (gsd-core) not found — gsdt-start cannot claim phases', `${GSD_CORE_INSTALL} --${gsdAgent} --global --profile=full`, 'T005');

    // T009 — gsd-core skills the toolkit runs are missing.
    for (const p of ['claude', 'codex']) {
      if (!`,${RAW_PROVIDERS || DOCTOR_PROVIDER},`.includes(`,${p},`)) continue;
      const d = agentHome(p) as string;
      const profText = readFileText(`${d}/.gsd-profile`);
      const prof = (profText === null ? '' : (profText.split('\n')[0] ?? '')).replace(/[ \t\n\r\f\v]/g, '');
      const sd = coreSkillDir(p);
      if (sd !== null) {
        const missing = coreMissingSkills(MAIN, sd).join(' ');
        if (missing === '') continue;
        const groups = coreGroupsFor(d, missing);
        const fix = groups !== '' ? `/gsd-surface enable ${groups}   (in a ${p} session; one group per call)` : `${GSD_CORE_INSTALL} --${p} --global --profile=full`;
        fail(`gsd-core for ${p} is missing skills the phase flow runs: ${missing}`, fix, 'T009');
      } else {
        if (prof === '' || `,${prof},`.includes(',full,')) continue;
        fail(`gsd-core for ${p} has the '${prof}' skill profile — the phase flow needs skills only 'full' has`, `${GSD_CORE_INSTALL} --${p} --global --profile=full`, 'T009');
      }
    }

    // GSD hooks that run a file that is gone.
    const staleOut = chomp(staleHooks(MAIN));
    if (staleOut === '') {
      pass('no GSD hook runs a missing file');
    } else {
      const all = staleOut.split('\n').map((l) => l.split('\t'));
      const files: string[] = [];
      for (const r of all) if (!files.includes(r[0] ?? '')) files.push(r[0] ?? '');
      for (const f of files) {
        const rows = all.filter((r) => (r[0] ?? '') === f);
        const n = new Set(rows.map((r) => r[3] ?? '')).size;
        const f6: string[] = [];
        for (const r of rows) if (!f6.includes(r[5] ?? '')) f6.push(r[5] ?? '');
        const gone = f6.slice(0, 2).join(',').replace(/,/g, ', ');
        const why = rows.some((r) => /\/node$/.test(r[5] ?? '')) ? ' (a Node upgrade moved it; the old GSD saved the exact node path)' : '';
        let fix: string;
        if (rows.some((r) => r[2] === 'toolkit')) {
          fix = REINSTALL;
        } else {
          let agent = 'claude';
          if (f === providerUserHookFile('codex')) agent = 'codex';
          if (f.startsWith(`${MAIN}/.codex/`)) agent = 'codex';
          const scope = rows.some((r) => r[1] === 'project') ? 'local' : 'global';
          fix = `${GSD_CORE_INSTALL} --${agent} --${scope}`;
          if (rows.some((r) => r[4] === 'statusLine')) fix += ' --force-statusline';
        }
        fail(`${n} GSD hook(s) in ${f} run a missing file: ${gone}${why} — they fail silently`, fix, 'T008');
      }
    }

    // A newer toolkit release on GitHub? A note, never a finding.
    const noUpdateCheck = (process.env.GSD_NO_UPDATE_CHECK ?? '') !== '';
    if (!noUpdateCheck) {
      if (latestStale()) latestRefresh();
      const tkNew = latestCached();
      const tkCur = gsdVersion();
      if (tkNew !== '' && versionGt(tkNew, tkCur)) this.update('gsd-toolkit', tkCur, tkNew, updateHow());
      else if (tkNew !== '') pass(`gsd-toolkit ${tkCur} (latest release: ${tkNew})`);
      else tip(`gsd-toolkit ${tkCur} (latest release unknown — GitHub not reachable)`);
    }

    // GSD itself: a newer release on npm?
    const have = gsdInstalled();
    if (!noUpdateCheck && have !== '' && commandOnPath('npm') !== null) {
      if (gsdStale()) gsdRefresh();
      const want = gsdCached();
      if (want === '') tip(`gsd-core ${have} installed (npm not reachable — latest unknown)`);
      else if (have === want) pass(`gsd-core ${have} is the latest on npm`);
      else if (versionGt(want, have)) this.update('gsd-core', have, want, `${coreUpdateHow(gsdAgent)} (then re-check gsdt-list/gsdt-planning-repair)`);
      else tip(`gsd-core ${have} installed, ahead of npm latest (${want})`);
    }

    // Notes about the toolkit checkout.
    if (exists(`${pkg}/.git`)) {
      tip(`toolkit runs from a git checkout (${pkg}), not a release — install the release: ${pkg}/install.sh --reuse-install-config`);
    }
    if (chomp(git(pkg, ['status', '--porcelain']).stdout) !== '') tip(`toolkit has uncommitted changes (${pkg})`);
    if (git(pkg, ['rev-parse', '--abbrev-ref', '@{u}']).status === 0) {
      const r = git(pkg, ['rev-list', '--count', '@{u}..HEAD']);
      const ahead = r.status === 0 ? chomp(r.stdout) : '0';
      if (/^[0-9]+$/.test(ahead) && Number(ahead) > 0) tip(`toolkit has ${ahead} unpushed commit(s) — git push them`);
    }

    // ── is this even a GSD repo? ────────────────────────────────────────────
    const TOOLKIT_MAIN = findMain(pkg);
    let IS_GSD_REPO: boolean;
    if (isFile(`${pkg}/install.sh`) && isDir(`${pkg}/shims`) && MAIN === TOOLKIT_MAIN) {
      section('repo setup');
      tip('this is the gsd-toolkit toolkit itself, not a GSD project — setup checks skipped');
      IS_GSD_REPO = false;
    } else if (
      isDir(`${MAIN}/.planning`) ||
      toolkitRepo(MAIN) ||
      isFile(`${MAIN}/scripts/gsdt-finish-worktree-feature.sh`) ||
      isFile(`${MAIN}/scripts/gsd-finish-worktree-feature.sh`)
    ) {
      IS_GSD_REPO = true;
    } else {
      section('repo setup');
      note('no .planning/, no .gsd.conf, no gsd shims — this repo does not use GSD');
      note(`set it up with:  cd ${MAIN} && gsdt-init`);
      IS_GSD_REPO = false;
    }

    let configuredList = '';
    let UI_GATES: string = 'warn';
    let HERE = MAIN;

    // ── repo setup (fixed by re-running gsdt-init) ──────────────────────────
    if (IS_GSD_REPO) {
      section('repo setup');
      const reviewProvider = confGet(MAIN, 'review_provider');
      if (providerGone(reviewProvider)) {
        fail(`review_provider = gemini: ${GSD_GEMINI_GONE}`, `set review_provider to ${REVIEWER_CHOICES} in .gsd.conf (agy = Gemini models)`, 'T060');
      } else if (reviewProvider !== '' && !reviewerKnown(reviewProvider)) {
        fail(`invalid review_provider '${reviewProvider}'`, `set review_provider to ${REVIEWER_CHOICES} in .gsd.conf`, 'T060');
      }

      // T061 — Gemini setup an older release wrote.
      let geminiLeft = '';
      if (`,${RAW_PROVIDERS},${RAW_LEGACY_PROVIDER},`.includes(',gemini,')) geminiLeft += ' providers';
      if (confGet(MAIN, 'gemini_command') + confGet(MAIN, 'gemini_model') !== '') geminiLeft += ' gemini_*-keys';
      let isLink = false;
      try {
        isLink = lstatSync(`${MAIN}/GEMINI.md`).isSymbolicLink();
      } catch {
        isLink = false;
      }
      if (!isLink && chomp(ownedBlockGet(`${MAIN}/GEMINI.md`, 'provider')) !== '') geminiLeft += ' GEMINI.md';
      const gset = readFileText(`${MAIN}/.gemini/settings.json`);
      if (gset !== null && lineList(gset).some((l) => new RegExp(`"command"${SP}*:${SP}*"[^"]*gsdt?-worktree-guard`).test(l))) {
        geminiLeft += ' .gemini/settings.json';
      }
      if (geminiLeft !== '') fail(`Gemini setup from an older gsd-toolkit:${geminiLeft} — ${GSD_GEMINI_GONE}`, 'gsdt-init --no-launch', 'T061');

      if (!MODEL_VALID) {
        fail(`invalid model configuration for ${DOCTOR_PROVIDER}`, `check ${DOCTOR_PROVIDER}_model in .gsd.conf and GSD model environment overrides`, 'T059');
      } else {
        pass(`session model: ${DOCTOR_MODEL || 'CLI default'} (model availability is checked by the provider CLI)`);
      }
      if (!PROVIDER_VALID) {
        if (!`,${RAW_PROVIDERS},${RAW_LEGACY_PROVIDER},`.includes(',gemini,')) {
          fail(`invalid provider configuration: '${RAW_PROVIDER}'`, 'edit .gsd.conf: providers = claude|codex|custom', 'T050');
        }
      } else {
        pass(`provider: ${DOCTOR_PROVIDER} (command: ${DOCTOR_COMMAND})`);
        if (PROVIDER_AVAILABLE) pass('provider executable is available');
        else fail(`provider executable '${DOCTOR_COMMAND}' is unavailable (print-only still works)`, `install ${DOCTOR_COMMAND} or set ${DOCTOR_PROVIDER}_command in .gsd.conf`, 'T051');
        const instruction = providerInstructionFile(DOCTOR_PROVIDER);
        if (providerInstructionIntegrated(MAIN, DOCTOR_PROVIDER)) pass(`${instruction} points to canonical .gsd/INSTRUCTIONS.md`);
        else fail(`${instruction} integration is missing, malformed or legacy`, 'gsdt-init --no-launch', 'T052');
        const hookstate = providerHookState(MAIN, DOCTOR_PROVIDER);
        if (hookstate === 'unsupported') tip(`${DOCTOR_PROVIDER} native hook unsupported; command-level guard is the enforcement path`);
        else if (hookstate === 'present') pass(`${DOCTOR_PROVIDER} native guard hook present (defense in depth)`);
        else note(`${DOCTOR_PROVIDER} native hook ${hookstate} — inspect provider settings, then gsdt-init --no-launch`);
        if (commandGuardsActive(pkg)) pass('mandatory command-level guards are active');
        else fail('mandatory command-level guard route is incomplete', REINSTALL, 'T053');
      }

      const configured = `,${RAW_PROVIDERS || RAW_LEGACY_PROVIDER || DOCTOR_PROVIDER},`;
      configuredList = configured.replace(/^,/, '').replace(/,$/, '');
      if (RAW_LEGACY_PROVIDER !== '') {
        if (RAW_PROVIDERS !== '' && RAW_LEGACY_PROVIDER !== (RAW_PROVIDERS.split(',')[0] as string)) {
          fail(
            `legacy provider '${RAW_LEGACY_PROVIDER}' conflicts with providers default '${RAW_PROVIDERS.split(',')[0]}' and is ignored`,
            `gsdt-init --providers ${configuredList} --no-launch`,
            'T056',
          );
        } else {
          tip(`legacy 'provider' key is supported but redundant — gsdt-init --providers ${configuredList} --no-launch migrates it`);
        }
      }
      // T094 (a warning): the set reviewer is one of the agents that build, so it may review its own
      // work. Not set is fine: reviewerFor (src/provider.ts) then takes the other agent.
      if (reviewProvider !== '' && splitComma(configuredList).includes(reviewProvider)) {
        this.warn(
          `review_provider = ${reviewProvider} is also a builder in providers (${configuredList}): a ${reviewProvider} session's work is reviewed by ${reviewProvider}`,
          `set review_provider in .gsd.conf to an agent that does not build, or remove the key (then the reviewer is the other agent than the session's)`,
          'T094',
        );
      }
      // T059 (a warning): the model a fresh Codex helper is started with (gsdt-rules helper) is not one
      // model id. gsdt-rules helper then leaves it out and the helper runs on the session's model.
      const helperModel = confGet(MAIN, 'codex_helper_model');
      if (helperModel !== '' && helperModel !== 'default' && modelValidate('codex', helperModel) !== null) {
        this.warn(
          `codex_helper_model in .gsd.conf is not one model id (${helperModel}): gsdt-rules helper leaves it out`,
          `set codex_helper_model to one model id, or remove the key (then a helper runs on the session's model)`,
          'T059',
        );
      }
      // T059 (a warning): the model `execute` gets in a fresh Codex session (src/flow-fresh.ts) is not
      // one model id. gsdt-start then switches no model.
      const execModel = confGet(MAIN, 'codex_exec_model');
      if (execModel !== '' && execModel !== 'default' && modelValidate('codex', execModel) !== null) {
        this.warn(
          `codex_exec_model in .gsd.conf is not one model id (${execModel}): gsdt-start switches no model before execute`,
          `set codex_exec_model to one model id, or remove the key (then execute runs on the session's model)`,
          'T059',
        );
      }
      // T063 (a warning): every builder on Fable, twice Opus's price for each token. Opus is only a tip: in the one big phase
      // counted, Sonnet cost about the same for each task (docs/plan-big-phases.md). gsd-core says which model it is, with its
      // profiles, overrides and the user's own defaults; "inherit" is the session's model.
      if (claudeConfigured(MAIN) && isFile(`${MAIN}/.planning/config.json`)) {
        const gsd = cli();
        const r = gsd === null ? null : run(gsd, ['query', 'resolve-model', 'gsd-executor', '--raw'], { cwd: MAIN });
        const said = r !== null && r.status === 0 ? chomp(r.stdout).trim() : '';
        const model = said === 'inherit' && DOCTOR_PROVIDER === 'claude' ? DOCTOR_MODEL : said;
        const runs = `every builder runs on ${model}${said === 'inherit' ? " (the session's model)" : ''}`;
        if (/^(claude-)?fable(-[-\w.]+)?(\[1m\])?$/.test(model)) {
          this.warn(
            `${runs}: each token costs twice as much as on Opus, and nobody has compared if the builds are better`,
            'in .planning/config.json give gsd-executor another model in model_overrides; one harder plan can ask for more with agent_hint',
            'T063',
          );
        } else if (/^(claude-)?opus(-[-\w.]+)?(\[1m\])?$/.test(model)) {
          tip(`${runs}. That a Sonnet builder is cheaper is not proven on a big phase: it may write more. Compare a few plans first`);
        }
      }
      // T099 (a warning): the flow then plans with gsd-core (flowPlanner, src/common.ts)
      const planner = confGet(MAIN, 'planner');
      if (planner !== '' && planner !== 'gsd' && planner !== 'gsdt') {
        this.warn(`planner in .gsd.conf is not gsd or gsdt (${planner}): the flow plans with gsd-core`, 'set planner to gsdt (gsdt-plan) or gsd, or remove the key', 'T099');
      }
      const builder = confGet(MAIN, 'builder');
      if (builder !== '' && builder !== 'gsd' && builder !== 'gsdt') {
        this.warn(`builder in .gsd.conf is not gsd or gsdt (${builder}): gsd-core's builder builds`, 'set builder to gsd, or remove the key', 'T099');
      }
      for (const cp of splitComma(configuredList)) {
        if (providerGone(cp)) continue; // T061
        if (!providerKnown(cp)) {
          fail(`unknown configured provider '${cp}'`, 'edit .gsd.conf providers', 'T050');
          continue;
        }
        const res = providerResolve(MAIN, cp, '');
        if (res.ok) {
          if (commandOnPath(res.value.command) !== null) pass(`configured provider ${cp} is available as ${res.value.command}`);
          else fail(`configured provider ${cp} executable '${res.value.command}' is unavailable`, `install it, set ${cp}_command, or use print-only`, 'T057');
        } else if (!`,${configuredList},`.includes(',gemini,')) {
          fail(`configured provider ${cp} command is invalid`, `check ${cp}_command in .gsd.conf`, 'T050');
        }
        // Skills: installed, and the same as this toolkit's.
        const skillroot = providerSkillRoot(cp) ?? '';
        if (skillroot === '') {
          tip(`${cp} has no installable native skill format; it runs gsdt-rules, follows .gsd/INSTRUCTIONS.md and gsdt-flow-next`);
        } else if (!isFile(`${skillroot}/gsdt-flow/SKILL.md`)) {
          note(`${cp} skills not installed — ${REINSTALL} --agent ${cp}`);
        } else {
          let staleSkills = '';
          let names: string[] = [];
          try {
            names = readdirSync(`${pkg}/skills`).filter((n) => !n.startsWith('.') && isDir(`${pkg}/skills/${n}`)).sort();
          } catch {
            names = [];
          }
          for (const sn of names) if (skillDiffers(`${pkg}/skills/${sn}/`, `${skillroot}/${sn}`)) staleSkills += ` ${sn}`;
          if (staleSkills !== '') fail(`${cp} skills differ from this toolkit (${gsdVersion()}):${staleSkills}`, `${REINSTALL} --agent ${cp}`, 'T007');
          else pass(`${cp} skills installed and current (${skillroot})`);
        }
        const configuredFile = providerInstructionFile(cp);
        if (!providerInstructionIntegrated(MAIN, cp)) fail(`${cp} instruction adapter is missing or malformed in ${configuredFile}`, 'gsdt-init --no-launch', 'T058');
      }
      if (configured.includes(',claude,')) {
        for (const rel of claudeOverrides(MAIN)) {
          this.warn(`${rel} can prevent Claude from loading AGENTS.md`, 'check /memory in Claude Code and enable both project instruction files if needed', 'T096');
        }
      }
      for (const f of ['CLAUDE.md', 'AGENTS.md']) {
        if (!ownedMarkersValid(`${MAIN}/${f}`, 'provider')) fail(`mixed/malformed GSD instruction blocks in ${f}`, 'repair the owned marker pair, then gsdt-init --no-launch', 'T055');
        for (const p of providerInstructionMembers(`${MAIN}/${f}`).flatMap(splitComma)) {
          if (!configured.includes(`,${p},`)) {
            fail(`stale ${p} provider block in ${f}`, 'remove only the stale provider\'s owned entrypoint, preserving shared providers and user content', 'T054');
          }
        }
      }

      // T016 — the generated instruction text is older than this toolkit.
      let staleDocs = '';
      const canonNow = chomp(ownedBlockGet(`${MAIN}/.gsd/INSTRUCTIONS.md`, 'canonical'));
      const defProv = configuredList.split(',')[0] as string;
      if (canonNow !== '' && ownedMarkersValid(`${MAIN}/.gsd/INSTRUCTIONS.md`, 'canonical')) {
        if (canonNow !== chomp(canonicalBlock(configuredList, defProv, confBase(MAIN), confWtdir(MAIN)))) staleDocs = ' .gsd/INSTRUCTIONS.md';
      }
      const members = splitComma(configuredList).filter(providerKnown).join(',');
      const entry = chomp(ownedBlockGet(`${MAIN}/AGENTS.md`, 'provider'));
      if (members && entry && ownedMarkersValid(`${MAIN}/AGENTS.md`, 'provider') && entry !== chomp(providerEntryBlock(members))) {
        staleDocs += ' AGENTS.md';
      }
      // T062 — Claude sessions get the toolkit's rules from `gsdt-rules`.
      if (configured.includes(',claude,') && canonNow !== '') {
        const rulesBin = commandOnPath('gsdt-rules');
        const rulesHook = providerUserHookFile('claude') as string;
        if (rulesBin === null) {
          fail('gsdt-rules is not on PATH — Claude sessions get no toolkit rules', REINSTALL, 'T062');
        } else if (!rulesHookPresent(rulesHook)) {
          const man = readFileText(`${path.dirname(rulesBin)}/.gsd-install-manifest`);
          if (man !== null && lineList(man).includes('user_hook\toff')) {
            tip('Claude sessions do not load gsdt-rules (installed with --no-user-hook); they follow the entry line in AGENTS.md');
          } else {
            fail(`no Claude SessionStart hook runs gsdt-rules in ${rulesHook} — sessions miss the toolkit rules`, REINSTALL, 'T062');
          }
        } else {
          pass('Claude sessions load the toolkit rules (gsdt-rules SessionStart hook)');
        }
      }
      // Codex sessions get the same user hooks from ~/.codex/hooks.json (gsdt-setup --agent codex): a note
      // only, never a finding — the AGENTS.md line still gives the rules. Whether the user approved the
      // hooks in Codex (/hooks) is not read: the note names it.
      if (configured.includes(',codex,') && canonNow !== '') {
        const codexHooks = providerUserHookFile('codex') as string;
        const missing = codexHooksMissing(codexHooks);
        if (missing.length === 0) {
          pass(`Codex sessions load the toolkit hooks (${codexHooks}; Codex runs them once approved with /hooks)`);
        } else if ((readManifest(setupManifestPath()).user_hook ?? '') === 'off') {
          tip('Codex sessions get no toolkit hooks (installed with --no-user-hook); they follow the entry line in AGENTS.md');
        } else {
          tip(`no toolkit hooks in ${codexHooks} (${missing.join(', ')}) — Codex sessions do not load gsdt-rules, and a typed $gsd-new-project is not refused; fix: ${REINSTALL} --agent codex, then type /hooks in Codex to approve them`);
        }
      }
      if (staleDocs !== '') {
        fail(`GSD instructions are older than this toolkit (${gsdVersion()}):${staleDocs} — agents follow the old rules`, 'gsdt-init --no-launch', 'T016');
      } else if (canonNow !== '') {
        pass(`GSD instructions match this toolkit (${gsdVersion()})`);
      }

      if (isFile(`${MAIN}/.gsd.conf`)) pass(`.gsd.conf (base ${confBase(MAIN)}, worktrees ${confWtdir(MAIN)})`);
      else tip(`no .gsd.conf — settings are auto-detected (base ${confBase(MAIN)})`);

      // .gsd.conf: a misspelled key is silently ignored, so name it.
      if (isFile(`${MAIN}/.gsd.conf`)) this.checkConf(MAIN);

      // The base branch every claim and finish works against.
      const BASE = confBase(MAIN);
      this.base = BASE;
      if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${BASE}`]).status === 0) {
        // fine
      } else if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/remotes/origin/${BASE}`]).status === 0) {
        fail(`base branch '${BASE}' exists only on origin`, `git branch --track ${BASE} origin/${BASE}`, 'T015');
        safe('track');
      } else {
        fail(`base branch '${BASE}' does not exist — claims and finishes have nothing to work on`, 'create it, or set base = <branch> in .gsd.conf', 'T015');
      }
      if (git(MAIN, ['remote', 'get-url', 'origin']).status !== 0) {
        tip("no 'origin' remote — claims and finishes stay local (fine on one machine; parallel sessions elsewhere won't see them)");
      }

      // The pre-merge gate.
      const pm = confGet(MAIN, 'premerge');
      if (pm !== 'none') {
        const pmRel = pm || 'scripts/gsdt-premerge-check.sh';
        const pmAbs = pmRel.startsWith('/') || (WIN && path.isAbsolute(pmRel)) ? pmRel : `${MAIN}/${pmRel}`;
        if (!WIN && exists(pmAbs) && !isExec(pmAbs)) { // no exec bit on Windows: the script runs as `sh <script>`
          fail(`pre-merge script ${pmRel} is not executable — gsdt-finish will refuse`, `chmod +x ${pmRel} (and commit it)`, 'T019');
          safe('chmod');
          this.pmAbs = pmAbs;
        } else if (pm !== '' && !exists(pmAbs)) {
          fail(`premerge = ${pm}, but that file does not exist — gsdt-finish will refuse`, 'fix premerge in .gsd.conf (or premerge = none)', 'T019');
        } else if (isExec(pmAbs)) {
          pass(`pre-merge gate: ${pmRel}`);
        }
      }

      // Which full test runs are counted (src/full-run.ts).
      if (claudeConfigured(MAIN)) {
        note(`full test runs counted: ${confGet(MAIN, 'full_run_limit') === 'off' ? 'none (full_run_limit = off)' : fullRunNames(MAIN, fullRules(MAIN)).join(', ') || 'none found, name them with full_run in .gsd.conf'}`);
      }

      // The 0.10.0 rename.
      const mig = spawnSync(...selfArgv('migrate', ['--check', '--repo', MAIN], pkg), { stdio: 'ignore' });
      if (!mig.error && mig.status === 0) pass('uses the gsdt-* command names');
      else fail('this repo still uses the old gsd-* command names (before 0.10.0) — gsdt-start and gsdt-finish refuse', 'gsdt-migrate --apply', 'T090');

      // shims
      let drift = 0;
      let missing = 0;
      for (const rel of shimFiles(`${pkg}/shims`)) {
        const dest = `${MAIN}/${rel}`;
        if (!isFile(dest)) missing++;
        else {
          let same = false;
          try {
            same = lf(readFileSync(`${pkg}/shims/${rel}`, 'latin1')) === lf(readFileSync(dest, 'latin1')); // a CRLF checkout is not drift
          } catch {
            same = false;
          }
          if (!same) drift++;
        }
      }
      if (missing > 0 || drift > 0) fail(`shims: ${missing} missing, ${drift} out of date`, 'gsdt-init', 'T010');
      else pass('shims present and current');

      // merge-safety items
      const ps = planningStatus(MAIN);
      if (ps.missing.includes('attributes')) {
        if (ps.attrsState === 'union') fail('.gitattributes still on merge=union (keeps BOTH sides)', 'gsdt-init', 'T011');
        else fail('.gitattributes missing the .planning merge rules', 'gsdt-init', 'T012');
      } else {
        pass('.gitattributes: merge=gsd-planning on ROADMAP.md + STATE.md');
      }
      if (ps.missing.includes('driver')) fail('merge driver not registered (per-clone; git config is not versioned)', 'gsdt-init', 'T013');
      else pass('merge driver registered in git config');
      if (ps.missing.includes('hook')) fail("no post-merge hook — a plain 'git pull' is unguarded", 'gsdt-init', 'T014');
      else pass('post-merge hook reconciles .planning after a plain git pull');
      if (isDir(`${MAIN}/.husky`)) {
        const hp = chomp(git(MAIN, ['config', '--get', 'core.hooksPath']).stdout);
        if (!hp.includes('.husky')) {
          note('.husky/ exists but core.hooksPath does not point into it — git will not run .husky/post-merge until husky is installed (npm install)');
        }
      }
    }

    // ── planning state (fixed by gsdt-planning-repair) ───────────────────────
    if (IS_GSD_REPO) {
      section('planning state');
      let wsNonEmpty = false;
      try {
        wsNonEmpty = readdirSync(`${MAIN}/.planning/workstreams`).length > 0;
      } catch {
        wsNonEmpty = false;
      }
      if (!isDir(`${MAIN}/.planning`)) {
        tip('no .planning/ — this repo has no GSD planning state yet');
      } else if (isDir(`${MAIN}/.planning/workstreams`) && wsNonEmpty) {
        fail(
          'gsd-core workstreams in use (.planning/workstreams/) — this toolkit only reads the top-level .planning/ and is not workstream-aware',
          '/gsd-workstreams complete <name>, or drive those phases without gsdt-start',
          'T024',
        );
      } else if (commandOnPath('gsdt-planning-repair') === null) {
        fail('gsdt-planning-repair not on PATH — cannot check .planning', REINSTALL, 'T004');
      } else {
        const rr = runMerged('gsdt-planning-repair', ['--repo', MAIN, '--check']);
        const text = chomp(rr.out);
        const ls = text.split('\n');
        switch (rr.rc) {
          case 0:
            pass('.planning is coherent');
            // T029: a counter the files no longer agree with (a phase count, a percent) is wrong for everyone
            // who reads it: a finding, its fix the repair (safe). Notes that change nothing stay notes.
            if (ls.some((l) => l.startsWith('• a repair would update:'))) {
              fail('.planning counters are out of date (a repair recomputes them from the phase folders)', 'gsdt-planning-repair', 'T029');
              if (!o.json) for (const l of ls) if (l.startsWith('  - ')) out(`      · ${l.slice(4)}\n`);
            } else if (!o.json) {
              for (const l of ls) if (l.startsWith('  - ')) this.row(`• ${l.slice(4)}`);
            }
            break;
          case 1:
            fail('.planning contradicts itself (union-merge damage)', 'gsdt-planning-repair', 'T020');
            if (!o.json) for (const l of ls) if (l.startsWith('  • ')) out(`      ·${l.slice(3)}\n`);
            break;
          default:
            tip('.planning has no ROADMAP.md — nothing to check');
        }
      }

      // Todos waiting in .planning/todos/pending: notes no one reads again are lost work.
      const todos = pendingTodos(MAIN);
      if (todos.files > 0) {
        const boxes = todos.boxes > 0 ? `, ${todos.boxes} open checkbox${todos.boxes === 1 ? '' : 'es'}` : '';
        note(`${todos.files} todo${todos.files === 1 ? '' : 's'} waiting in .planning/todos/pending${boxes} — review them (/gsd-capture --list); a phase-sized one → /gsd-capture --backlog, then /gsd-review-backlog`);
      }

      // Phase-checkbox bookkeeping — scoped to the checkout you are standing in.
      const topR = git(REPO, ['rev-parse', '--show-toplevel']);
      HERE = topR.status === 0 && chomp(topR.stdout) !== '' ? chomp(topR.stdout) : MAIN;
      if (!isFile(`${HERE}/.planning/ROADMAP.md`)) HERE = MAIN;
      const ROADMAP = `${HERE}/.planning/ROADMAP.md`;
      let BR = '';
      let EDIT = 'edit .planning/ROADMAP.md';
      if (HERE !== MAIN) {
        const b = git(HERE, ['branch', '--show-current']);
        BR = b.status === 0 ? chomp(b.stdout) : '';
        if (BR === '') BR = path.basename(HERE);
        EDIT = `edit .planning/ROADMAP.md in ${path.basename(HERE)}`;
      }

      // Two headings with one phase number.
      if (isFile(ROADMAP)) {
        const seen = new Map<string, number>();
        for (const l of lineList(readFileText(ROADMAP) ?? '')) {
          const m = /^#{2,4} Phase ([0-9]+(\.[0-9]+)?):.*/.exec(l);
          if (!m) continue;
          const parts = (m[1] as string).split('.');
          let n = `${asInt64(parts[0] as string)}`;
          if (parts.length > 1) n += `.${asInt64(parts[1] as string)}`;
          seen.set(n, (seen.get(n) ?? 0) + 1);
        }
        const dups = [...seen].filter(([, c]) => c > 1).map(([n]) => n).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        if (dups.length > 0) fail(`ROADMAP has more than one heading for phase(s): ${dups.join(' ')}`, `${EDIT} (one '### Phase N:' heading per number)`, 'T025');
      }
      // T026 — gsd-core's opt-in bracket phase ids.
      const cj = readFileText(`${HERE}/.planning/config.json`);
      if (cj !== null && lineList(cj).some((l) => new RegExp(`"phase_id_convention"${SP}*:${SP}*"bracket"`).test(l))) {
        fail('phase_id_convention is "bracket" in .planning/config.json — gsd-toolkit reads numbered phases only', 'set phase_id_convention to null in .planning/config.json', 'T026');
      }

      if (isFile(ROADMAP)) {
        const audit = chomp(roadmapAudit(ROADMAP));
        if (BR !== '') tip(`roadmap checked on '${BR}' (this worktree's own copy, not ${confBase(MAIN)}'s)`);
        if (audit === '') {
          pass('roadmap: every phase has its rows and ticks its own checkbox');
        } else {
          for (const line of audit.split('\n')) {
            const i = line.indexOf('|');
            const kind = i < 0 ? line : line.slice(0, i);
            const rest = i < 0 ? '' : line.slice(i + 1);
            const j = rest.indexOf('|');
            const a = j < 0 ? rest : rest.slice(0, j);
            const b = j < 0 ? '' : rest.slice(j + 1);
            if (kind === '') continue;
            if (kind === 'TICK') fail(`completing Phase ${a} would tick the wrong row: ${b}`, EDIT, 'T021');
            else if (kind === 'NOROW') fail(`Phase ${a} has no checklist row — completing it ticks nothing, silently`, EDIT, 'T022');
            else if (kind === 'NOPROG') fail(`Phase ${a} is missing from the Progress table`, EDIT, 'T023');
          }
          if (/^TICK\|/m.test(audit)) note("cross-references in a checklist row must read 'phase-13', never 'Phase 13'");
          if (BR !== '') note(`these may all clear with:  git merge ${confBase(MAIN)}`);
        }
        // T027 — merged with every plan run, but never marked complete (main checkout only: a worktree's copy is in flight)
        if (HERE === MAIN) {
          const pdir = `${MAIN}/.planning/phases`;
          let dirs: string[] = [];
          try {
            dirs = readdirSync(pdir).filter((d) => !d.startsWith('.') && isDir(`${pdir}/${d}`));
          } catch {
            // no phases folder
          }
          const refs = git(MAIN, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/']);
          const branches = refs.status === 0 ? lineList(refs.stdout) : [];
          const plansOf = (d: string): string[] => {
            try {
              return phaseFileNames(`${pdir}/${d}`);
            } catch {
              return [];
            }
          };
          // one line for all of them: a reminder to verify, not a broken setup
          const undone = unmarkedDone(readFileText(ROADMAP) ?? '', dirs, plansOf, branches);
          const recovery = undone.map(n => {
            const issue = phaseCompletionProblem(MAIN, phaseDir(MAIN, `phase-${n}-merged`));
            if (!issue) return null;
            const note = issue.note.replace(/\s+/g, ' ');
            const action = issue.run ? ` Run gsdt-start -p ${n}, then ${issue.run} in the phase worktree.` : '';
            return `Phase ${n} — ${note}${action}`;
          });
          if (recovery.some(Boolean)) {
            const fixes = recovery.map((fix, i) => fix ?? `Run /gsd-verify-work ${undone[i]} after its open checks are done.`);
            this.warn(`Merged phases with incomplete verification (${undone.join(', ')})`, fixes.join(' '), 'T027');
          } else if (undone.length === 1) {
            this.warn(
              `Phase ${undone[0]} is merged and every plan ran, but its ROADMAP checklist row is not ticked — never marked complete`,
              `/gsd-verify-work ${undone[0]} once its open checks are done (gsd-core ticks it only when verification passed), or tick it by hand`,
              'T027',
            );
          } else if (undone.length > 1) {
            this.warn(
              `Phases ${undone.join(', ')} are merged and every plan ran, but their ROADMAP checklist rows are not ticked — never marked complete`,
              `/gsd-verify-work <N> for each, once its open checks are done (gsd-core ticks it only when verification passed), or tick them by hand`,
              'T027',
            );
          }
        }
      }

      // ── UI gates ──────────────────────────────────────────────────────────
      UI_GATES = uiGates(HERE);
      // T080 — the design system: for a project with screens, wider than "a phase has screens"
      // (ui_gates set, a UI framework in the code). The rest of this section needs a phase with screens.
      const screensWhy = UI_GATES !== 'off' ? uiProjectScreens(HERE) : '';
      if (screensWhy !== '') {
        section(`UI (ui_gates = ${UI_GATES})`);
        const ds = uiDesignState(HERE);
        if (ds === 'ok') pass('design system: .planning/design/DESIGN.md');
        else {
          const msg = ds === 'missing'
            ? `this project has screens (${screensWhy}) but no design system: .planning/design/DESIGN.md is missing — each phase invents its own styles`
            : `this project has screens (${screensWhy}) but its design system is not ready: .planning/design/DESIGN.md is ${uiDesignWhat(ds)} — each phase invents its own styles`;
          let fix: string;
          if (HERE === MAIN) {
            // a roadmap that already has the phase (gsdt-init reserves it): start that one, never a second
            const onRoadmap = roadmapDesignPhase(readFileText(`${HERE}/.planning/ROADMAP.md`) ?? '');
            const how = 'the user picks one of three built style options, or style: existing <where> for the look the screens already have; no screens after all: ui_gates = off in .gsd.conf)';
            fix = onRoadmap !== ''
              ? `gsdt-start -p ${onRoadmap} (the roadmap's "Design system" phase: ${how}`
              : `gsdt-start -n "Design system" (a phase of its own: ${how}`;
          } else {
            const pm = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(BR);
            fix = `${pm ? `gsdt-flow-next ${pm[1]}` : 'gsdt-ui design'} (its design-system step: three style options, then fill DESIGN.md)`;
          }
          if (UI_GATES === 'strict') fail(msg, fix, 'T080');
          else this.warn(msg, fix, 'T080');
        }
      }
      if (UI_GATES !== 'off' && uiHasScreens(HERE)) {
        if (uiPlaywrightInstalled(HERE) === null) {
          tip('no Playwright for gsdt-ui check (looked in the project and the global npm folder) — once per machine: npm i -g playwright && npx playwright install chromium');
        }
        if (commandOnPath('node') === null) note('no node on PATH — gsdt-ui check needs it');
        const uiStackWords = ` ${uiStack(HERE)} `;
        const addons = ['impeccable'];
        if (uiStackWords.includes(' tailwind ') || uiStackWords.includes(' shadcn ')) addons.push('shadcn-mcp');
        for (const addon of addons) {
          if (uiAddonPresent(HERE, addon)) continue;
          for (const p of splitComma(configuredList || 'claude')) {
            const hint = providerUiAddon(p, addon);
            if (hint !== null) tip(`optional for ${p} — ${hint}`);
          }
        }
        // Deep verify (gsd-core): an agent clicks through the new screens before
        // /gsd-verify-work asks the user to try them. gsdt-start turns it on when unset.
        if (workflowFlag(HERE, 'deep_verify') !== 'true') {
          note('deep verify is off (workflow.deep_verify in .planning/config.json) — nobody clicks through new screens before you are asked to try them; set it to true');
        } else {
          // one tip per agent in the providers list that lacks the server
          const agents = splitComma(configuredList || 'claude');
          if (agents.includes('claude') && !uiPlaywrightMcp(HERE, MAIN)) {
            tip('deep verify is on, but Claude has no Playwright MCP server, so every screen check is handed to you — once per machine: claude mcp add -s user playwright -- npx -y @playwright/mcp@latest');
          }
          if (agents.includes('codex') && !uiPlaywrightMcp(HERE, MAIN, 'codex')) {
            tip(`deep verify is on, but Codex has no Playwright MCP server, so every screen check is handed to you — once per machine: ${providerUiTip('codex')}`);
          }
        }
        // The pictures are large and change on every run: they stay local.
        const ls = git(HERE, ['ls-files', '--', '.planning/phases']);
        const dirsSet = new Set<string>();
        if (ls.status === 0) {
          for (const l of lineList(ls.stdout)) {
            if (/\/[0-9.]+-SHOTS\/[^/]*[.](png|html)$/.test(l)) dirsSet.add(l.replace(/\/[^/]*$/, ''));
          }
        }
        if (dirsSet.size > 0) {
          const shotsDirs = [...dirsSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(' ');
          if (UI_GATES === 'strict') fail(`pictures are committed in: ${shotsDirs} — they belong on disk only`, `git rm -r --cached ${shotsDirs}, then commit`, 'T081');
          else note(`pictures are committed in: ${shotsDirs} — git rm -r --cached them (ui_gates = strict makes this a finding)`);
        }
      }

      // ── phase flow (opt-in: flow = strict, ui_gates = strict) ─────────────
      this.phaseFlow(MAIN, UI_GATES);

      // ── the knowledge base (gsdt-domain) ────────────────────────────────────
      if (isDir(`${MAIN}/.planning`)) this.knowledgeBase(MAIN, confBase(MAIN));

      // ── the tech stack: the owner's choice (gsdt-stack) ─────────────────────
      if (isDir(`${MAIN}/.planning`)) this.techStack(MAIN, HERE, BR);

      // ── the phases' videos (gsdt-film): the personas, ffmpeg ────────────────
      if (isDir(`${MAIN}/.planning`)) this.films(MAIN);
    }

    // ── context ─────────────────────────────────────────────────────────────
    section('context');
    let ctxAgentsJson = '';
    let ctxFilesJson = '';
    for (const p of ['claude', 'codex']) {
      if (!`,${RAW_PROVIDERS || DOCTOR_PROVIDER},`.includes(`,${p},`)) continue;
      const sd = coreSkillDir(p);
      if (sd === null) continue;
      const home = agentHome(p) as string;
      const skills = sortedNames(sd)
        .filter((n) => n.startsWith('gsd-') && isDir(`${sd}/${n}`))
        .map((n) => `${sd}/${n}/SKILL.md`)
        .filter(isFile);
      const [nSk, cSk] = listingSize(skills);
      const agents = sortedNames(`${home}/agents`)
        .filter((n) => n.startsWith('gsd-') && (n.endsWith('.md') || n.endsWith('.toml')))
        .map((n) => `${home}/agents/${n}`)
        .filter(isFile);
      const [nAg, cAg] = listingSize(agents);
      pass(`${p}: ${nSk} gsd-core skills + ${nAg} agents, ${tokensFmt(cSk + cAg)} of descriptions in every session (a skill's full text loads only when it runs)`);
      const hide = coreHideable(MAIN, p)
        .filter(([g]) => g !== '')
        .map(([g, hn, hc]) => `{"group":"${jstr(g)}","skills":${hn},"tokens":${Math.floor(hc / 4)}}`)
        .join(',');
      ctxAgentsJson += `${ctxAgentsJson !== '' ? ',' : ''}{"name":"${p}","skills":${nSk},"skill_tokens":${Math.floor(cSk / 4)},"agents":${nAg},"agent_tokens":${Math.floor(cAg / 4)},"hideable":[${hide}]}`;
    }
    let oversizedMarkdown = false;
    /** quiet: the file is already in a warning, so only the --json context entry */
    const bigFile = (rel: string, why: string, quiet = false, limitKib = CONTEXT_BIG_KIB): void => {
      let b = 0;
      try {
        b = statSync(`${MAIN}/${rel}`).size;
      } catch {
        return;
      }
      if (!(b > limitKib * 1024)) return;
      oversizedMarkdown = true;
      if (!quiet) note(`${rel} is ${Math.floor(b / 1024)} KiB (${tokensFmt(b)}) — ${why}`);
      ctxFilesJson += `${ctxFilesJson !== '' ? ',' : ''}{"path":"${jstr(rel)}","kib":${Math.floor(b / 1024)},"tokens":${Math.floor(b / 4)},"fix":"${jstr(why)}"}`;
    };
    if (IS_GSD_REPO) {
      // Over planning_max_kib: a warning (T028; a finding with planning_size = strict, which also
      // makes gsdt-start refuse a new phase). Between CONTEXT_BIG_KIB and the limit: a note.
      const SIZE = planningSize(MAIN);
      const over = new Set(SIZE.big.map((f) => f.rel));
      if (SIZE.big.length > 0) {
        const files = SIZE.big.map((f) => `${f.rel} ${Math.floor(f.bytes / 1024)} KiB (${tokensFmt(f.bytes)})`).join(', ');
        const msg = `planning files over ${SIZE.limit} KiB: ${files} — GSD reads them at nearly every step, so every session pays for them`;
        const fix = '/gsd-complete-milestone archives what has shipped (a milestone can end at any phase: a "## vX.Y <name>" heading above its first phase in ROADMAP.md); planning_max_kib in .gsd.conf moves the limit';
        if (SIZE.mode === 'strict') fail(`${msg} (planning_size = strict: gsdt-start refuses a new phase)`, fix, 'T028');
        else this.warn(msg, fix, 'T028');
      }
      for (const f of PLANNING_READ_FILES) {
        const rel = `.planning/${f}`;
        bigFile(rel, 'GSD reads it at nearly every step; once the milestone has shipped, /gsd-complete-milestone archives the milestone and keeps this file short', over.has(rel));
      }
      if (SIZE.mode !== 'off') bigFile('.planning/design/DESIGN.md', 'each step with screens reads it: the gsdt-compact skill shows what can go', false, Math.min(CONTEXT_BIG_KIB, SIZE.limit)); // so the same file in a worktree need not be named again
    }
    const provSet = `,${RAW_PROVIDERS || DOCTOR_PROVIDER},`;
    if (provSet.includes(',codex,')) {
      bigFile('AGENTS.md', 'Codex reads only the first 32 KiB by default (project_doc_max_bytes); move rarely needed parts into docs it can open');
    }
    if (provSet.includes(',claude,')) {
      // Include shared instructions once, even when both agents are configured.
      for (const rel of ['CLAUDE.md', '.claude/CLAUDE.md', ...(provSet.includes(',codex,') ? [] : ['AGENTS.md'])]) {
        const text = readFileText(`${MAIN}/${rel}`);
        if (text === null) continue;
        const stack = gsdStackBlockBytes(text);
        const why =
          stack > CLAUDE_MD_BIG_KIB * 1024 / 2
            ? `Claude loads it at the start of every session; ${Math.floor(stack / 1024)} KiB of it is gsd-core's Technology Stack block, a copy of the stack research: replace the text between <!-- GSD:stack-start --> and <!-- GSD:stack-end --> with one line that points to .planning/research/STACK.md (or .planning/codebase/STACK.md)`
            : 'Claude loads it at the start of every session; move rarely needed parts into docs it can open when it needs them';
        bigFile(rel, why, false, CLAUDE_MD_BIG_KIB);
      }
      // Claude's auto memory: MEMORY.md is an index Claude loads at every session start (the
      // memory files it points to are read only when needed), so its size is paid every time.
      const memDir = `${agentHome('claude')}/projects/${MAIN.replace(/[^a-zA-Z0-9]/g, '-')}/memory`;
      let memBytes = 0;
      try {
        memBytes = statSync(`${memDir}/MEMORY.md`).size;
      } catch {
        memBytes = 0;
      }
      if (memBytes > CLAUDE_MEMORY_BIG_KIB * 1024) {
        const why = 'Claude loads it at the start of every session; keep one short line per memory there and move the details into the memory files it points to';
        note(`Claude's memory index for this repo (MEMORY.md; /memory in a Claude session opens it) is ${Math.floor(memBytes / 1024)} KiB (${tokensFmt(memBytes)}) — ${why}`);
        ctxFilesJson += `${ctxFilesJson !== '' ? ',' : ''}{"path":"claude memory: MEMORY.md","kib":${Math.floor(memBytes / 1024)},"tokens":${Math.floor(memBytes / 4)},"fix":"${jstr(why)}"}`;
      }
      tip('claude: for CLAUDE.md, memory, MCP servers and plugins, run /doctor and /skill-doctor in a Claude session; /context shows the real numbers');
    }
    if (oversizedMarkdown) note('Review oversized Markdown with the gsdt-compact skill (read-only audit by default).');

    // ── worktree hygiene ────────────────────────────────────────────────────
    section('worktrees');
    const LOCK = `${MAIN}/.git/gsd-cmd.lock`;
    if (isDir(LOCK)) {
      const pidText = readFileText(`${LOCK}/pid`);
      const pid = pidText === null ? '' : chomp(pidText);
      if (pid !== '' && alive(pid)) tip(`a gsd command is running right now (pid ${pid})`);
      else if (pid === '') {
        fail('command lock with no owner pid (a command starting now, or one that died at once)', 'rm -rf .git/gsd-cmd.lock   (only if no gsd command is running)', 'T033');
      } else {
        fail(`stale command lock from a crashed run (pid ${pid})`, 'rm -rf .git/gsd-cmd.lock', 'T030');
      }
    }

    let gone = 0;
    const liveBranches: string[] = [];
    const wtl = git(MAIN, ['worktree', 'list', '--porcelain']);
    const wtLines = wtl.status === 0 ? lineList(wtl.stdout) : [];
    for (const line of wtLines) {
      if (line.startsWith('worktree ')) {
        if (!isDir(line.slice(9))) gone++;
      } else if (line.startsWith('branch ')) liveBranches.push(line.replace(/^branch refs\/heads\//, ''));
    }
    for (const line of wtLines) {
      if (!line.startsWith('worktree ')) continue;
      const wt = line.slice(9);
      if (!(wt !== MAIN && isFile(`${wt}/.gsd-install.status`))) continue;
      const st = (readFileText(`${wt}/.gsd-install.status`) ?? '').replace(/[ \t\n\r\f\v]/g, '');
      if (st === 'fail') fail(`dependency install failed in ${path.basename(wt)} — execute-phase is blocked there`, `read ${wt}/.gsd-install.log, fix, then re-run the install in that worktree`, 'T032');
      else if (st === 'running') tip(`dependency install still running in ${path.basename(wt)}`);
    }

    // T035 — a phase or batch worktree lacks local files (env, …) the main checkout has: migrations and tests fail there
    if (IS_GSD_REPO) {
      // the scan walks the ignored files (seconds in a big repo): only when there is a worktree to compare
      let wantCache: string[] | null = null;
      // .claude/settings.local.json and .mcp.json are not what migrations or tests read (T034 covers the first)
      const wantList = (): string[] => (wantCache ??= localFiles(MAIN).copy.filter((f) => f !== '.claude/settings.local.json' && f !== '.mcp.json'));
      let wt = '';
      for (const line of wtLines) {
        if (line.startsWith('worktree ')) wt = line.slice(9);
        if (!line.startsWith('branch ') || wt === '' || wt === MAIN || !isDir(wt)) continue;
        const br = line.replace(/^branch refs\/heads\//, '');
        const pm = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(br);
        if (pm === null && !br.startsWith('batch-')) continue;
        const miss = missingIn(wt, wantList());
        if (miss.length === 0) continue;
        const fix = pm !== null ? `gsdt-start -p ${pm[1]} --no-launch (copies only what is missing, never overwrites)` : `gsdt-wt-new --batch ${br} (copies only what is missing)`;
        this.warn(`${br} lacks local files the main checkout has: ${miss.join(', ')} — migrations and tests there may fail`, fix, 'T035');
      }
    }

    // Files of an open phase that are too big or not on the list, as gsdt-flow-next says them (words only), and T037 (a warning): a
    // worktree keeps the compact point it was made with. Only gsdt-start writes it, so the project's newer one is not there.
    if (IS_GSD_REPO) {
      const want = compactResolve(MAIN);
      const fileBytes = (f: string): number => statSync(f, { throwIfNoEntry: false })?.size ?? -1;
      const wantAt = want.ok && claudeConfigured(MAIN) ? Number(want.value) : 0; // '' = the CLI's own: 0
      let wt = '';
      for (const line of wtLines) {
        if (line.startsWith('worktree ')) wt = line.slice(9);
        const pm = /^branch refs\/heads\/(phase-([0-9]+(?:\.[0-9]+)?)-.*)$/.exec(line);
        if (pm === null || !isDir(wt)) continue;
        const br = pm[1] as string;
        const sizes = phaseSizes(wt, phaseDir(wt, br)?.pd ?? '').filter((s) => !s.rel.endsWith('/design/DESIGN.md') || fileBytes(`${MAIN}/${s.rel}`) !== s.bytes); // the same one is named above
        for (const l of [...sizeLines(wt, sizes), ...strayLines(phaseStrays(wt, phaseDir(wt, br)?.pd ?? ''))]) note(`${br}: ${l}`);
        for (const s of sizes) {
          const bytes = s.bytes;
          ctxFilesJson += `${ctxFilesJson !== '' ? ',' : ''}{"path":"${jstr(`${br}/${s.rel}`)}","kib":${Math.floor(bytes / 1024)},"tokens":${Math.floor(bytes / 4)},"fix":"${jstr(sizeLines(wt, [s])[0] as string)}"}`;
        }
        if (wt === MAIN || wantAt === 0) continue;
        let at = NaN;
        try {
          const env = (JSON.parse(readFileText(`${wt}/.claude/settings.local.json`) ?? '{}') as { env?: Record<string, unknown> } | null)?.env;
          at = Number(env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? NaN);
        } catch {
          /* T034 says that this file is not plain JSON */
        }
        if (at > 0 && at < wantAt) {
          const n = (x: number): string => String(x).replace(/\B(?=(\d{3})+$)/g, ',');
          this.warn(`${br} compacts at ${n(at)} tokens, the project at ${n(wantAt)}: its helpers forget and read again sooner`, `gsdt-start -p ${pm[2]} --no-launch   (writes the project's compact point there; then open a new session)`, 'T037');
        }
      }
    }

    // T034 — worktree.baseRef = "head" (Claude's setting: only when Claude is a provider).
    if (IS_GSD_REPO && claudeConfigured(MAIN)) {
      const bad: string[] = [];
      let odd = false;
      let wt = '';
      for (const line of wtLines) {
        if (line.startsWith('worktree ')) {
          wt = line.slice(9);
          if (wt !== MAIN) continue;
        } else if (line.startsWith('branch refs/heads/phase-') || line.startsWith('branch refs/heads/batch-')) {
          if (wt === MAIN) continue;
        } else continue;
        if (!isDir(wt)) continue;
        const label = wt === MAIN ? 'main checkout' : path.basename(wt);
        const st = baseref('check', wt);
        if (st === 'missing') {
          bad.push(label);
          this.basereFix.push(wt);
        } else if (st === 'invalid') {
          odd = true;
          fail(`${wt}/.claude/settings.local.json is not plain JSON — cannot check worktree.baseRef`, 'fix the JSON in that file, then gsdt-doctor --fix', 'T034');
        } else if (st.startsWith('other:')) {
          odd = true;
          note(`worktree.baseRef = "${st.slice(6)}" in ${label} — /gsd-execute-phase runs a wave's plans one at a time unless it is "head"`);
        }
      }
      if (bad.length > 0) {
        safe('baseref');
        fail(
          `worktree.baseRef is not set (in:${bad.map((b) => ` ${b}`).join('')}) — /gsd-execute-phase runs a wave's plans one at a time there`,
          ui.report && !o.json
            ? 'Set worktree.baseRef to "head" in .claude/settings.local.json'
            : 'gsdt-doctor --fix   (adds worktree.baseRef = "head" to .claude/settings.local.json; other keys kept)',
          'T034',
        );
      } else if (!odd) {
        pass('worktree.baseRef = "head" (a wave\'s plans can run in parallel)');
      }
    }

    if (gone > 0) fail(`${gone} worktree(s) recorded but missing on disk`, 'git worktree prune', 'W027');
    else pass('no stale worktree records');

    const orphans: string[] = [];
    const fe = git(MAIN, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/phase-*', 'refs/heads/batch-*']);
    for (const br of fe.status === 0 ? lineList(fe.stdout) : []) {
      if (br === '' || liveBranches.includes(br)) continue;
      orphans.push(br);
    }
    if (orphans.length > 0) fail(`phase or batch branch(es) with no worktree:${orphans.map((b) => ` ${b}`).join('')}`, 'gsdt-finish <N | branch>, or git branch -d', 'W017');
    else pass('every phase and batch branch has its worktree');

    const gu = git(MAIN, ['for-each-ref', '--format=%(refname:short) %(upstream:track)', 'refs/heads']);
    let goneUp = '';
    for (const l of gu.status === 0 ? lineList(gu.stdout) : []) {
      const f = l.replace(/^[ \t]+/, '').split(/[ \t]+/);
      if (f[1] === '[gone]') goneUp += `${f[0]} `;
    }
    if (goneUp !== '') note(`branch(es) whose upstream is gone: ${goneUp}— git fetch --prune && git branch -d <name>`);

    const BASE = confBase(MAIN);
    this.base = BASE;
    if (cur === BASE) pass(`main checkout is on '${BASE}'`);
    else fail(`main checkout is on '${cur}', not '${BASE}' (gsdt-finish will refuse)`, `git checkout ${BASE}`, 'T031');

    if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/remotes/origin/${BASE}`]).status === 0) {
      const lag = baseLag(MAIN, BASE);
      if (lag !== null && lag.behind > 0) {
        const msg = `'${BASE}' is ${lag.behind} commit(s) behind origin`;
        const when = 'as of your last fetch (no fetch is done here)';
        if (lag.behind < BASE_FAR_BEHIND) note(`${msg} ${when}`);
        else {
          // only commands that keep commits and uncommitted changes
          const files = cur === BASE && lag.ahead === 0 ? inTheWay(MAIN, `origin/${BASE}`) : [];
          const fix =
            lag.ahead > 0 ? `${cur !== BASE ? `git checkout ${BASE} && ` : ''}git merge origin/${BASE}`
            : cur !== BASE ? `git fetch origin ${BASE}:${BASE}`
            : `${files.length > 0 ? `commit or stash ${someOf(files)} first, then: ` : ''}git pull --ff-only origin ${BASE}`;
          fail(`${msg}${lag.ahead > 0 ? ` and has ${lag.ahead} commit(s) of its own` : ''} ${when}: work started from it has old code`, fix, 'T036');
        }
      }
    }

    // ── verdict ─────────────────────────────────────────────────────────────
    if (instructionProblem) {
      if (ui.report) section('Instructions');
      fail(instructionProblem.message, instructionProblem.fix, 'T095');
      this.flushFix();
      this.safeList = [];
      if (!o.json) {
        out('Resolve T095 first, then run gsdt-doctor again.\n');
        return 1;
      }
    }
    if (o.json) {
      const instructionFile = providerInstructionFile(DOCTOR_PROVIDER);
      const instructionIntegrated = providerInstructionIntegrated(MAIN, DOCTOR_PROVIDER);
      const dsr = providerSkillRoot(DOCTOR_PROVIDER) ?? '';
      const skillInstalled = dsr !== '' && isFile(`${dsr}/gsdt-flow/SKILL.md`);
      const nativeHook = providerHookState(MAIN, DOCTOR_PROVIDER);
      const commandGuard = commandGuardsActive(pkg);
      const doctorConfigured = confGet(MAIN, 'providers') || DOCTOR_PROVIDER;
      const configuredJson = splitComma(doctorConfigured).map((p) => `"${jstr(p)}"`).join(',');
      let s = `{"session_model":"${jstr(DOCTOR_MODEL)}",`;
      s += `"gsd_repo":${IS_GSD_REPO ? 'true' : 'false'},`;
      s += `"context":{"agents":[${ctxAgentsJson}],"big_files":[${ctxFilesJson}]},`;
      const dj = this.domainJson;
      const jl = (a: string[]): string => a.map((x) => `"${jstr(x)}"`).join(',');
      s += `"domain":{"seeded":${dj.seeded},"on":${dj.on},"disputed":[${jl(dj.disputed)}],"unfolded":[${jl(dj.unfolded)}]},`;
      s += `"safe":[${this.safeList.map((a) => `"${a}"`).join(',')}],`;
      s += `"repo":"${jstr(MAIN)}","configured":[${configuredJson}],"provider":{"name":"${jstr(DOCTOR_PROVIDER)}","command":"${jstr(DOCTOR_COMMAND)}","available":${PROVIDER_AVAILABLE},"instruction_file":"${jstr(instructionFile)}","instruction_integrated":${instructionIntegrated},"skill_installed":${skillInstalled},"command_guard":${commandGuard},"native_hook":"${jstr(nativeHook)}"},"count":${this.findings},"findings":[${this.jsonItems.join(',')}],"warnings":[${this.warnItems.join(',')}],"updates":[${this.updatesJson.join(',')}],"notes":[${this.notesJson.join(',')}]}\n`;
      out(s);
      return this.findings === 0 ? 0 : 1;
    }
    if (ui.report) {
      this.flushFix();
      const n = this.findings, w = this.warnCount;
      const passed = ui.green(`✓ ${this.passed} passed`);
      const findings = n ? ui.red(`   ✗ ${n} finding${n === 1 ? '' : 's'}`) : '';
      const warnings = w ? ui.yellow(`   ! ${w} warning${w === 1 ? '' : 's'}`) : '';
      const clean = ui.green(`✓ All ${this.passed} checks passed`);
      out(ui.rule);
      out(`  ${n || w ? passed + findings + warnings : clean}    ${ui.dim(`${((Date.now() - this.started) / 1000).toFixed(1)}s`)}\n`);
      if (!o.fix && this.safeList.length > 0) {
        const target = o.repo ? ` --repo '${MAIN.replaceAll("'", "'\\''")}'` : '';
        out(`  → Review safe fixes    ${ui.cyan(`gsdt-doctor --fix${target}`)}\n`);
      }
      if (!o.fix) return n ? 1 : 0;
    } else if (!o.verbose && this.passed > 0) {
      out(`  ${ui.green('✔')} ${this.passed} check${this.passed === 1 ? '' : 's'} passed (--verbose to list them)\n`);
    }
    out('\n');
    // ── --fix: run the safe actions, then check again ───────────────────────
    if (o.fix) {
      if (this.safeList.length === 0) {
        if (this.findings !== 0) out(`--fix: none of these findings has a safe automatic fix — run the commands ${ui.report ? 'above' : 'below'}.\n`);
      } else {
        const ordered = ['prune', 'unlock', 'track', 'migrate', 'chmod', 'init', 'repair', 'baseref'].filter((a) => this.safeList.includes(a) && !(WIN && a === 'chmod'));
        out(`${ui.bold(`--fix will run (in ${MAIN}):`)}\n`);
        for (const a of ordered) out(`  ${this.safeLabel(a)}\n`);
        let answer = 'n';
        if (o.yes) answer = 'y';
        else if (process.stdin.isTTY) {
          out('Run these? [y/N] ');
          answer = readLine() ?? 'n';
        } else out('(not a terminal — add --yes to run them)\n');
        if (['y', 'Y', 'yes', 'YES'].includes(answer)) {
          for (const a of ordered) {
            out(`\n▶ ${this.safeLabel(a).replace(/ +\(.*/, '')}\n`);
            if (!this.runSafe(a)) {
              out(ui.red('✖ that fix failed — stopping; nothing after it ran') + '\n');
              return 1;
            }
          }
          out('\n');
          out('Checking again:\n');
          const rc = runInheritSelf('doctor', ['--repo', REPO, ...(o.color ? [o.color] : [])]);
          out('\n');
          const changed = lineList(git(MAIN, ['status', '--short']).stdout);
          if (changed.length === 0) {
            out('Nothing to commit (git shows no changed files).\n');
            return rc;
          }
          out('Changed files (not committed — review with git diff, then commit):\n');
          for (const l of changed) out(`  ${l}\n`);
          return rc;
        }
        out('Nothing changed.\n');
      }
      out('\n');
    }
    if (ui.report) return this.findings ? 1 : 0;
    if (this.findings === 0) {
      const nw = this.warnCount;
      out(`${ui.green('✔ no findings')}${nw > 0 ? ` (${nw} warning${nw === 1 ? '' : 's'} above)` : ''}\n`);
      if (!o.fix && this.safeList.length > 0) {
        out('(gsdt-doctor --fix can tidy the notes above)\n');
      }
      return 0;
    }
    out(`${ui.red(`${this.findings} finding(s).`)} Run:\n\n`);
    const top = git('.', ['rev-parse', '--show-toplevel']);
    if ((top.status === 0 ? chomp(top.stdout) : '') !== MAIN) out(`  cd ${MAIN}\n`);
    for (const f of this.fixes) out(`  ${f}\n`);
    out('\n');
    out('(then re-run gsdt-doctor to confirm)\n');
    if (!o.fix && this.safeList.length > 0) out('Some of these are safe to run for you:  gsdt-doctor --fix\n');
    return 1;
  }

  /** .gsd.conf: unknown keys and bad values */
  checkConf(MAIN: string): void {
    const fail = this.fail.bind(this);
    let badKeys = '';
    let badLines = 0;
    const text = readFileText(`${MAIN}/.gsd.conf`) ?? '';
    const known = new Set([
      ...'base wtdir install test premerge flow flow_since flow_skip providers provider agent_command review_provider start_mode compact_at session_name session_prefix remote_control'.split(' '),
      ...'tracker tracker_command tracker_profile tracker_status_start tracker_status_finish tracker_list'.split(' '),
      ...'ui_gates ui_url ui_reset ui_min_font copy_files planning_size planning_max_kib batch_finish study acceptance example_test_files film film_dir planner builder experimental_memory phase_files full_run full_run_limit'.split(' '),
      ...'foreman_model foreman_files foreman_hosts foreman_check foreman_until foreman_job_minutes foreman_silent_minutes'.split(' '),
      ...'claude_command codex_command gemini_command custom_command claude_model codex_model gemini_model custom_model codex_helper_model codex_exec_model'.split(' '),
    ]);
    const trim = (s: string): string => s.replace(new RegExp(`^${SP}+`), '').replace(new RegExp(`${SP}+$`), '');
    for (const raw of lineList(text)) {
      const noComment = raw.includes('#') ? raw.slice(0, raw.indexOf('#')) : raw;
      const line = trim(noComment);
      if (line === '') continue;
      if (!line.includes('=')) {
        badLines++;
        continue;
      }
      const key = line.slice(0, line.indexOf('=')).replace(new RegExp(`${SP}+$`), '');
      if (!known.has(key)) badKeys += ` ${key}`;
    }
    if (badKeys !== '') fail(`unknown .gsd.conf key(s):${badKeys} — ignored (typo?)`, 'edit .gsd.conf (valid keys: docs/providers.md)', 'T017');
    if (badLines !== 0) fail(`.gsd.conf has ${badLines} line(s) that are not 'key = value' — ignored`, 'edit .gsd.conf', 'T017');
    let v = confGet(MAIN, 'flow');
    if (!['', 'strict', 'off', 'none'].includes(v)) fail(`flow = '${v}' is not a value (use strict, or remove it)`, 'edit .gsd.conf', 'T018');
    const phaseNum = /^[0-9]+(\.[0-9]+)?$/;
    v = confGet(MAIN, 'flow_since');
    if (v !== '' && !phaseNum.test(v)) fail(`flow_since = '${v}' is not a phase number`, 'edit .gsd.conf', 'T018');
    for (const s of words(confGet(MAIN, 'flow_skip').replace(/,/g, ' '))) {
      if (!phaseNum.test(s)) fail(`flow_skip has '${s}', which is not a phase number`, 'edit .gsd.conf (e.g. flow_skip = 13.1, 14)', 'T018');
    }
    v = confGet(MAIN, 'start_mode');
    if (!['', 'discuss', 'flow'].includes(v)) fail(`start_mode = '${v}' is not a value (use discuss or flow)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'ui_gates');
    if (!['', 'warn', 'strict', 'off'].includes(v)) fail(`ui_gates = '${v}' is not a value (use warn, strict or off)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'planning_size');
    if (!['', 'warn', 'strict', 'off'].includes(v)) fail(`planning_size = '${v}' is not a value (use warn, strict or off)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'study');
    if (!['', 'on', 'off'].includes(v)) fail(`study = '${v}' is not a value (use on or off)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'acceptance');
    if (!['', 'on', 'off'].includes(v)) fail(`acceptance = '${v}' is not a value (use on or off)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'full_run_limit');
    if (!['', 'on', 'off'].includes(v)) fail(`full_run_limit = '${v}' is not a value (use on or off)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'batch_finish');
    if (!['', 'auto', 'manual'].includes(v)) fail(`batch_finish = '${v}' is not a value (use auto or manual)`, 'edit .gsd.conf', 'T018');
    v = confGet(MAIN, 'planning_max_kib');
    if (v !== '' && !(/^[0-9]+$/.test(v) && Number.parseInt(v, 10) > 0)) {
      fail(`planning_max_kib = '${v}' is not a size in KiB`, 'edit .gsd.conf (e.g. planning_max_kib = 64)', 'T018');
    }
    for (const k of ownKinds(confGet(MAIN, 'phase_files'))) {
      if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(k)) fail(`phase_files has '${k}', which is not a kind of file`, 'edit .gsd.conf (e.g. phase_files = NOTES, RUNBOOK for 03-NOTES.md and 03-RUNBOOK.md)', 'T018');
    }
    v = confGet(MAIN, 'ui_min_font');
    if (v === '') return;
    if (/[^0-9]/.test(v)) {
      fail(`ui_min_font = '${v}' is not a number of pixels (8 to 32)`, 'edit .gsd.conf (e.g. ui_min_font = 12)', 'T018');
      return;
    }
    const n = asInt64(v);
    if (!(n >= 8n && n <= 32n)) fail(`ui_min_font = '${v}' is out of range (8 to 32) — 12 is used`, 'edit .gsd.conf (e.g. ui_min_font = 12)', 'T018');
  }

  /** the phase flow section: which MERGED phases skipped a mandatory step */
  phaseFlow(MAIN: string, UI_GATES: string): void {
    const FLOW_ON = confGet(MAIN, 'flow') === 'strict';
    const UI_ON = UI_GATES === 'strict';
    if (!((FLOW_ON || UI_ON) && isFile(`${MAIN}/.planning/ROADMAP.md`))) return;
    let flowModes = '';
    if (FLOW_ON) flowModes = 'flow = strict';
    if (UI_ON) flowModes = `${flowModes !== '' ? `${flowModes}, ` : ''}ui_gates = strict`;
    this.section(`phase flow (${flowModes})`);
    const SINCE = confGet(MAIN, 'flow_since') || '0';
    const FILMS = personasState(MAIN) === 'ok';
    const SKIP = new Set<string>();
    for (const s of words(confGet(MAIN, 'flow_skip').replace(/,/g, ' '))) {
      const v = pn(s);
      if (v !== null) SKIP.add(v);
    }
    let debt = 0;
    let checked = 0;
    let skipped = '';
    const rm = readFileText(`${MAIN}/.planning/ROADMAP.md`) ?? '';
    for (const l of lineList(rm)) {
      const mm = /^- \[x\] \*\*Phase ([0-9]+(\.[0-9]+)?):.*/.exec(l);
      if (!mm) continue;
      const n = mm[1] as string;
      if (!(awkNum(n) >= awkNum(SINCE))) continue;
      if (SKIP.has(pn(n) ?? '\0')) {
        skipped += ` ${n}`;
        continue;
      }
      const ni = asInt64(n.split('.')[0] as string);
      const nd = n.includes('.') ? `.${n.slice(n.indexOf('.') + 1)}` : '';
      let pd = '';
      let p = '';
      outer: for (const c of [`${ni.toString().padStart(2, '0')}${nd}`, `${ni}${nd}`]) {
        for (const name of sortedNames(`${MAIN}/.planning/phases`)) {
          if (name.startsWith('.') || !name.startsWith(`${c}-`)) continue;
          if (isDir(`${MAIN}/.planning/phases/${name}`)) {
            pd = `${MAIN}/.planning/phases/${name}`;
            p = c;
            break outer;
          }
        }
      }
      if (pd === '') p = `${ni.toString().padStart(2, '0')}${nd}`;
      if (pd === '') {
        this.tip(`Phase ${n}: no .planning/phases/${p}-* directory (archived?) — skipped`);
        continue;
      }
      checked++;
      const flowHas = (name: string): boolean => isFile(`${pd}/${p}-${name}`);
      let miss = '';
      let fix = '';
      /** what is fixed outside a phase worktree (the owner test of a landed phase) */
      let fixMain = '';
      if (FLOW_ON) {
        if (!flowHas('REVIEW.md')) {
          miss += ' code-review';
          fix += ` /gsd-code-review ${n};`;
        }
        if (flowHas('SECURITY.md')) {
          const open = securityOpen(`${pd}/${p}-SECURITY.md`);
          if (!((open || '0') === '0')) {
            miss += ` security(${open}-open)`;
            fix += ` /gsd-secure-phase ${n};`;
          }
        } else {
          miss += ' secure-phase';
          fix += ` /gsd-secure-phase ${n};`;
        }
        // a ticked phase is past the validate step: a bare audit heading keeps the old answer (it counts)
        if (validationProblem(pd, p, MAIN, true) !== null) {
          miss += ' validate';
          fix += ` /gsd-validate-phase ${n};`;
        }
        if (!flowHas('VERIFICATION.md')) {
          miss += ' verifier';
          fix += ` /gsd-execute-phase ${n} (runs the verifier);`;
        }
        if (!uatExists(pd, p)) {
          miss += ' verify-work';
          fix += ` /gsd-verify-work ${n};`;
        }
        if (uiPhaseScreens(pd, p) && !flowHas('UI-REVIEW.md')) {
          miss += ' ui-review';
          fix += ` /gsd-ui-review ${n};`;
        }
        // the owner test of a landed phase (src/accept.ts acceptMergedFailed): only a fail line with no
        // owner line — never status: error, missing or stale: under flow = strict the finish refuses
        // an open step, so a merged phase without the file was landed before the step existed, and
        // cannot run it now; a test that could not run never ran
        const af = acceptMergedFailed(MAIN, pd, p, MAIN);
        if (af !== null) {
          miss += ' acceptance(failed)';
          fixMain = `the owner test failed (${af.ids.join(', ')}): with the owner's yes, in the main checkout, gsdt-accept overrule ${n} <A-id> --by "<who>: <why>"; after a fix, gsdt-accept audit --phase ${n} shows the result and the overrule records it`;
        }
      }
      if (FLOW_ON) {
        // the requirements (docs/plan-gsdt-domain.md §9): domainGate is the one answer
        const dg = domainGate(MAIN, pd, p);
        if (dg.step === 'gap-review' || dg.step === 'approve') {
          miss += ` requirements(${dg.step})`;
          fix += ` the gsdt-domain skill, ${dg.step} (${p}-REQS-DRAFT.md is not approved);`;
        } else if (dg.step === 'keep') {
          miss += ' keep';
          fix += ` the gsdt-domain skill, part keep → ${p}-DOMAIN.md;`;
        }
      }
      if (UI_ON && uiPhaseScreens(pd, p)) {
        if (flowHas('UI-CHECK.md')) {
          const cs = uiCheckState(MAIN, pd, p, 'nostale');
          if (cs === 'passed' || cs === 'skipped') {
            const as = uiApprovalState(pd, p);
            if (!(as === 'ok' || as === 'waived')) {
              miss += ' ui-approve';
              fix += ` gsdt-ui sheet ${n}, then with the user's yes gsdt-ui approve ${n};`;
            }
          } else {
            miss += ' ui-check';
            fix += ` gsdt-ui check ${n};`;
          }
        } else if (!flowHas('SHOTS.md')) {
          miss += ' ui-check';
          fix += ` gsdt-ui check ${n};`;
        }
      }
      // the phase's video (src/film.ts filmStep, merged): only in a project that films (a filled
      // personas file; T097 says so once otherwise, so old projects do not flood). Missing or
      // incomplete only: a landed phase's film is always older than the code on the base (later
      // phases change it), so stale is no debt — as the owner test lists only a fail
      let fixFilm = '';
      if (FILMS) {
        const fs = filmStep(MAIN, pd, p, { merged: true, code: '' });
        if (fs.state === 'missing' || fs.state === 'incomplete') {
          miss += ' film';
          fixFilm = `the video: in a batch worktree (gsdt-batch), gsdt-film run ${n}, then commit ${p}${FILM_SUFFIX} and ${p}${FILM_RESULT_SUFFIX}`;
        }
      }
      if (miss !== '') {
        debt++;
        const fixes = [...(fix !== '' ? [`in a phase-${n} worktree:${fix.replace(/;$/, '')}`] : []), ...(fixMain !== '' ? [fixMain] : []), ...(fixFilm !== '' ? [fixFilm] : [])];
        this.fail(`Phase ${n} merged without:${miss}`, fixes.join('; '), 'T040');
      }
    }
    if (skipped !== '') this.tip(`not checked (flow_skip in .gsd.conf):${skipped}`);
    if (debt === 0) this.pass(`every merged phase since ${SINCE} carries its mandatory artifacts (${checked} checked)`);
  }

  /**
   * the phases' videos (docs/plan-film.md): T097 (a warning) — a project with a phase with screens
   * whose personas file is missing or a stub: its videos are not set up (T040 lists no phase's film
   * until it is); T098 (a warning) — a project that films (a filled personas file) with no ffmpeg on
   * PATH. Nothing with `film = off` or `ui_gates = off`. Read-only.
   */
  films(MAIN: string): void {
    if (confGet(MAIN, 'film') === 'off' || uiGates(MAIN) === 'off') return;
    const st = personasState(MAIN);
    if (st !== 'ok') {
      const screens = sortedNames(`${MAIN}/.planning/phases`).some((name) => {
        const m = /^([0-9]+(?:\.[0-9]+)?)-/.exec(name);
        return m !== null && isDir(`${MAIN}/.planning/phases/${name}`) && uiPhaseScreens(`${MAIN}/.planning/phases/${name}`, m[1] as string);
      });
      if (!screens) return;
      this.section('videos');
      this.warn(`no personas file: the phases' videos are not set up (${PERSONAS_FILE} is ${personasWhat(st)})`, 'gsdt-personas init, then fill it (film = off in .gsd.conf turns videos off)', 'T097');
      return;
    }
    const gone = ['ffmpeg', 'ffprobe'].filter((t) => commandOnPath(t) === null);
    if (gone.length === 0) return;
    this.section('videos');
    this.warn(`ffmpeg is not on PATH (${gone.join(' and ')} not found): gsdt-film run cannot put the phases' videos together`, 'install ffmpeg (it brings ffprobe)', 'T098');
  }

  /**
   * T093 (a warning; docs/plan-stack-choice.md): a new project (a ROADMAP, no code on the base)
   * whose tech stack the owner has not approved, or — in any repo — a STACK-CHOICE.md changed
   * after the owner's yes. Read from the main checkout, or from the Foundation phase's own
   * worktree when doctor runs there (the file is made there). Read-only.
   */
  techStack(MAIN: string, HERE: string, BR: string): void {
    const nNorm = (x: string): string => x.split('.').map((d) => String(Number.parseInt(d, 10))).join('.');
    const roadmap = readFileText(`${MAIN}/.planning/ROADMAP.md`);
    const foundation = roadmap === null ? '' : roadmapFoundationPhase(roadmap);
    const pm = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(BR);
    const inFoundation = HERE !== MAIN && pm !== null && foundation !== '' && nNorm(pm[1] as string) === nNorm(foundation);
    const where = inFoundation ? HERE : MAIN;
    const st = stackState(where);
    if (st === 'ok') {
      this.section('tech stack');
      this.pass(`tech stack: ${STACK_FILE} approved by the owner`);
      return;
    }
    if (st === 'changed') {
      this.section('tech stack');
      this.warn(`the stack changed after the owner approved it (${STACK_FILE}: the parts no longer match hash:)`, "gsdt-stack status, then gsdt-stack approve after the owner's yes", 'T093');
      return;
    }
    if (roadmap === null || repoHasCode(MAIN)) return;
    let fix: string;
    if (inFoundation) fix = `gsdt-flow-next ${pm?.[1] ?? foundation} (its stack step asks you first)`;
    else if (foundation !== '') fix = `gsdt-start -p ${foundation} (the roadmap's "Foundation" phase: its stack step asks you first)`;
    else fix = "gsdt-stack init, fill it with the owner (the gsdt-stack skill), then gsdt-stack approve after the owner's yes";
    this.section('tech stack');
    this.warn(`the tech stack is not the owner's choice yet: ${STACK_FILE} is ${stackWhat(st)}`, fix, 'T093');
  }

  /**
   * the knowledge base (docs/plan-gsdt-domain.md §10): T091 = disputed facts (a warning); T092 = a
   * set-up repo that is not seeded (a warning; a seed in flight is a note); notes: a big INDEX.md, malformed fact lines, phase files not folded yet, and
   * (without flow = strict, which makes them T040) merged phases whose requirements or keep
   * step is open. Read-only.
   */
  knowledgeBase(MAIN: string, BASE: string): void {
    const seeded = domainSeeded(MAIN);
    const on = domainOn(MAIN);
    const off = confGet(MAIN, 'study') === 'off';
    this.domainJson = { seeded, on, disputed: [], unfolded: [] };
    if (!seeded && !isFile(`${MAIN}/${DOMAIN_DIR}/INDEX.md`)) {
      // T092: a set-up repo (a ROADMAP) not seeded — the phases skip the business steps without a word
      const need = domainSeedNeed(MAIN);
      // the fix is a line to paste: the cd into the main checkout replaces "in the main checkout"
      if (need?.need === 'seed') this.warn(SEED_MISSING, `cd ${MAIN} && ${SEED_FIX.replace('once, in the main checkout;', 'once;')}`, 'T092');
      else if (need?.need === 'resume') this.note(`the knowledge base is being seeded (branch ${need.br}, not landed yet) — finish it: gsdt-domain seed --resume`);
      return;
    }
    this.section('knowledge base');
    const st = domainStatus(MAIN, MAIN);
    this.domainJson = { seeded, on, disputed: st.disputed, unfolded: st.unfolded };
    if (!seeded) this.note(`${DOMAIN_DIR}/INDEX.md is in the main checkout but not on '${BASE}' — commit it (a seed that did not land: gsdt-domain seed --resume)`);
    else this.pass(`knowledge base: ${st.facts} fact(s) in ${st.topics} topic file(s)${off ? ' (study = off: the phases do not use it)' : ''}`);
    if (st.disputed.length > 0) {
      const keys = st.disputed.join(', ');
      this.warn(`${st.disputed.length} disputed fact(s) in ${DOMAIN_DIR}/: ${keys} — two phases said different things; later phases do not see them`, `ask the user which holds, then in the main checkout: gsdt-domain resolve ${st.disputed[0]}`, 'T091');
    }
    if (st.indexBytes > 2048) this.note(`${DOMAIN_DIR}/INDEX.md is ${Math.ceil(st.indexBytes / 1024)} KiB (over ~2 KiB): every phase reads it first — keep it a short list of topics`);
    if (st.malformed.length > 0) this.note(`${st.malformed.length} line(s) in ${DOMAIN_DIR}/ look like facts but do not parse (the fold skips them): ${st.malformed[0]}${st.malformed.length > 1 ? ' …' : ''}`);
    if (st.unfolded.length > 0) this.note(`${st.unfolded.length} phase file(s) not folded into ${DOMAIN_DIR}/ yet: ${st.unfolded.join(', ')} — gsdt-domain fold (main checkout on '${BASE}')`);
    if (confGet(MAIN, 'flow') === 'strict' || !on) return;
    const rm = readFileText(`${MAIN}/.planning/ROADMAP.md`) ?? '';
    for (const l of lineList(rm)) {
      const mm = /^- \[x\] \*\*Phase ([0-9]+(\.[0-9]+)?):.*/.exec(l);
      if (!mm) continue;
      const n = mm[1] as string;
      const ni = asInt64(n.split('.')[0] as string);
      const nd = n.includes('.') ? `.${n.slice(n.indexOf('.') + 1)}` : '';
      for (const c of [`${ni.toString().padStart(2, '0')}${nd}`, `${ni}${nd}`]) {
        const name = sortedNames(`${MAIN}/.planning/phases`).find((x) => x.startsWith(`${c}-`) && isDir(`${MAIN}/.planning/phases/${x}`));
        if (name === undefined) continue;
        const dg = domainGate(MAIN, `${MAIN}/.planning/phases/${name}`, c);
        if (dg.step === 'gap-review' || dg.step === 'approve') this.note(`Phase ${n} merged with its requirements not approved (${dg.step}: ${dg.why}) — flow = strict makes this a finding`);
        else if (dg.step === 'keep') this.note(`Phase ${n} merged without its keep step (${c}-DOMAIN.md) — what it learned is not in the knowledge base`);
        break;
      }
    }
  }

  safeLabel(a: string): string {
    const MAIN = this.main;
    switch (a) {
      case 'prune':
        return 'git worktree prune                (records of worktrees whose folder is gone)';
      case 'unlock':
        return "rm -rf .git/gsd-cmd.lock          (the lock's process is gone)";
      case 'migrate':
        return 'gsdt-migrate --apply              (old gsd-* names → gsdt-*)';
      case 'track':
        return `git branch --track ${this.base} origin/${this.base}`;
      case 'chmod':
        return `chmod +x ${relUnder(MAIN, this.pmAbs)}`;
      case 'init':
        return 'gsdt-init --no-launch --no-commit  (shims, merge rules, driver, hook, instructions)';
      case 'repair':
        return 'gsdt-planning-repair               (.planning/ROADMAP.md + STATE.md)';
      case 'baseref':
        return 'worktree.baseRef = "head"         (.claude/settings.local.json, other keys kept)';
    }
    return '';
  }

  /** run one named safe action; false = it failed */
  runSafe(a: string): boolean {
    const MAIN = this.main;
    const pkg = this.pkg;
    switch (a) {
      case 'prune':
        return git(MAIN, ['worktree', 'prune'], { inheritStderr: true }).status === 0;
      case 'unlock': {
        // check again: the lock may have changed hands since the report
        const t = readFileText(`${MAIN}/.git/gsd-cmd.lock/pid`);
        const pid = t === null ? '' : chomp(t);
        if (pid !== '' && !alive(pid)) rmSync(`${MAIN}/.git/gsd-cmd.lock`, { recursive: true, force: true });
        return true;
      }
      case 'track':
        return git(MAIN, ['branch', '-q', '--track', this.base, `origin/${this.base}`], { inheritStderr: true }).status === 0;
      case 'chmod':
        return runInherit('chmod', ['+x', this.pmAbs]) === 0;
      case 'migrate':
        // no stdin: migrate must never ask to commit from inside a doctor run
        {
          const [c, a] = selfArgv('migrate', ['--apply', '--repo', MAIN]);
          return spawnSync(c, a, { stdio: ['ignore', 'inherit', 'inherit'] }).status === 0;
        }
      case 'init':
        return runInheritSelf('init', ['--no-launch', '--no-commit'], MAIN) === 0;
      case 'repair':
        return runInheritSelf('planning-repair', ['--repo', MAIN]) === 0;
      case 'baseref':
        // each dir T034 found; gsdt-init above may have done the main one
        for (const wt of this.basereFix) {
          if (wt === '') continue;
          const line = baserefEnsure(wt, wt, MAIN);
          if (line !== '') out(`${line}\n`);
        }
        return true;
    }
    return true;
  }
}

/** the T062 test: a SessionStart hook in the user's settings runs `gsdt-rules … --hook` */
function rulesHookPresent(file: string): boolean {
  try {
    const d = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    const hooks = (d as { hooks: { SessionStart: Array<{ hooks: Array<Record<string, unknown>> }> } }).hooks.SessionStart;
    for (const g of hooks) {
      for (const h of g.hooks) {
        if (h === null || typeof h !== 'object' || Array.isArray(h)) throw new Error('not an object'); // h.get(...)
        const c = 'command' in h ? (h as { command?: unknown }).command : '';
        if (typeof c !== 'string') throw new Error('not a string');
        if (c.includes('gsdt-rules') && c.includes('--hook')) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/** shim files: scripts/**\/gsdt-* (regular files, not *.example), as paths under shims/ */
function shimFiles(root: string): string[] {
  const res: string[] = [];
  const walk = (rel: string): void => {
    let ents;
    try {
      ents = readdirSync(`${root}/${rel}`, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r);
      else if (e.isFile() && e.name.startsWith('gsdt-') && !e.name.endsWith('.example')) res.push(r);
    }
  };
  walk('scripts');
  return res;
}

function sortedNames(dir: string): string[] {
  try {
    return readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return [];
  }
}

/** `ls "$pd/$p"-*UAT.md` finds something */
function uatExists(pd: string, p: string): boolean {
  const pre = `${p}-`;
  return sortedNames(pd).some((n) => !n.startsWith('.') && n.length >= pre.length + 6 && n.startsWith(pre) && n.endsWith('UAT.md'));
}

/** threats_open: of a SECURITY.md's front matter ('' when none) */
function securityOpen(file: string): string {
  const ls = lineList(readFileText(file) ?? '');
  let on = false;
  for (const l of ls) {
    let print = false;
    if (!on && l === '---') {
      on = true;
      print = true;
    } else if (on) {
      print = true;
      if (l === '---') on = false;
    }
    if (print) {
      const m = /^threats_open:[ \t\n\r\f\v]*(.*)$/.exec(l);
      if (m) return (m[1] as string).replace(/[ \t\n\r\f\v]/g, '');
    }
  }
  return '';
}

function readLine(): string | null {
  return readStdinLine();
}

export function main(argv: string[]): number {
  const o: Opts = { repo: '', verbose: false, json: false, fix: false, yes: false };
  let all = false;
  const folders: string[] = [];
  const die = (m: string): number => {
    err(`✖ ${m}\n`);
    return 1;
  };
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    switch (a) {
      case '-h':
      case '--help':
        out(usageText());
        return 0;
      case '--repo':
        if (argv.length - i < 2) return die('--repo needs a value');
        o.repo = argv[i + 1] as string;
        i += 2;
        break;
      case '--color':
      case '--no-color':
        o.color = a;
        i++;
        break;
      case '--quiet': // the default now; kept so old scripts keep working
      case '-q':
        o.verbose = false;
        i++;
        break;
      case '--verbose':
      case '-v':
        o.verbose = true;
        i++;
        break;
      case '--json':
        o.json = true;
        i++;
        break;
      case '--fix':
      case '-f':
        o.fix = true;
        i++;
        break;
      case '--yes':
      case '-y':
        o.yes = true;
        i++;
        break;
      case '--all':
        all = true;
        i++;
        break;
      default:
        if (!a.startsWith('-')) {
          folders.push(a);
          i++;
          break;
        }
        return die(`unknown argument: ${a} (see gsdt-doctor --help)`);
    }
  }
  if (!all && folders.length > 0) return die(`unknown argument: ${folders[0]} (see gsdt-doctor --help)`);
  if (all) {
    if (o.fix) return die("--all is read-only and doesn't mix with --fix — run gsdt-doctor --fix in one repo");
    if (o.repo !== '') return die("--all and --repo don't mix");
    return doctorAll(folders, o.json, terminal(o.color));
  }
  if (o.json) o.verbose = false; // --json is one object, whatever else is asked
  try {
    return new Doctor(o).run();
  } catch (e) {
    if (e instanceof Quit) return e.code;
    throw e;
  }
}
