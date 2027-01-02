// src/provider.ts — port of lib/provider.sh (provider adapters: launch syntax
// and integration locations; no workflow logic). Conventions: see the top of
// src/common.ts. Validators return a Failure ({ok:false, code, message} — the
// text bash printed to stderr) or null for "fine"; resolvers return Result<T>.
import { chmodSync, copyFileSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  CANONICAL_PREFIX,
  CANONICAL_SUFFIX,
  ENTRY_HOW_DEFAULT,
  ENTRY_TEMPLATE,
  RULES_ASKING,
  RULES_RECORDING,
  RULES_BASE,
  RULES_SCREENS,
  RULES_SOURCES,
  RULES_RESERVED,
  RULES_RESERVED_DESIGN,
  RULES_RESERVED_FOUNDATION,
  RULES_STACK,
  RULES_DOMAIN,
  RULES_HUMAN_DOMAIN,
  RULES_HUMAN_PLAIN,
  RULES_ORDER_DOMAIN,
  RULES_ORDER_PLAIN,
} from './rules-text.ts';
import { claudeEnv, parseJson } from './claude-settings.ts';
import type { JVal } from './claude-settings.ts';
import { WIN, spawnSyncX } from './spawn.ts';
import { chomp, commandOnPath, confGet, eolOf, git, gsdPkg, isExec, isFile, lf, toEol } from './common.ts';
import type { Failure, Result } from './common.ts';
import { hookPaths } from './hook-paths.ts';
import { RESERVED_DESIGN, RESERVED_FOUNDATION, reservedList } from './reserved.ts';

const fail = (message: string, code = 64): Failure => ({ ok: false, code, message });
const SPACE = /[ \t\n\r\f\v]/;

// ── provider facts ──────────────────────────────────────────────────────────

/** gsd_provider_known */
export function providerKnown(p: string): boolean {
  return p === 'claude' || p === 'codex' || p === 'custom';
}

export const GSD_GEMINI_GONE = 'Gemini is no longer supported (gsd-core, the new GSD, dropped it)';
/** gsd_provider_gone */
export function providerGone(p: string): boolean {
  return p === 'gemini';
}

/** gsd_provider_list_validate — null = fine */
export function providerListValidate(list: string): Failure | null {
  if (list === '' || list.startsWith(',') || list.endsWith(',') || list.includes(',,')) {
    return fail(`malformed providers list '${list}'; use comma-separated names, e.g. claude,codex`);
  }
  const seen = new Set<string>();
  for (const p of list.split(',')) {
    if (providerGone(p)) return fail(`${GSD_GEMINI_GONE} — drop it from this repo with: gsdt-init --no-launch`);
    if (!providerKnown(p)) return fail(`unknown provider '${p}' in providers; expected claude, codex, or custom`);
    if (seen.has(p)) return fail(`duplicate provider '${p}' in providers; list each provider once`);
    seen.add(p);
  }
  return null;
}

/** gsd_provider_default_command — null for custom (bash status 1); '' for an unknown name (status 0, no output) */
export function providerDefaultCommand(p: string): string | null {
  if (p === 'custom') return null;
  return p === 'claude' ? 'claude' : p === 'codex' ? 'codex' : ''; // unknown: bash prints nothing, status 0
}

/** gsd_provider_instruction_file — '' for an unknown provider (bash prints nothing) */
export function providerInstructionFile(p: string): string {
  return providerKnown(p) ? 'AGENTS.md' : '';
}

const nz = (v: string | undefined): string | undefined => (v === undefined || v === '' ? undefined : v);

/** gsd_provider_skill_root — provider, optional home; null for custom (status 1); '' for an unknown name */
export function providerSkillRoot(p: string, home?: string): string | null {
  const h = home || process.env.HOME || process.env.USERPROFILE || '';
  if (p === 'claude') return nz(process.env.GSD_CLAUDE_SKILL_DIR) ?? nz(process.env.GSD_SKILL_DIR) ?? `${h}/.claude/skills`;
  if (p === 'codex') return nz(process.env.GSD_CODEX_SKILL_DIR) ?? `${h}/.agents/skills`;
  return p === 'custom' ? null : ''; // unknown: bash prints nothing, status 0
}

/** gsd_provider_native_hook */
export function providerNativeHook(p: string): 'supported' | 'unsupported' {
  return p === 'claude' ? 'supported' : 'unsupported';
}

/** review_provider values: the providers, plus `agy` (gsd-core's Antigravity lane, Gemini models) — a reviewer only, never a session provider */
export function reviewerKnown(p: string): boolean {
  return providerKnown(p) || p === 'agy';
}

export const REVIEWER_CHOICES = 'claude, codex, agy, or custom';

/** gsd_provider_review_flag — null (bash status 1) for a provider with none */
export function providerReviewFlag(p: string): string | null {
  return p === 'claude' || p === 'codex' || p === 'agy' ? `--${p}` : null;
}

/**
 * The variables Codex gives a command it runs. Confirmed on a live session, codex-cli 0.177.3, 2026-12-12:
 * a shell command Codex runs gets CODEX_THREAD_ID and CODEX_SANDBOX (also CODEX_SESSION_ID, CODEX_VERSION).
 */
export const CODEX_SESSION_VARS = ['CODEX_THREAD_ID', 'CODEX_SANDBOX'] as const;

/**
 * Which agent runs this command: `claude`, `codex`, `custom`, `ambiguous`, or '' (no markers).
 * An explicit `GSD_SESSION_PROVIDER` wins (an empty value means no known provider). Otherwise
 * use Claude Code's and Codex's own variables.
 *
 * Both kinds set = one agent was started from the other's shell (a Codex run from a Claude terminal
 * inherits CLAUDECODE; a Claude run from Codex, CODEX_THREAD_ID): the nearest agent among this
 * process's ancestors runs the command. When ancestry is unavailable (including inside some
 * sandboxes and on Windows), leave the provider ambiguous.
 */
export function sessionProvider(env: NodeJS.ProcessEnv = process.env, ancestors: () => string[] | null = processAncestors): string {
  const pinned = env.GSD_SESSION_PROVIDER;
  if (pinned !== undefined) return pinned === 'claude' || pinned === 'codex' || pinned === 'custom' ? pinned : '';
  const claude = (env.CLAUDECODE ?? '') !== '' || (env.CLAUDE_CODE_ENTRYPOINT ?? '') !== '';
  const codex = CODEX_SESSION_VARS.some((k) => (env[k] ?? '') !== '');
  if (claude && codex) {
    for (const args of ancestors() ?? []) {
      const agent = agentOfArgs(args);
      if (agent !== '') return agent;
    }
    return 'ambiguous';
  }
  if (claude) return 'claude';
  if (codex) return 'codex';
  return '';
}

function agentOfExecutable(path: string): string {
  const name = path.split(/[\\/]/).at(-1) ?? '';
  if (/^codex(?:-(?:aarch64|x86_64)-(?:apple-darwin|unknown-linux-(?:gnu|musl)))?(?:\.exe)?$/.test(name)) return 'codex';
  if (/^claude(?:\.exe)?$/.test(name) || /(?:^|\/)\.local\/share\/claude\/versions\/[0-9]+\.[0-9]+\.[0-9]+$/.test(path)) return 'claude';
  return '';
}

/** the agent a process's command line is ('' = neither): `claude`, `codex`, or their npm launchers */
export function agentOfArgs(args: string): string {
  // Inspect the executable, or Node's entry script. Shell arguments and prompt text can
  // contain names and package paths for either agent.
  const match = /^(?:"([^"]+)"|'([^']+)'|(\S+))(?:\s+([\s\S]*))?$/.exec(args.trim());
  const executable = match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
  const native = agentOfExecutable(executable);
  if (native !== '') return native;
  if (!/(?:^|[\\/])node(?:\.exe)?$/.test(executable)) return '';
  const script = /^(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(match?.[4] ?? '');
  const entry = (script?.[1] ?? script?.[2] ?? script?.[3] ?? '').replace(/\\/g, '/');
  if (/(?:^|\/)@openai\/codex\/bin\/codex\.js$/.test(entry)) return 'codex';
  if (/(?:^|\/)@anthropic-ai\/claude-code\/cli\.js$/.test(entry)) return 'claude';
  return '';
}

/** Walk up to 40 ancestors. Read only the executable except when Node wraps an agent CLI. */
function processAncestors(): string[] | null {
  if (WIN) return null;
  const ps = (columns: string, pid: number): string => {
    const result = spawnSyncX('ps', ['-ww', '-o', columns, '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 1000 });
    return result.status === 0 ? result.stdout.trim() : '';
  };
  let pid = process.ppid;
  for (let i = 0; i < 40 && pid > 1; i++) {
    const row = /^([0-9]+)\s+([\s\S]*)$/.exec(ps('ppid=,comm=', pid));
    if (!row) return null;
    const command = row[2] as string;
    // comm has only the executable, so spaces in a bundle path do not need quoting.
    const native = agentOfExecutable(command);
    if (native !== '') return [native];
    if (/(?:^|[\\/])node(?:\.exe)?$/.test(command)) {
      const args = ps('args=', pid);
      if (args === '') return null;
      if (agentOfArgs(args) !== '') return [args];
    }
    pid = Number.parseInt(row[1] as string, 10);
  }
  return null;
}

export const REVIEW_PROVIDER_AMBIGUOUS = 'both Claude and Codex session markers are set and the current agent could not be identified. Set GSD_SESSION_PROVIDER to the agent running this session (claude or codex), then run the command again';

export const SAME_AI_WARNING = 'the reviewer is the same AI as the builder';

/**
 * THE answer to "who reviews" for a `review_provider` value (`key`, '' = not set) and the session's
 * agent (`sessionProvider`). Not set: the other agent (`claude` for a Codex session, `codex` for a
 * Claude session or one not known). Set: that value, as written (the callers still check it is a
 * reviewer); set to the session's own agent, it is used and `warning` says so. An ambiguous
 * session cannot select Claude or Codex until the builder is identified; its reviewer is ''.
 */
export function reviewerPick(key: string, session: string): { reviewer: string; warning: string } {
  if (session === 'ambiguous' && (key === '' || key === 'claude' || key === 'codex')) return { reviewer: '', warning: '' };
  if (key === '') return { reviewer: session === 'codex' ? 'claude' : 'codex', warning: '' };
  return { reviewer: key, warning: session !== '' && key === session ? SAME_AI_WARNING : '' };
}

/** reviewerPick for a repo: its `.gsd.conf` `review_provider` */
export function reviewerFor(repo: string, session: string): { reviewer: string; warning: string } {
  return reviewerPick(confGet(repo, 'review_provider'), session);
}

/** the fixed texts `reviewerReadiness` answers with (`why`) */
export const REVIEWER_WHY = {
  ready: 'signed in',
  signedOut: 'signed out',
  missing: 'program not found',
  invalid: `not a known reviewer (use ${REVIEWER_CHOICES})`,
  gemini: GSD_GEMINI_GONE,
  ambiguous: REVIEW_PROVIDER_AMBIGUOUS,
  noProbe: 'no sign-in check for this reviewer',
  timeout: 'the sign-in check timed out',
  unclear: 'the sign-in check gave no clear answer',
} as const;
export type ReviewerReadiness = { reviewer: string; state: 'ready' | 'not-ready' | 'unknown'; why: string; warning: string };
const PROBE_TIMEOUT_MS = 5000;
const PROBE_MAX_BYTES = 64 * 1024;
/** each probe's fixed argv: the agent's own local sign-in status command (no model call, no project input) */
const PROBE_ARGV: Record<string, string[]> = { claude: ['auth', 'status', '--json'], codex: ['login', 'status'] };

/**
 * Is the reviewer `reviewerFor` picks signed in here, now? An early diagnostic only (docs/plan-phase-speed.md §2):
 * every review, recovery and fallback rule still applies when the review really runs.
 * `ready` only on a clear signed-in answer; `not-ready` when no reviewer resolves, the program is
 * missing, or the status command clearly says signed out; `unknown` for anything else (agy and
 * custom have no probe). The answers counted are the ones confirmed by hand (2026-12-21,
 * Claude Code 2.1.353, codex-cli 0.179.0): `claude auth status --json` prints JSON whose `loggedIn`
 * is true (exit 0) or false (exit 1); `codex login status` prints "Logged in using …" (exit 0) or
 * "Not logged in" (exit 1), on stderr; every line is read, and a line that contradicts the answer, or a
 * "Logged in using" with no method after it, is `unknown`.
 * The program is resolved once with the caller's environment and folder (`o.env`, `o.cwd`), and that path runs.
 * The probe: a fixed argv, stdin closed, a neutral folder (never the repo, and PWD says the same),
 * output captured and bounded, 5 seconds at most.
 */
export function reviewerReadiness(repo: string, session: string, o: { timeoutMs?: number; env?: NodeJS.ProcessEnv; cwd?: string } = {}): ReviewerReadiness {
  const rv = reviewerFor(repo, session);
  const r = (state: ReviewerReadiness['state'], why: string): ReviewerReadiness => ({ reviewer: rv.reviewer, state, why, warning: rv.warning });
  if (rv.reviewer === '') return r('not-ready', REVIEWER_WHY.ambiguous);
  if (providerGone(rv.reviewer)) return r('not-ready', REVIEWER_WHY.gemini);
  if (!reviewerKnown(rv.reviewer)) return r('not-ready', REVIEWER_WHY.invalid);
  const argv = PROBE_ARGV[rv.reviewer];
  if (argv === undefined) return r('unknown', REVIEWER_WHY.noProbe);
  // resolved once, with the caller's PATH and folder; that absolute path is what runs
  const exe = commandOnPath(rv.reviewer, { env: o.env ?? process.env, cwd: o.cwd ?? process.cwd() });
  if (exe === null) return r('not-ready', REVIEWER_WHY.missing);
  const cwd = tmpdir();
  const env: NodeJS.ProcessEnv = { ...(o.env ?? process.env), PWD: cwd };
  delete env.OLDPWD;
  let p;
  try {
    p = spawnSyncX(exe, argv, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: o.timeoutMs ?? PROBE_TIMEOUT_MS, maxBuffer: PROBE_MAX_BYTES, killSignal: 'SIGKILL' });
  } catch {
    return r('unknown', REVIEWER_WHY.unclear);
  }
  if (p.error !== undefined) return r('unknown', (p.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? REVIEWER_WHY.timeout : REVIEWER_WHY.unclear);
  const said = reviewerStatusAnswer(rv.reviewer, p.status, p.stdout ?? '', p.stderr ?? '');
  return said === 'in' ? r('ready', REVIEWER_WHY.ready) : said === 'out' ? r('not-ready', REVIEWER_WHY.signedOut) : r('unknown', REVIEWER_WHY.unclear);
}

/** a status command's answer: `in` / `out` only when the exit code and the text agree, else '' */
function reviewerStatusAnswer(reviewer: string, status: number | null, stdout: string, stderr: string): 'in' | 'out' | '' {
  if (reviewer === 'claude') {
    let j: unknown;
    try {
      j = JSON.parse(stdout.trim());
    } catch {
      return '';
    }
    const v = j !== null && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>).loggedIn : undefined;
    if (v === true && status === 0) return 'in';
    if (v === false && status === 1) return 'out';
    return '';
  }
  if (reviewer === 'codex') {
    // every non-empty line counts: one that contradicts the others makes the answer unclear
    const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
    const usingAny = lines.some((l) => /^Logged in using\b/.test(l));
    const usingMethod = lines.some((l) => /^Logged in using\s+\S/.test(l));
    // a sign-in line with no method after "using" (truncated) makes the whole answer unclear
    const usingBare = lines.some((l) => /^Logged in using\b/.test(l) && !/^Logged in using\s+\S/.test(l));
    const notIn = lines.some((l) => /not logged in/i.test(l));
    if (status === 0 && usingMethod && !usingBare && !notIn) return 'in';
    if (status === 1 && lines.includes('Not logged in') && !usingAny) return 'out';
  }
  return '';
}

/** gsd_provider_ui_tip — null when there is none */
export function providerUiTip(p: string): string | null {
  if (p === 'claude') {
    return '/plugin marketplace add anthropics/claude-code  then  /plugin install frontend-design@claude-code-plugins;  claude mcp add playwright npx @playwright/mcp@latest';
  }
  if (p === 'codex') return `add the Playwright MCP server (npx @playwright/mcp@latest) to the ${p} config`;
  return null;
}

/** gsd_provider_ui_addon — $1=provider $2=addon → one line, or null (bash status 1) */
export function providerUiAddon(p: string, addon: string): string | null {
  if (addon === 'impeccable') {
    if (p === 'claude') {
      return 'Impeccable design skill (/impeccable audit, polish): copy dist/claude-code/.claude from github.com/pbakaus/impeccable into the project';
    }
    if (p === 'codex') {
      return 'Impeccable design skill: copy dist/agents/.agents and dist/codex/.codex/hooks.json from github.com/pbakaus/impeccable into the project';
    }
    return null;
  }
  if (addon === 'shadcn-mcp') {
    if (p === 'claude') return 'shadcn MCP (the agent picks real components): npx shadcn@latest mcp init --client claude';
    if (p === 'codex') {
      return 'shadcn MCP: add [mcp_servers.shadcn] command = "npx", args = ["shadcn@latest", "mcp"] to ~/.codex/config.toml';
    }
    return null;
  }
  return null;
}

export type HookMetadata = { settings: string; event: string; matcher: string; command: string };

/** gsd_provider_hook_metadata — GSD_HOOK_SETTINGS/EVENT/MATCHER/COMMAND; null = no native hook */
export function providerHookMetadata(p: string): HookMetadata | null {
  if (p === 'claude') {
    return {
      settings: '.claude/settings.json',
      event: 'PreToolUse',
      matcher: 'Skill',
      command: '$CLAUDE_PROJECT_DIR/scripts/hooks/gsdt-worktree-guard.sh',
    };
  }
  return null;
}

/** jq's `.key` on a value: null for null or a missing key, an error for anything but an object */
function jqIdx(v: JVal | undefined, key: string): JVal {
  if (v === null || v === undefined) return null;
  if (v instanceof Map) return v.get(key) ?? null;
  throw new Error('cannot index');
}
/** jq's `a // b` */
const jqAlt = (a: JVal | undefined, b: JVal): JVal => (a === undefined || a === null || a === false ? b : a);
/** the elements `.[]` yields (an error for a scalar) */
function jqEach(v: JVal): JVal[] {
  if (Array.isArray(v)) return v;
  if (v instanceof Map) return [...v.values()];
  throw new Error('cannot iterate');
}

/** the file's JSON the way jq read it: undefined when it does not parse */
export function readHookJson(file: string): JVal | undefined {
  try {
    return parseJson(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** jq: `type == "object" and ((.hooks // {}) | type == "object") and ((.hooks[$e] // []) | type == "array")` */
export function hookStructureOk(d: JVal, event: string): boolean {
  if (!(d instanceof Map)) return false;
  if (!(jqAlt(d.get('hooks'), new Map()) instanceof Map)) return false;
  try {
    return Array.isArray(jqAlt(jqIdx(d.get('hooks') ?? null, event), []));
  } catch {
    return false;
  }
}

/** jq: `.disableAllHooks == true or .hooksConfig.enabled == false` (an error counts as no) */
export function hooksDisabled(d: JVal): boolean {
  try {
    return jqIdx(d, 'disableAllHooks') === true || jqIdx(jqIdx(d, 'hooksConfig'), 'enabled') === false;
  } catch {
    return false;
  }
}

/** gsd_provider_hook_state — present|absent|invalid|unsupported (never `unverified`: no jq is needed) */
export function providerHookState(repo: string, provider: string): string {
  const meta = providerHookMetadata(provider);
  if (meta === null) return 'unsupported';
  const file = `${repo}/${meta.settings}`;
  if (!isFile(file)) return 'absent';
  const d = readHookJson(file);
  if (d === undefined || !hookStructureOk(d, meta.event)) return 'invalid';
  try {
    if (jqIdx(d, 'disableAllHooks') === true || jqIdx(jqIdx(d, 'hooksConfig'), 'enabled') === false) return 'absent';
    for (const e of jqEach(jqAlt(jqIdx(jqIdx(d, 'hooks'), meta.event), []))) {
      if (jqIdx(e, 'matcher') !== meta.matcher || jqIdx(e, 'disabled') === true) continue;
      for (const h of jqEach(jqAlt(jqIdx(e, 'hooks'), []))) {
        if (jqIdx(h, 'type') === 'command' && jqIdx(h, 'command') === meta.command && jqIdx(h, 'disabled') !== true) return 'present';
      }
    }
  } catch {
    /* jq errored: not present */
  }
  return 'absent';
}

/** gsd_provider_user_hook_file — the user-level file holding an agent's hooks (null = none) */
export function providerUserHookFile(p: string): string | null {
  if (p === 'claude') {
    const root = providerSkillRoot('claude') as string;
    return nz(process.env.GSD_CLAUDE_SETTINGS) ?? `${path.dirname(root)}/settings.json`;
  }
  if (p === 'codex') {
    return nz(process.env.GSD_CODEX_HOOKS) ?? `${nz(process.env.CODEX_HOME) ?? `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.codex`}/hooks.json`;
  }
  return null;
}

/**
 * gsd_stale_hooks — GSD hooks that run a file that is gone: tab-separated
 * lines (src/hook-paths.ts, the port of lib/gsd_hook_paths.py).
 */
export function staleHooks(repo = ''): string {
  const args: string[] = [];
  for (const p of ['claude', 'codex']) args.push(`user:${providerUserHookFile(p)}`);
  if (repo !== '') {
    args.push('--project', repo);
    for (const f of ['.claude/settings.json', '.claude/settings.local.json']) args.push(`project:${repo}/${f}`);
  }
  return hookPaths(args);
}

/**
 * gsd_stale_hooks_notice — the stderr lines (one per settings file with broken
 * hooks); [] when stderr is no terminal (GSD_UPDATE_NOTICE=always forces them).
 */
export function staleHooksNotice(): string[] {
  if (!process.stderr.isTTY && process.env.GSD_UPDATE_NOTICE !== 'always') return [];
  const seen = new Set<string>();
  const n = new Map<string, number>();
  for (const line of staleHooks('').split('\n')) {
    if (line === '') continue;
    const f = line.split('\t');
    const key = `${f[0] ?? ''}\t${f[3] ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    n.set(f[0] ?? '', (n.get(f[0] ?? '') ?? 0) + 1);
  }
  return [...n].map(([f, c]) => `⚠ ${c} GSD hook(s) in ${f} run a file that is gone, so they fail silently — run gsdt-doctor`);
}

// ── the marked blocks this toolkit owns in a target repo's files ────────────

export const GSD_MARK_RE = 'gsd-(toolkit|worktrees)';

const lines = (t: string): string[] => {
  const l = t.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
};
const readBytes = (f: string): string | null => {
  try {
    return lf(readFileSync(f, 'latin1')); // a CRLF checkout reads as the LF file would
  } catch {
    return null;
  }
};
const reEscape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** gsd_owned_markers_valid — an absent block (or file) is valid */
export function ownedMarkersValid(file: string, kind: string): boolean {
  if (!isFile(file)) return true;
  const text = readBytes(file);
  if (text === null) return true;
  const k = reEscape(kind);
  const start = new RegExp(`<!-- ${GSD_MARK_RE}:${k}:start -->`);
  const startFull = new RegExp(`^<!-- ${GSD_MARK_RE}:${k}:start -->$`);
  const end = new RegExp(`<!-- ${GSD_MARK_RE}:${k}:end -->`);
  const endFull = new RegExp(`^<!-- ${GSD_MARK_RE}:${k}:end -->$`);
  let state = 0;
  let starts = 0;
  let bad = false;
  for (const line of lines(text)) {
    if (start.test(line)) {
      // awk: `!~ ^start$ || state != 0 || starts++` — starts++ runs only when the first two are false
      if (!startFull.test(line) || state !== 0 || starts++ > 0) bad = true;
      state = 1;
    }
    if (end.test(line)) {
      if (!endFull.test(line) || state !== 1) bad = true;
      state = 2;
    }
  }
  return !(bad || state === 1);
}

/** gsd_owned_block_get — the marked block as it is in the file (every line + "\n"; '' when none) */
export function ownedBlockGet(file: string, kind: string): string {
  if (!isFile(file)) return '';
  const text = readBytes(file);
  if (text === null) return '';
  const k = reEscape(kind);
  const start = new RegExp(`^<!-- ${GSD_MARK_RE}:${k}:start -->$`);
  const end = new RegExp(`^<!-- ${GSD_MARK_RE}:${k}:end -->$`);
  let on = false;
  let out = '';
  for (const line of lines(text)) {
    if (!on && start.test(line)) on = true;
    if (on) out += `${line}\n`;
    if (on && end.test(line)) on = false;
  }
  return Buffer.from(out, 'latin1').toString('utf8');
}

/** gsd_provider_instruction_members — the adapters named in the provider block's header (one per matching line) */
export function providerInstructionMembers(file: string): string[] {
  const out: string[] = [];
  for (const l of lines(ownedBlockGet(file, 'provider'))) {
    const m = /^## GSD worktrees \(([^)]*) adapter\)$/.exec(l);
    if (m) out.push(m[1] as string);
  }
  return out;
}

/** gsd_provider_instruction_integrated — repo, provider */
export function providerInstructionIntegrated(repo: string, provider: string): boolean {
  const file = `${repo}/${providerInstructionFile(provider)}`;
  if (!ownedMarkersValid(file, 'provider')) return false;
  const text = readBytes(file);
  if (text === null) return false;
  const startLine = new RegExp(`^<!-- ${GSD_MARK_RE}:provider:start -->$`);
  if (!lines(text).some((l) => startLine.test(l))) return false;
  const members = providerInstructionMembers(file).join('\n');
  if (!`,${members},`.includes(`,${provider},`)) return false;
  if (!ownedBlockGet(file, 'provider').includes('Read and follow `.gsd/INSTRUCTIONS.md`')) return false;
  const canon = readBytes(`${repo}/.gsd/INSTRUCTIONS.md`);
  if (canon === null) return false;
  const canonStart = new RegExp(`^<!-- ${GSD_MARK_RE}:canonical:start -->$`);
  return lines(canon).some((l) => canonStart.test(l)) && ownedMarkersValid(`${repo}/.gsd/INSTRUCTIONS.md`, 'canonical');
}

// ── the generated text (one definition; byte-identical with the bash) ───────

/** gsd_rules_text — ui 'on'|'off' (off leaves out the screens paragraph); ends with a newline */
/**
 * the toolkit's rules; `domain` = the repo has a knowledge base (domainSeeded, study not off);
 * `reserved` = the reserved phases (`reservedPhases`); `fresh` = the repo has no ROADMAP.md yet
 * (adds the source-documents paragraph, whatever `reserved` holds)
 */
export function rulesText(ui = 'on', domain = false, reserved: string[] = [], fresh = false): string {
  const base = domain ? RULES_BASE.replace(RULES_ORDER_PLAIN, () => RULES_ORDER_DOMAIN).replace(RULES_HUMAN_PLAIN, () => RULES_HUMAN_DOMAIN) : RULES_BASE;
  return `${base}${domain ? RULES_DOMAIN : ''}${ui === 'off' ? '' : RULES_SCREENS}${fresh ? RULES_SOURCES : ''}${reservedRules(reserved)}${RULES_ASKING}${RULES_RECORDING}\n`;
}

/** The "New project" paragraph for the reserved phases (`reservedPhases`), and with "Foundation" the tech-stack one; '' for none. */
export function reservedRules(reserved: string[]): string {
  if (reserved.length === 0) return '';
  return (
    RULES_RESERVED.replace('@@LIST@@', () => reservedList(reserved)) +
    (reserved.includes(RESERVED_FOUNDATION) ? RULES_RESERVED_FOUNDATION : '') +
    (reserved.includes(RESERVED_DESIGN) ? RULES_RESERVED_DESIGN : '') +
    (reserved.includes(RESERVED_FOUNDATION) ? RULES_STACK : '')
  );
}

/** gsd_repo_values — providers, default provider, base, worktree dir, [ui_gates, flow]; ends with a newline */
export function repoValues(providers: string, defaultProvider: string, base: string, wtdirName: string, uiGates = '', flow = ''): string {
  if (uiGates !== '') {
    return `Providers: \`${providers}\` (default: first, \`${defaultProvider}\`); base \`${base}\`;\nworktrees \`../${wtdirName}/\`; flow \`${flow || 'off'}\`; ui_gates \`${uiGates}\`.\n`;
  }
  return `Providers: \`${providers}\` (default: first, \`${defaultProvider}\`); base \`${base}\`;\nworktrees \`../${wtdirName}/\`.\n`;
}

/** gsd_canonical_block — providers, default provider, base, worktree dir */
export function canonicalBlock(providers: string, defaultProvider: string, base: string, wtdirName: string): string {
  return `${CANONICAL_PREFIX}${chomp(repoValues(providers, defaultProvider, base, wtdirName))}\n${CANONICAL_SUFFIX}`;
}

const ENTRY_HOW_CLAUDE = `The toolkit's rules are the output of \`gsdt-rules\`: a session-start hook loads
them ("GSD toolkit rules"); when they are not in your context, run \`gsdt-rules\`
before any GSD or phase work and follow its output.`;

/** gsd_provider_entry_block — the providers sharing this instruction file (comma list) */
export function providerEntryBlock(providers: string): string {
  const how = providers === 'claude' ? ENTRY_HOW_CLAUDE : ENTRY_HOW_DEFAULT;
  return ENTRY_TEMPLATE.replace('@@M@@', () => providers).replace('@@HOW@@', () => how);
}

// Use after marker validation. The match includes the closing marker's line ending.
export function ownedBlockPattern(kind: string): RegExp {
  const k = reEscape(kind);
  return new RegExp(
    `(?<![^\\n])<!-- gsd-(?:toolkit|worktrees):${k}:start -->\\r?\\n[\\s\\S]*?(?<![^\\n])<!-- gsd-(?:toolkit|worktrees):${k}:end -->(?:\\r?\\n|$)`,
    'g',
  );
}

/**
 * gsd_replace_owned_block — replace (or append) the marked block of `kind` in
 * file with the text of blockFile. Caller prevalidates the markers. false = failed.
 * Like the bash: a file that did not exist is created with mode 0600 (mktemp's).
 */
export function replaceOwnedBlock(file: string, kind: string, blockFile: string): boolean {
  let block: string;
  try {
    block = lf(readFileSync(blockFile, 'latin1'));
  } catch {
    return false;
  }
  let content = '';
  let mode = 0o600;
  let missing = false;
  try {
    content = readFileSync(file, 'latin1');
    mode = statSync(file).mode & 0o7777;
  } catch {
    missing = true;
  }
  const k = reEscape(kind);
  // a CRLF file keeps its endings: the markers may be followed by \r\n, the new block is written with the file's
  // dominant ending, and nothing outside the block is touched
  const eol = eolOf(content);
  const startRe = new RegExp(`(?<![^\\n])<!-- gsd-(?:toolkit|worktrees):${k}:start -->(?=\\r?\\n|$)`);
  let result: string;
  if (missing) {
    // perl -0777 -pe finds no file, so it prints nothing: bash creates an EMPTY file (mode 0600).
    // The block is not written — kept for parity.
    result = '';
  } else if (startRe.test(content)) {
    result = content.replace(ownedBlockPattern(kind), () => toEol(block, eol));
  } else {
    result = `${content}${content.length > 0 && !content.endsWith('\n') ? eol : ''}${eol}${toEol(block, eol)}`;
  }
  let isLink = false;
  try {
    isLink = lstatSync(file).isSymbolicLink();
  } catch {
    // none
  }
  if (isLink) {
    try {
      writeFileSync(file, result, 'latin1');
    } catch {
      return false;
    }
    return true;
  }
  let tmpDir = '';
  try {
    tmpDir = mkdtempSync(path.join(tmpdir(), 'gsd-block.'));
    const tmp = `${tmpDir}/f`;
    writeFileSync(tmp, result, { encoding: 'latin1', mode });
    chmodSync(tmp, mode);
    try {
      renameSync(tmp, file);
    } catch {
      copyFileSync(tmp, file); // across devices: mv would copy too
    }
    return true;
  } catch {
    return false;
  } finally {
    if (tmpDir !== '') rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** gsd_command_guards_active — toolkit package; the native hook/shim is not required */
export function commandGuardsActive(pkg: string): boolean {
  // Windows has no exec bit and an npm install may not carry bin/: the command's TypeScript or compiled file counts there
  const runnable = (n: string, cmd: string): boolean =>
    isExec(`${pkg}/bin/gsdt-${n}`) || (WIN && (isFile(`${pkg}/src/commands/${cmd}.ts`) || isFile(`${pkg}/dist/commands/${cmd}.js`)));
  if (!(runnable('worktree-guard', 'worktree-guard') && runnable('start', 'start') && runnable('flow-next', 'flow-next'))) {
    return false;
  }
  const has = (f: string): boolean => (readBytes(f) ?? '').split('\n').some((l) => /gsdt-worktree-guard.*--command/.test(l));
  // P3b/P6: flow-next and start are TypeScript and run the guard in-process (guardArgv(['--command', …))
  // (dist/commands/<f>.js where the .ts files are not shipped: the npm package)
  const inProcess = (f: string): boolean =>
    [`${pkg}/src/commands/${f}.ts`, `${pkg}/dist/commands/${f}.js`].some((p) => (readBytes(p) ?? '').includes("guardArgv(['--command'"));
  return (has(`${pkg}/bin/gsdt-start`) || inProcess('start')) && (has(`${pkg}/bin/gsdt-flow-next`) || inProcess('flow-next'));
}

// ── resolving provider, executable, model, start mode, compact point ────────

/** gsd_provider_validate — provider, executable override */
export function providerValidate(p: string, c = ''): Failure | null {
  if (providerGone(p)) return fail(`${GSD_GEMINI_GONE} — use claude, codex, or custom`);
  if (!providerKnown(p)) return fail(`unknown provider '${p}' (expected claude, codex, or custom)`);
  if (p === 'custom' && c === '') return fail("provider 'custom' requires an explicit agent command");
  if (SPACE.test(c)) return fail('agent command must be one executable path/name, not a shell template');
  return null;
}

export type ProviderResolved = { provider: string; command: string };

/** gsd_provider_resolve — repo, cli provider, cli command → GSD_PROVIDER_RESOLVED + GSD_AGENT_COMMAND_RESOLVED */
export function providerResolve(repo: string, cliP = '', cliC = ''): Result<ProviderResolved> {
  const env = process.env;
  const configured = confGet(repo, 'providers');
  let hasKey = false;
  try {
    hasKey = (readFileSync(`${repo}/.gsd.conf`, 'latin1') ?? '').split('\n').some((l) => /^[ \t\n\r\f\v]*providers[ \t\n\r\f\v]*=/.test(l));
  } catch {
    // no conf
  }
  if (configured !== '' || hasKey) {
    const bad = providerListValidate(configured);
    if (bad) return bad;
  }
  const confP = configured !== '' ? (configured.split(',')[0] as string) : confGet(repo, 'provider');
  const confDefault = confP || 'claude';
  let provider = cliP || env.GSD_PROVIDER || confP;
  let legacyC = '';
  if (provider === '' && env.GSD_AGENT) {
    const legacy = env.GSD_AGENT;
    if (providerKnown(legacy) || providerGone(legacy)) provider = legacy;
    else {
      // An unknown legacy name is a custom executable, the LOWEST-priority source.
      provider = 'custom';
      legacyC = legacy;
    }
  }
  provider = provider || 'claude';
  if (!providerKnown(provider)) {
    return providerValidate(provider, '') ?? fail('', 64);
  }
  const providerEnvC = provider === 'claude' ? env.GSD_CLAUDE_COMMAND : provider === 'codex' ? env.GSD_CODEX_COMMAND : env.GSD_CUSTOM_COMMAND;
  const providerConfC = confGet(repo, `${provider}_command`);
  const confC = provider === confDefault ? confGet(repo, 'agent_command') : '';
  let command = cliC || env.GSD_AGENT_COMMAND || providerEnvC || providerConfC || confC || legacyC;
  const bad = providerValidate(provider, command);
  if (bad) return bad;
  if (command === '') {
    const d = providerDefaultCommand(provider);
    if (d === null) return fail('', 64);
    command = d;
  }
  return { ok: true, value: { provider, command } };
}

/** gsd_model_validate — provider, optional model; default means CLI default */
export function modelValidate(p: string, model = ''): Failure | null {
  if (model === '' || model === 'default') return null;
  if (p === 'custom') return fail('custom provider has no model-flag adapter; configure its wrapper or use --model default');
  // eslint-disable-next-line no-control-regex
  if (model.startsWith('-') || SPACE.test(model) || /[\x00-\x1f\x7f]/.test(model)) {
    return fail("model must be one model ID or alias, without whitespace or a leading '-'");
  }
  return null;
}

/** gsd_model_resolve — repo, provider, optional CLI override → GSD_MODEL_RESOLVED ('' = CLI default) */
export function modelResolve(repo: string, p: string, cli = ''): Result<string> {
  const env = process.env;
  const envModel = p === 'claude' ? env.GSD_CLAUDE_MODEL : p === 'codex' ? env.GSD_CODEX_MODEL : undefined;
  const configured = confGet(repo, `${p}_model`);
  let model = cli || env.GSD_MODEL || envModel || configured;
  const bad = modelValidate(p, model);
  if (bad) return bad;
  if (model === 'default') model = '';
  return { ok: true, value: model };
}

/** gsd_start_mode_resolve — repo, optional CLI override → discuss | flow */
export function startModeResolve(repo: string, cliMode = ''): Result<string> {
  const mode = cliMode || confGet(repo, 'start_mode') || 'flow';
  if (mode === 'discuss' || mode === 'flow') return { ok: true, value: mode };
  return fail(`invalid start_mode '${mode}' (expected discuss or flow)`);
}

export const GSD_COMPACT_AT_DEFAULT = 300000;

/** gsd_compact_resolve — repo → GSD_COMPACT_RESOLVED ('' = CLI default) */
export function compactResolve(repo: string): Result<string> {
  let v = process.env.GSD_COMPACT_AT || confGet(repo, 'compact_at');
  v = v || String(GSD_COMPACT_AT_DEFAULT);
  if (v === 'default') return { ok: true, value: '' };
  if (!/^[0-9]+$/.test(v) || BigInt(v) < 100000n || BigInt(v) > 1000000n) {
    return fail(`invalid compact_at '${v}' (expected tokens 100000-1000000, or default)`);
  }
  return { ok: true, value: BigInt(v).toString() };
}

/** The name under which Claude reads its compact point. */
export const COMPACT_ENV = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW';
/** a window the user exported wins. Inside a Claude session it is only what that session was started with (most often by gsdt-start itself): no word of the user */
const windowExported = (): boolean => Boolean(process.env[COMPACT_ENV]) && !process.env.CLAUDECODE;
/** The compact point (compactResolve) in the environment of a Claude that a command starts by itself; undefined = the CLI's own. */
export const compactEnv = (tokens: string): Record<string, string | undefined> => (windowExported() ? {} : { [COMPACT_ENV]: tokens || undefined });
/** a point as Claude takes it, also "300k"; NaN = not known */
export const tokensOf = (v: string): number => { const m = /^\s*(\d+(?:\.\d+)?)\s*([km]?)\s*$/i.exec(v); return m === null ? NaN : Number(m[1]) * ({ k: 1e3, m: 1e6 }[(m[2] as string).toLowerCase()] ?? 1); };
/** … of one that has to hold more than others, with a point of its own. What the foreman gives all its jobs is no word of the user either; Claude cuts a point that is above what the
    model holds down to that (code.claude.com/docs/en/model-config, January 2027) */
export const roomEnv = (tokens: string): Record<string, string | undefined> => ((process.env.GSDT_JOB ?? '') !== '' ? { [COMPACT_ENV]: tokens } : compactEnv(tokens));
/** … and among the arguments of a Codex */
export const compactCodex = (tokens: string): string[] => (tokens === '' ? [] : ['-c', `model_auto_compact_token_limit=${tokens}`]);

/**
 * gsd_compact_settings — repo, worktree, tokens ('' = remove ours). Returns what
 * bash echoed (a note, or '' ). Best effort, never fatal. (lib/gsd_claude_env.py = claudeEnv.)
 */
export function compactSettings(repo: string, wt: string, tokens = ''): string {
  let n = tokens;
  const f = '.claude/settings.local.json';
  let providers = confGet(repo, 'providers');
  providers = providers || confGet(repo, 'provider');
  if (!`,${providers || 'claude'},`.includes(',claude,')) return '';
  if (windowExported()) n = ''; // the file would beat it
  if (n === '' && !isFile(`${wt}/${f}`)) return '';
  if (git(wt, ['ls-files', '--error-unmatch', '--', f]).status === 0 || git(wt, ['check-ignore', '-q', '--', f]).status !== 0) {
    return `• ${f} is tracked or not gitignored — compact point not saved there (a plain 'claude' keeps the CLI's own)\n`;
  }
  const rc = claudeEnv(`${wt}/${f}`, COMPACT_ENV, n !== '' ? n : undefined);
  return rc === 0 ? '' : `• could not update ${f} (not a JSON object?) — compact point not saved there\n`;
}

// ── the session's name ──────────────────────────────────────────────────────

/** what a launched Claude session is called, and whether it opens with Remote Control */
export type Session = { name: string; remote: boolean };

const SESSION_NAME_MAX = 48;

/**
 * repo (main checkout), what the session is for (a worktree folder name such as
 * `phase-19.2-open-approvals-tk-869abc`, or a word such as `planning`) → the
 * session's name: `<prefix>-19.2-open-approvals`. The prefix is `session_prefix`
 * (.gsd.conf), else the repo folder's name; the ticket tag (from before 0.23.0) and `phase-` are
 * dropped, the rest cut to a length a terminal tab still shows. `session_name =
 * off` (or GSD_SESSION_NAME=off) → no name at all, so no Remote Control either;
 * `remote_control = off` (or GSD_REMOTE_CONTROL=off) → the name only. Where Remote
 * Control is not available Claude warns and opens the session anyway.
 */
export function sessionResolve(repo: string, what: string): Result<Session> {
  const nameMode = process.env.GSD_SESSION_NAME || confGet(repo, 'session_name') || 'on';
  const remoteMode = process.env.GSD_REMOTE_CONTROL || confGet(repo, 'remote_control') || 'on';
  if (nameMode !== 'on' && nameMode !== 'off') return fail(`invalid session_name '${nameMode}' (expected on or off)`);
  if (remoteMode !== 'on' && remoteMode !== 'off') return fail(`invalid remote_control '${remoteMode}' (expected on or off)`);
  if (nameMode === 'off') return { ok: true, value: { name: '', remote: false } };
  const clean = (s: string): string => s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const prefix = clean(confGet(repo, 'session_prefix') || path.basename(repo));
  const rest = clean(what.replace(/^phase-/, '').replace(/-tk-[A-Za-z0-9-]+$/, ''));
  const name = [prefix, rest].filter((s) => s !== '').join('-').slice(0, SESSION_NAME_MAX).replace(/[-.]+$/, '');
  return { ok: true, value: { name, remote: name !== '' && remoteMode === 'on' } };
}

// ── prompts, argv, rendering ────────────────────────────────────────────────

/**
 * gsd_provider_prompt — provider, kind (discuss|flow|flow-auto|batch|domain-seed|new|ingest), phase-or-text ('' for an unknown kind);
 * finish: domain-seed only, the seed lands itself when clean (gsdt-domain seed --finish)
 */
export function providerPrompt(p: string, kind: string, n = '', finish = false): string {
  switch (kind) {
    case 'discuss':
      if (p === 'claude') return `/gsd-discuss-phase ${n}`;
      if (p === 'codex') {
        return `$gsd-discuss-phase ${n} — discuss GSD phase ${n} with the user and write its context artifact; obey .gsd/INSTRUCTIONS.md.`;
      }
      if (p === 'custom') return `Discuss GSD phase ${n} with the user and write its context artifact; obey .gsd/INSTRUCTIONS.md.`;
      return '';
    case 'flow':
    case 'flow-auto': {
      const auto = kind === 'flow-auto';
      const args = auto ? `${n} --auto` : n;
      if (p === 'claude') return `/gsdt-flow ${args}`;
      if (p === 'codex') {
        // automatic (the launch and every fresh restart): the reviewer check first, tell only, then the skill's own order
        // (its entry checkpoint first), as the gsdt-flow skill says
        if (auto) {
          return `$gsdt-flow ${args} — first run gsdt-flow-next ${n} --reviewer: if its state is not ready, tell the user in one line and go on, never ask. Then follow the skill in its own order (its entry checkpoint first, then the flow) and obey every reported gate. Continue until an owner gate or completion.`;
        }
        return `$gsdt-flow ${args} — start by running gsdt-flow-next ${args} and obey every reported gate. Run one step, then report the next gate and pause for the owner.`;
      }
      if (p === 'custom') {
        return auto
          ? `Drive GSD phase ${n} by running gsdt-flow-next ${args} before every phase step. Obey every gate in .gsd/INSTRUCTIONS.md and continue until an owner gate or completion.`
          : `Run gsdt-flow-next ${args} and perform the one GSD phase step it reports, honoring .gsd/INSTRUCTIONS.md and every owner gate. After that step, run gsdt-flow-next ${args} --checkpoint to report the next gate, then pause for the owner.`;
      }
      return '';
    }
    case 'batch':
      if (p === 'claude') return `/gsdt-batch ${n}`;
      // The skill call comes first, so a `$` in the user's text (n) is only ever an argument of it.
      if (p === 'codex') return `$gsdt-batch ${n}`;
      if (p === 'custom') {
        return `Run this task list or brief as one batch, following the gsdt-batch skill steps (scout, sort, gsd-quick-batch, gsd-fast, gsdt-batch-report): ${n}`;
      }
      return '';
    case 'domain-seed': {
      // n = the path of the packaged skill file (gsdt-domain skill): custom has no skill folder.
      // finish = gsdt-domain seed --finish (its default): the skill lands a CLEAN seed itself.
      const land = finish
        ? ' The user said yes in advance to landing a clean seed (--finish): when it is clean, as the skill says, run gsdt-finish <this branch> as your last action; otherwise print that line and why.'
        : '';
      if (p === 'claude') return finish ? '/gsdt-domain seed --finish' : '/gsdt-domain seed';
      if (p === 'codex') {
        return `$gsdt-domain seed${finish ? ' --finish' : ''} — fill this project's knowledge base (.planning/domain/) once, from its past decisions, its own notes and the sources the user names. Commit, then show the user the short summary and the gaps it found in the roadmap.${land}`;
      }
      if (p === 'custom') {
        return `Fill this project's knowledge base (.planning/domain/) once: follow the part seed of the gsdt-domain skill: run gsdt-rules skill gsdt-domain --part seed and follow what it prints (the skill file: ${n}). Commit, then show the user the short summary and the gaps it found in the roadmap.${land}`;
      }
      return '';
    }
    case 'new':
      if (p === 'codex') return '$gsd-new-project — initialize GSD planning for this repository; if the skill is not available, follow the installed GSD planning documentation.';
      return p === 'claude'
        ? '/gsd-new-project'
        : 'Initialize GSD planning for this repository. Use the gsd-new-project skill if available; otherwise follow the installed GSD planning documentation.';
    case 'ingest':
      if (p === 'codex') return '$gsd-ingest-docs — initialize GSD planning by ingesting the existing project documents; if the skill is not available, follow the installed GSD planning documentation.';
      return p === 'claude'
        ? '/gsd-ingest-docs'
        : 'Initialize GSD planning by ingesting the existing project documents. Use the gsd-ingest-docs skill if available; otherwise follow the installed GSD planning documentation.';
    default:
      return '';
  }
}

/**
 * gsd_provider_argv — provider, executable, prompt, optional model, optional
 * compact_at tokens → GSD_LAUNCH_ARGV
 */
export function providerArgv(p: string, c: string, prompt: string, model = '', compact = '', session: Session = { name: '', remote: false }, advisor = ''): Result<string[]> {
  const bad = modelValidate(p, model);
  if (bad) return bad;
  // Claude only (experimental there): a stronger model the session may ask for advice. Same shape rules as a model.
  if (advisor !== '' && p !== 'claude') return fail('--advisor is Claude-only');
  const badAdvisor = modelValidate(p, advisor);
  if (badAdvisor) return fail(badAdvisor.message.replace(/^model /, 'advisor '));
  let argv = [c];
  // Claude only: the session's name (prompt box, /resume, terminal title) and Remote Control under the same name.
  // `--remote-control` takes an OPTIONAL value, so it is always given one: a bare flag would eat the prompt.
  const named = p === 'claude' && session.name !== '';
  // Claude reads the compact point only from its environment; a value the user already exported wins.
  if (compact !== '' && p === 'claude' && !process.env[COMPACT_ENV]) {
    argv = ['env', `${COMPACT_ENV}=${compact}`, c];
  }
  if (p === 'codex') argv.push(...compactCodex(compact));
  if ((p === 'claude' || p === 'codex') && model !== '' && model !== 'default') argv.push('--model', model);
  if (p === 'claude' && advisor !== '' && advisor !== 'default') argv.push('--advisor', advisor);
  if (named) argv.push('--name', session.name);
  if (named && session.remote) argv.push('--remote-control', session.name);
  argv.push(prompt);
  return { ok: true, value: argv };
}

/**
 * The one-shot, read-only gap-review run of a reviewer (gsdt-reqs review): the program, its argv,
 * the extra environment, and where the answer comes out. The prompt goes in on stdin. null = this
 * build has no run for the reviewer (agy, custom: the working agent's fallback helper reviews).
 * Codex writes its last message to the file (-o) and its stdout is dropped (gsd-core's codex lane);
 * Claude prints the answer, with only the read tools and without CLAUDE.md or memory (gsd-core's claude lane).
 */
export type ReviewerRun = { cmd: string; args: string[]; env: Record<string, string>; output: 'file' | 'stdout' };
/**
 * `room` = run in a room (gsdt-accept run, docs/plan-acceptance.md §1): `dir` is the room and the
 * caller starts the program there. The wall is harder than the gap review's: Codex gets a permission
 * profile that may read only the room, `:minimal` (what common tools need) and `readRoots` (its own
 * program folder: its file helper re-runs it), with no network — or, when the user's config sets
 * `sandbox_mode` (Codex then ignores profiles), `-s read-only` as in the gap review; Claude runs
 * `--restricted` (the file tools stay in the working folder), with no MCP server and no prompt.
 * A permission profile does not cover MCP: Codex still starts the servers of the user's own
 * config.toml, so each one named in `mcpOff` is turned off for the run with one
 * `-c mcp_servers={"<name>"={enabled=false},…}` (an inline table merges into the user's, key by
 * key: `-c mcp_servers={}` turns nothing off). Checked with codex-cli 0.170.0 (2026-12-08); the
 * wall again with codex-cli 0.177.3 (2026-12-12), where `-c` is marked deprecated: a later Codex
 * may keep the flag and drop the keys, so the owner test checks the wall before each use
 * (`roomWallCheckArgv`, built from the same `roomPermissionArgs`).
 * Without `room` the run is the gap review's, unchanged.
 */
export type ReviewerRoom = { readRoots: string[]; codexLegacy: boolean; mcpOff?: string[] };
export const ROOM_PROFILE = 'gsdt_room';
/**
 * The room's permission profile as `-c` lines: what it may read (`:minimal`, the room, `readRoots`)
 * and no network. THE one place: the reviewer's run (`reviewerRun`, which also names the profile
 * with `-c default_permissions=`) and the wall check (`roomWallCheckArgv`, which names it with `-P`)
 * both take these lines, so what is checked is what runs.
 */
export function roomPermissionArgs(dir: string, readRoots: string[]): string[] {
  const fs = [':minimal', dir, ...readRoots.filter((r) => r !== '' && r !== dir)].map((k) => `${JSON.stringify(k)}=${JSON.stringify('read')}`).join(', ');
  return ['-c', `permissions.${ROOM_PROFILE}.filesystem={${fs}}`, '-c', `permissions.${ROOM_PROFILE}.network.enabled=false`];
}
/**
 * The wall check's argv for `codex` (no model call): run `command` inside the room's profile.
 * `codex sandbox` takes the profile by name (`-P`); `codex exec` has no `-P`. Tried by hand on
 * codex-cli 0.177.3 (macOS, 2026-12-12): a file in the room is read, one outside is refused.
 */
export function roomWallCheckArgv(dir: string, readRoots: string[], command: string[]): string[] {
  return ['sandbox', '-P', ROOM_PROFILE, ...roomPermissionArgs(dir, readRoots), '-C', dir, '--', ...command];
}
export function reviewerRun(rp: string, dir: string, outFile: string, room?: ReviewerRoom): ReviewerRun | null {
  if (rp === 'codex') {
    if (room === undefined) {
      return { cmd: 'codex', args: ['exec', '--ephemeral', '-s', 'read-only', '-C', dir, '--skip-git-repo-check', '-o', outFile, '-'], env: {}, output: 'file' };
    }
    // the user's MCP servers stay off in the room (TOML basic strings: JSON's escaping is valid TOML)
    const off = [...new Set(room.mcpOff ?? [])].filter((n) => n !== '');
    const mcp = off.length > 0 ? ['-c', `mcp_servers={${off.map((n) => `${JSON.stringify(n)}={enabled=false}`).join(',')}}`] : [];
    if (room.codexLegacy) {
      return { cmd: 'codex', args: ['exec', '--ephemeral', '-s', 'read-only', ...mcp, '-C', dir, '--skip-git-repo-check', '-o', outFile, '-'], env: {}, output: 'file' };
    }
    return {
      cmd: 'codex',
      args: [
        'exec', '--ephemeral',
        '-c', `default_permissions=${JSON.stringify(ROOM_PROFILE)}`,
        ...roomPermissionArgs(dir, room.readRoots),
        ...mcp,
        '-C', dir, '--skip-git-repo-check', '-o', outFile, '-',
      ],
      env: {},
      output: 'file',
    };
  }
  if (rp === 'claude') {
    return {
      cmd: 'claude',
      args: room === undefined ? ['--tools', 'Read,Grep,Glob', '-p', '-'] : ['--restricted', '--strict-mcp-config', '--permission-prompts', 'none', '--tools', 'Read,Grep,Glob', '-p', '-'],
      env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
      output: 'stdout',
    };
  }
  return null;
}

// bash's `printf %q` (bash 5, and 3.2 with a locale set): a string holding a
// control character is written whole as $'…' (\a \b \E \f \n \r \t \v, other
// controls as \NNN octal, \\ and \'); otherwise these characters get a backslash
// (`#` only first) and everything else — non-ASCII included — passes through.
// Not replicated: bash >= 4.4 also escapes a leading `~` and no longer escapes
// `,`; the text is for people to paste and both forms are valid.
const Q_ESC = new Set(' !"$&\'()*,;<>?[\\]^`{|}'.split(''));
const Q_NAMED: Record<number, string> = { 7: 'a', 8: 'b', 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r', 27: 'E' };

/** gsd_shell_quote */
export function shellQuote(s: string): string {
  if (s === '') return "''";
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(s)) {
    let out = '';
    for (const ch of s) {
      const cp = ch.codePointAt(0) as number;
      if (cp < 0x20 || cp === 0x7f) out += `\\${Q_NAMED[cp] ?? cp.toString(8).padStart(3, '0')}`;
      else if (ch === '\\' || ch === "'") out += `\\${ch}`;
      else out += ch;
    }
    return `$'${out}'`;
  }
  let out = '';
  let i = 0;
  for (const ch of s) {
    // a leading ~ is escaped as bash >= 4.4 does (3.2 does not): `~x` pasted into a shell is a tilde expansion
    out += Q_ESC.has(ch) || ((ch === '#' || ch === '~') && i === 0) ? `\\${ch}` : ch;
    i++;
  }
  return out;
}

/** gsd_provider_render — cwd followed by argv */
export function providerRender(cwd: string, ...argv: string[]): string {
  let out = `cd ${shellQuote(cwd)} &&`;
  for (const a of argv) out += ` ${shellQuote(a)}`;
  return out;
}
