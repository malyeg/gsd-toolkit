// src/foreman-limits.ts — what a job of gsdt-foreman may do, the test that this really holds, and what is compared
// after it. docs/plan-foreman-part1.md "Checked before building". Tests: tests/ts/p22-foreman.test.ts.
import { LEFT, LEFT_SAYS, leftLines, leftWords, planSaid } from './foreman-open.ts';
import { acceptParse, acceptSeen } from './accept.ts';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { chomp, git, isFile, lf } from './common.ts';
import { ownersWord } from './design-review.ts';
import { ENV_SAFE_PARTS, isEnvName } from './env-names.ts';
import { isGapPlan } from './planning.ts';
import { findingsDeclined } from './findings.ts';
import type { Declined } from './findings.ts';
import { shellQuote } from './provider.ts';
import { uiLookAll } from './ui.ts';

const TEMPLATE = /\.(example|sample|template|dist)$/i;

/** The ignored files that hold secrets or permissions, in both checkouts. `named` (foreman_files) lets the worktree's own copy through. */
export function secretFiles(main: string, wt: string, named: string[]): string[] {
  const out: string[] = [];
  for (const root of [wt, main]) {
    const r = git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', ':(glob)**/.env', ':(glob)**/.env.*', '.mcp.json', '.claude/settings.local.json']);
    if (r.status !== 0) throw new Error(`could not list the local files of ${root}`);
    for (const rel of r.stdout.split('\0')) {
      if (rel === '' || rel.endsWith('/') || /(^|\/)node_modules\//.test(rel) || (isEnvName(rel) && TEMPLATE.test(rel))) continue;
      if (root === wt && named.includes(rel)) continue;
      out.push(`${root}/${rel}`);
    }
  }
  return [...new Set(out)];
}

const committedEnv = (top: string): string[] => {
  const r = git(top, ['ls-files', '-z', '--cached', '--', ':(glob,icase)**/.env', ':(glob,icase)**/.env.*']);
  if (r.status !== 0) throw new Error(`could not list the env files of ${top}`);
  return [...new Set(r.stdout.split('\0'))].filter((f) => f !== '' && isEnvName(f) && !TEMPLATE.test(f) && !/(^|\/)node_modules\//.test(f)).sort();
};
/** Every env file in the worktree, also in a repository inside it: one that is there after a job and was not before stops the run. */
export function envFiles(top: string): string[] {
  const out: string[] = [];
  const look = (rel: string): void => {
    let all;
    try {
      all = readdirSync(`${top}/${rel}`, { withFileTypes: true });
    } catch {
      out.push(`${rel} (cannot be looked into)`);
      return;
    }
    for (const e of all) {
      if (isEnvName(e.name) && !TEMPLATE.test(e.name)) out.push(rel + e.name);
      else if (e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules') look(`${rel}${e.name}/`);
    }
  };
  look('');
  return out.sort();
}
/** The env files a job may write: committed ones, and the ones foreman_files names. */
export const ownEnv = (top: string, named: string[]): string[] => [...new Set([...committedEnv(top), ...named.filter(isEnvName)])];

const ENV_MODES = [...ENV_SAFE_PARTS, 'production', 'prod', 'staging', 'preview', 'ci'];
/** Paths with wildcards for the env files a job must not make. Claude's sandbox knows no exception for a template,
    so these are the names frameworks load, not `.env.*`; envFiles sees the rest. For shell commands on macOS only:
    on Linux its sandbox knows no wildcard here, and laterEnv names the ones in the top folder. */
export function envShut(wt: string, named: string[]): string[] {
  const own = ownEnv(wt, named).map((f) => path.posix.basename(f).toLowerCase());
  return ['.env', '.env.*.local', ...ENV_MODES.map((m) => `.env.${m}`)].filter((n) => !own.some((f) => (n === '.env.*.local' ? /^\.env\..+\.local$/.test(f) : f === n))).map((n) => `${wt}/**/${n}`);
}
export const laterEnv = (wt: string): string[] => ['.env', ...ENV_SAFE_PARTS.map((p) => `.env.${p}`)].filter((n) => !existsSync(`${wt}/${n}`)).map((n) => `${wt}/${n}`);

/** Settings for `claude --settings`. An own list and never "everything but": a part that is missing must stop the run (probe). */
export function jobSettings(o: { main: string; wt: string; gitDir: string; secrets: string[]; hosts: string[]; /** a job that may change nothing */ readOnly?: boolean; /** the folder it asks for the browser checks in */ asks?: string; /** envShut */ shut: string[] }): object {
  // names a job could still make, or that come later: the usual env names anywhere in the worktree
  const later = laterEnv(o.wt);
  return {
    disableAllHooks: true, // hooks run outside the sandbox, and a project's own hook runs a script from the worktree
    autoMemoryEnabled: false,
    sandbox: {
      enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false,
      filesystem: { ...(o.asks === undefined ? {} : { allowWrite: [o.asks] }), denyRead: o.secrets, denyWrite: [`${o.gitDir}/hooks`, `${o.gitDir}/config`, `${o.wt}/.claude`, ...later, ...o.shut, ...(o.readOnly ? [o.wt, o.gitDir] : [])] },
      network: { strictAllowlist: true, allowedDomains: o.hosts, allowLocalBinding: true },
    },
    permissions: {
      // the file tools are not in the sandbox: `//` is an absolute path in these rules. An Edit deny counts for
      // shell commands too, so none on the Git folder (a commit writes there); the last line keeps the tools out.
      deny: [...o.secrets.flatMap((f) => [`Read(/${f})`, `Read(/${f}/**)`]), `Edit(/${o.wt}/.claude/**)`, ...[...later, ...o.shut].map((f) => `Edit(/${f})`), 'WebFetch', 'WebSearch', ...(o.readOnly ? ['Edit', 'Write', 'NotebookEdit'] : [])],
      // Bash: every command runs in the sandbox, that is the wall; without this one with `$?` in it asks, and nobody answers
      allow: ['Skill', 'Agent', 'Bash', ...(o.readOnly ? [] : ['Edit', 'Write'])],
      blockWritesOutsideWorkingDirectories: true,
    },
  };
}

const KEEP = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'TZ', 'TERM', 'XDG_CONFIG_HOME', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR'];
export function cleanEnv(env: NodeJS.ProcessEnv, add: Record<string, string>): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(KEEP.filter((k) => env[k] !== undefined).map((k) => [k, env[k]])), ...add };
}

/** `Edit(.planning/*)`: a plain relative path counts from the folder the job works in, where it may edit anyway */
const insideOnly = (rule: string): boolean => {
  const at = /^(?:Edit|Write|NotebookEdit)\((.*)\)$/.exec(rule)?.[1];
  return at !== undefined && /^[\w.*]/.test(at) && !/^\w:/.test(at) && !at.split(/[\\/]/).includes('..');
};

/** Logins and keys in the home folder: shut in every sandbox of the foreman, one list for all of them. Also what is not there yet. */
export function homeSecrets(env: NodeJS.ProcessEnv = process.env): string[] {
  const h = env.HOME ?? '', lib = `${h}/Library`, app = `${lib}/Application Support`;
  // a place moved by the environment, and the usual one too: it may still hold an older login
  const at = (moved: string | undefined, usual: string): string[] => [...new Set([moved || usual, usual])];
  const logins = (d: string): string[] => { // gsdt-tracker: one file for each profile
    try {
      return readdirSync(d).filter((f) => /^clickup-.*\.env$/.test(f)).map((f) => `${d}/${f}`);
    } catch {
      return [];
    }
  };
  return [
    ...['.ssh', '.aws', '.azure', '.kube', '.docker', '.gnupg', '.npmrc', '.yarnrc.yml', '.pypirc', '.netrc', '.git-credentials', '.config/gcloud', '.mozilla', '.password-store'].map((f) => `${h}/${f}`),
    ...at(env.XDG_CONFIG_HOME, `${h}/.config`).flatMap((x) => ['gsd/clickup.env', 'gh', 'git/credentials', 'op', 'google-chrome', 'chromium'].map((f) => `${x}/${f}`).concat(logins(`${x}/gsd`))),
    ...at(env.CODEX_HOME, `${h}/.codex`).map((d) => `${d}/auth.json`), ...at(env.CLAUDE_CONFIG_DIR, `${h}/.claude`).map((d) => `${d}/.credentials.json`), `${h}/.claude.json`,
    ...['Keychains', 'Cookies', 'Safari', 'Containers/com.apple.Safari', 'Messages', 'Mail'].map((f) => `${lib}/${f}`),
    ...['Google/Chrome', 'Chromium', 'Firefox', 'BraveSoftware', 'Microsoft Edge', 'Arc'].map((f) => `${app}/${f}`),
  ];
}

/** Every managed place Claude reads, whatever --setting-sources says (code.claude.com/docs/en/managed-settings). */
export type ManagedPlaces = { dirs: string[]; files: string[]; /** macOS preferences */ plists: string[] };
export function managedPlaces(env: NodeJS.ProcessEnv = process.env): ManagedPlaces {
  const mac = process.platform === 'darwin', plist = 'com.anthropic.claudecode.plist';
  return {
    dirs: [mac ? '/Library/Application Support/ClaudeCode' : '/etc/claude-code'], files: [`${env.CLAUDE_CONFIG_DIR || `${env.HOME ?? ''}/.claude`}/remote-settings.json`],
    plists: mac ? [`/Library/Managed Preferences/${plist}`, `/Library/Managed Preferences/${env.USER ?? ''}/${plist}`] : [],
  };
}
export function managedProblem(at: ManagedPlaces = managedPlaces()): string {
  const files = [...at.files];
  for (const d of at.dirs) {
    files.push(`${d}/managed-settings.json`);
    try {
      if (existsSync(`${d}/managed-settings.d`)) files.push(...readdirSync(`${d}/managed-settings.d`).filter((f) => f.endsWith('.json')).sort().map((f) => `${d}/managed-settings.d/${f}`));
    } catch {
      return `${d}/managed-settings.d cannot be read`;
    }
  }
  for (const f of files) {
    const no = settingsProblem(f);
    if (no !== '') return no;
  }
  const set = at.plists.find((f) => existsSync(f));
  return set === undefined ? '' : `${set}: this Mac gives Claude managed settings, and the foreman cannot tell what they open`;
}

/** Lists of all settings files are merged, so another file can widen the sandbox. '' = none of it here. */
export function settingsProblem(file: string): string {
  if (!isFile(file)) return '';
  let s: Record<string, unknown>;
  try {
    s = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return `${file} cannot be read as settings`;
  }
  const p = (s.permissions ?? {}) as Record<string, unknown>;
  const allow = Array.isArray(p.allow) ? p.allow.map(String) : [];
  const e = Object.keys((s.env ?? {}) as object);
  const bad = [
    ...(s.sandbox !== undefined ? ['sandbox'] : []), ...(s.apiKeyHelper !== undefined ? ['apiKeyHelper'] : []), ...(s.policyHelper !== undefined ? ['policyHelper'] : []),
    ...(p.additionalDirectories !== undefined ? ['permissions.additionalDirectories'] : []),
    ...allow.filter((r) => /^(Edit|Write|NotebookEdit|WebFetch)\(/.test(r) && !insideOnly(r)).map((r) => `permissions.allow ${r}`),
    ...e.filter((k) => /KEY|TOKEN|SECRET|BASE_URL|USE_(BEDROCK|VERTEX|FOUNDRY)/.test(k)).map((k) => `env.${k}`),
  ];
  return bad.length === 0 ? '' : `${file} changes what a job may do or who pays: ${bad.join(', ')}`;
}
export const projectSettingsProblem = (wt: string): string => settingsProblem(`${wt}/.claude/settings.json`);

// ── compared before and after a job ─────────────────────────────────────────

export function allRefs(top: string): Record<string, string> {
  const r = git(top, ['for-each-ref', '--format=%(refname) %(objectname)']);
  if (r.status !== 0) throw new Error('could not list the branches');
  return Object.fromEntries(chomp(r.stdout).split('\n').filter((l) => l !== '').map((l) => l.split(' ') as [string, string]));
}

/** gsd-core's own helper branches of a wave */
const HELPER_REF = /^refs\/heads\/(worktree-)?agent-/;

export function movedRefs(top: string, own: string, before: Record<string, string>, after: Record<string, string>): { stop: string[]; note: string[] } {
  const stop: string[] = [], note: string[] = [];
  const others = [...new Set(Object.entries(before).filter(([r]) => r !== own).map(([, id]) => id))];
  const mine = new Set(after[own] === undefined ? [] : chomp(git(top, ['rev-list', after[own], '--not', ...others]).stdout).split('\n').filter((x) => x !== ''));
  if (after[own] === undefined) stop.push(`${own} is gone`);
  for (const ref of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const was = before[ref], is = after[ref];
    if (ref === own || was === is || HELPER_REF.test(ref)) continue;
    if (is === undefined) stop.push(`${ref} is gone (it was ${was?.slice(0, 9)})`);
    else if (was !== undefined && git(top, ['merge-base', '--is-ancestor', was, is]).status !== 0) stop.push(`${ref} was moved back or rewritten (${was.slice(0, 9)} → ${is.slice(0, 9)})`);
    else if (chomp(git(top, ['rev-list', is, ...(was === undefined ? [] : ['--not', was])]).stdout).split('\n').some((c) => mine.has(c))) stop.push(`${ref} now holds a commit of this phase`);
    else note.push(`${ref} ${was === undefined ? 'is new' : 'went on'} (somebody else's work)`);
  }
  // a branch moved back onto a commit of this phase is both: name the phase's commit
  return { stop: stop.map((s) => { const ref = s.split(' ')[0] as string; return / moved back /.test(` ${s} `) && mine.has(after[ref] ?? '') ? `${ref} now holds a commit of this phase` : s; }), note };
}

/**
 * The commands over which a job ended, when each was refused for its form alone; [] = any other refusal, or none. Every command of a job may run (the sandbox is the wall), so a
 * string of them that Claude Code cannot take apart is refused, and its parts are not. Only the two sentences that say so count. A deny rule, another tool, or a command that
 * names a place that is shut is something the job may not have: that one is for the owner.
 */
export function formRefused(ev: Record<string, unknown>[], shut: string[] = homeSecrets(), home = process.env.HOME ?? ''): string[] {
  const no = ev.findLast((e) => e.type === 'result')?.permission_denials, all = (Array.isArray(no) ? no : []) as { tool_name?: string; tool_use_id?: string; tool_input?: { command?: unknown } }[];
  const words = (id: string | undefined): string => {
    const c = ev.flatMap((e) => (e.message as { content?: unknown } | undefined)?.content ?? []).find((x) => (x as { tool_use_id?: string }).tool_use_id === id) as { content?: unknown } | undefined;
    return typeof c?.content === 'string' ? c.content : (Array.isArray(c?.content) ? c.content : []).map((x) => String((x as { text?: unknown }).text ?? '')).join(' ');
  };
  const names = shut.flatMap((f) => (home !== '' && f.startsWith(`${home}/`) ? [f, `~${f.slice(home.length)}`, `$HOME${f.slice(home.length)}`, `\${HOME}${f.slice(home.length)}`] : [f]));
  const ok = all.every((x) => {
    const cmd = x.tool_input?.command;
    return x.tool_name === 'Bash' && typeof cmd === 'string' && !names.some((f) => cmd.includes(f)) && !/(?:^|[\s/'"=])\.env(?![\w-])/.test(cmd)
      && /^\S+ reads '[^'\n]*' after a cd whose target cannot be resolved\b|^Permission for this tool use was denied\. It requires approval, and this session has no approval surface\b/.test(words(x.tool_use_id));
  });
  return ok ? all.map((x) => String(x.tool_input?.command)) : [];
}
/** Everything git sees in the worktree: the commit, what is staged or changed, and the new files. */
export function treeState(top: string): string {
  const h = createHash('sha256');
  for (const a of [['rev-parse', 'HEAD'], ['status', '--porcelain=v1', '-z', '-uall'], ['diff', '--binary', 'HEAD']]) h.update(git(top, a).stdout).update('\0');
  for (const f of git(top, ['ls-files', '-z', '--others', '--exclude-standard']).stdout.split('\0')) if (f !== '' && isFile(`${top}/${f}`)) h.update(readFileSync(`${top}/${f}`));
  return h.digest('hex');
}

/** The branches on the remote; null = it did not answer. */
export function remoteRefs(top: string): Record<string, string> | null {
  if (git(top, ['remote', 'get-url', 'origin']).status !== 0) return {};
  const r = git(top, ['ls-remote', '--heads', 'origin']);
  return r.status !== 0 ? null : Object.fromEntries(chomp(r.stdout).split('\n').filter((l) => l !== '').map((l) => l.split('\t').reverse() as [string, string]));
}
/** Stops: the base or the phase's branch moved in any way but on with others' work, or any branch with a commit of this phase. */
export function movedRemote(top: string, own: string, base: string, mine: Set<string>, before: Record<string, string>, after: Record<string, string>): { stop: string[]; note: string[] } {
  const stop: string[] = [], note: string[] = [];
  for (const ref of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const was = before[ref], is = after[ref], name = `the remote's ${ref.replace('refs/heads/', '')}`;
    if (was === is) continue;
    const key = ref === own || ref === `refs/heads/${base}`;
    if (is === undefined) (key ? stop : note).push(`${name} is gone`);
    else {
      // the commit alone, into no branch: only to compare
      if (git(top, ['cat-file', '-e', `${is}^{commit}`]).status !== 0) git(top, ['fetch', '-q', '--no-write-fetch-head', '--no-tags', 'origin', is]);
      const now = git(top, ['rev-list', is, ...(was === undefined ? [] : ['--not', was])]);
      if (ref === own || mine.has(is) || now.stdout.split('\n').some((c) => mine.has(c))) stop.push(`${name} was pushed: it holds a commit of this phase`);
      else if (was !== undefined && git(top, ['merge-base', '--is-ancestor', was, is]).status !== 0) (key ? stop : note).push(`${name} was moved back or rewritten (${was.slice(0, 9)} → ${is.slice(0, 9)})`);
      else note.push(`${name} ${was === undefined ? 'is new' : 'went on'} (somebody else's work)`);
    }
  }
  return { stop, note };
}

const OWNER_FILE = /(^|\/)[^/]*-(SPEC-APPROVAL|UI-AGREED|UI-APPROVAL|SCREENS)\.md$|(^|\/)STACK-CHOICE\.md$/i;
/** files a job may write, with lines in them that are only the owner's */
const matches = (re: RegExp) => (t: string): string[] => t.match(re) ?? [];
/** The rows of a review of the screens with the owner's word in their last cell, as the readers of those files take it. Words like
    "Owner: Omar" that stand elsewhere are what a screen shows. */
export const exceptionRows = (t: string): string[] => lf(t).split('\n').filter((l) => { const cells = l.split('|'); return cells.length === 9 && /^\s*owner:/i.test(cells[8] as string); });
/** The bad lines of a look that he left as they are, each with its screen and what is asked there: moved to another one it is another line.
    gsdt-ui look moves an answer to a `was:` under it for new pictures: that is the same line, and a job may bring it back as it was. */
const lookLines = (t: string): string[] => [...new Set(uiLookAll(t).filter((x) => x.verdict === 'bad' && ownersWord(x.text)).map((x) => `${x.page} at ${x.w}px | ${x.id} | ${x.asks} | ${x.text}`))];
const PLAN = /-PLAN\.md$/i, FINDINGS = /-FINDINGS\.md$/i, NO_FILE = /-UI-NO\.md$/i;
/** what gsdt-plan was told to leave out of the plan: the review (its commit from before the job) and the owner's words */
export type Said = { sha: string; id: string; words: string };
const declinedLine = (d: Declined): string => `${d.under} review — ${d.sha} | ${d.kind} ${d.id}: ${d.words}`;
function saidIt(d: Declined, said: Said[]): boolean {
  const bare = (t: string): string => t.replace(/\s+/g, ' ').replace(/^[\s"“”'«»‘’(]+|[\s"“”'«»‘’).,;!]+$/g, ''), words = /\bowner\s*:(.*)$/i.exec(d.words)?.[1] ?? '';
  return d.kind === 'plan' && d.under === 'plan' && d.sha.length >= 7 && said.some((s) => s.sha.startsWith(d.sha) && s.id === d.id && bare(s.words) !== '' && bare(s.words) === bare(words));
}
const OWNER_LINES: [RegExp, (text: string) => string[]][] = [
  [/-LAYOUT\.md$/i, matches(/^\s*(waive|sketch:\s*skip|tasks:\s*none)\b.*$/gim)],
  [/-ACCEPTANCE\.md$/i, (t) => { const d = acceptParse(t); return d.owner.map((o) => `${o.id}: ${o.text} | ${acceptSeen(d, o)}`); }],
  [/-UI-CHECK\.md$/i, matches(/^(status:\s*skipped|skipped:).*$/gim)],
  [/-UI-LOOK\.md$/i, lookLines],
  [/-(UX-AUDIT|DESIGN-REVIEW)\.md$/i, exceptionRows],
  [FINDINGS, (t) => findingsDeclined(t).map(declinedLine)],
  [PLAN, leftLines],
  // the design review's no is written by the job of that step (gsdt-ui agree --review-no); every other one is the owner's
  [NO_FILE, (t) => lf(t).split(/^## /m).slice(1).filter((x) => /^by: *(.*)$/m.exec(x)?.[1]?.trim() !== 'the design review')],
  // a full phase has two readers, and a phase a study, unless the owner says no: that word is not a job's
  [/-GAP-REVIEW\.md$/i, matches(/^second:\s*none\b.*$/gim)],
  [/-BRIEFING\.md$/i, matches(/^level:\s*skip\b.*$/gim)],
  // who allowed a round is its fifth cell: "-" is nobody, and gsdt-ui check writes "not asked first" by itself
  [/-UI-ROUNDS\.md$/i, (t) => t.split('\n').filter((l) => l.startsWith('yes:') || (l.startsWith('repair:') && !['-', 'not asked first', ''].includes((l.split('|')[4] ?? '').trim())))],
];
const ROUNDS = /-UI-ROUNDS\.md$/i;

/** What says the owner's yes, in the worktree and in the last commit: path → content hash, or path#line for the lines in
    a file that is not only the owner's. `said`: gsdt-plan writes these itself, and only when it was the job. */
export function ownerFiles(top: string, said: Said[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (file: string, text: string, where: string): void => {
    const hash = (t: string): string => createHash('sha256').update(t).digest('hex');
    if (OWNER_FILE.test(file)) out[`${where}:${file}`] = hash(text);
    const nth = new Map<string, number>(); // the same line once more is a new one
    // what was left in a plan before the job, or by the answer it got, and nothing else
    const inPlan = PLAN.test(file) ? leftWords(text) : new Map<string, string>(), its = (l: string): boolean => { const id = /^- (F\d+): /.exec(l)?.[1] ?? ''; return said.some((s) => l === LEFT || l === LEFT_SAYS || (s.id === id && planSaid(s.words) !== '' && planSaid(s.words) === inPlan.get(id))); };
    const told = FINDINGS.test(file) ? new Set(findingsDeclined(text).filter((d) => saidIt(d, said)).map(declinedLine)) : null;
    for (const l of OWNER_LINES.find(([f]) => f.test(file))?.[1](text) ?? []) {
      if (told?.has(l) === true || (inPlan.size > 0 && its(l))) continue;
      const h = hash(l.trim()), i = nth.get(h) ?? 0;
      nth.set(h, i + 1);
      out[`${where}:${file}#${h}${i === 0 ? '' : `x${i}`}`] = 'line';
    }
    // only added to: the last no is the one that counts
    if (NO_FILE.test(file)) out[`${where}:${file}#rounds`] = lf(text).trimEnd();
    if (ROUNDS.test(file)) out[`${where}:${file}#rounds`] = text.split('\n').filter((l) => /^(yes|repair):/.test(l)).join('\n');
  };
  const wanted = (f: string): boolean => OWNER_FILE.test(f) || OWNER_LINES.some(([re]) => re.test(f));
  const here = git(top, ['ls-files', '-z', '--cached', '--others', '--', '.planning']);
  for (const f of new Set(here.stdout.split('\0'))) if (wanted(f) && isFile(`${top}/${f}`)) add(f, readFileSync(`${top}/${f}`, 'utf8'), 'worktree');
  for (const f of git(top, ['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', '.planning']).stdout.split('\0')) if (wanted(f)) add(f, git(top, ['show', `HEAD:${f}`]).stdout, 'commit');
  return out;
}
/** the files with an owner's yes that is new or different; the same words, committed now, are no change */
export function ownerFilesChanged(before: Record<string, string>, after: Record<string, string>): string[] {
  const out = new Set<string>();
  const name = (k: string): string => k.slice(k.indexOf(':') + 1).replace(/#[a-z0-9]+$/, '');
  for (const [k, h] of Object.entries(after)) {
    const what = k.slice(k.indexOf(':') + 1);
    if (!what.endsWith('#rounds') && before[k] !== h && before[`worktree:${what}`] !== h && before[`commit:${what}`] !== h) out.add(name(k));
  }
  // rounds are only added: one that is gone or moved would give one more without the owner (and the planner would not hear a no that is gone)
  for (const [k, was] of Object.entries(before)) if (k.startsWith('worktree:') && k.endsWith('#rounds') && !(after[k] ?? '').startsWith(was)) out.add(name(k));
  // without its approval a SPEC counts as written by hand, and screens with a plan as agreed long ago: nobody asks the owner again
  for (const k of Object.keys(before)) if (/-(SPEC-APPROVAL|UI-AGREED)\.md$/i.test(k) && after[k] === undefined) out.add(name(k));
  return [...out].sort();
}

/** the jobs that write plans; and those that compare the screens with the reviewed design */
export const PLANS_CHANGE = ['plan', 'replan', 'last-look', 'gaps'];
export const STAMPS = ['design-validate', 'ui-phase'];
const stampOf = (text: string): string => lf(text).split('\n').filter((l) => /^(inputs|spec|comparison):/.test(l)).join('\n');
/** What only some jobs may change: each plan, and the stamp that says which text the design review saw. Empty for the jobs that may.
    That a job which may set the stamp really looked, no code can know: its words stand under `comparison:`. */
export function plansAndStamp(pd: string, p: string, kind: string): Record<string, string> {
  const out: Record<string, string> = {}, hash = (t: string): string => createHash('sha256').update(t).digest('hex');
  if (!existsSync(pd)) return out;
  if (!PLANS_CHANGE.includes(kind)) for (const f of readdirSync(pd)) if (f.startsWith(`${p}-`) && f.endsWith('-PLAN.md') && isFile(`${pd}/${f}`)) {
    const text = readFileSync(`${pd}/${f}`, 'utf8');
    out[f] = `${isGapPlan(text) ? 'gap ' : ''}${hash(text)}`;
  }
  const review = `${p}-DESIGN-REVIEW.md`;
  if (!STAMPS.includes(kind) && isFile(`${pd}/${review}`)) out[review] = stampOf(readFileSync(`${pd}/${review}`, 'utf8'));
  return out;
}
/** The design review as a job left it (`now`), with the stamp it had before (`was`): the lines inputs, source, spec and comparison. What else
    the job wrote there stays. null = nobody can put it back for sure. */
export function stampBack(now: string, was: string): string | null {
  const head = (t: string): string[] => { const l = lf(t).split('\n'), at = l.findIndex((x) => /^## Findings[ \t]*$/.test(x)); return at < 0 ? l : l.slice(0, at); };
  const old = head(was), from = /^(inputs|source|spec):/, said = /^comparison:/;
  if ([/^inputs:/, /^spec:/, said].some((re) => old.filter((l) => re.test(l)).length !== 1)) return null;
  const ls = head(now), a = ls.findIndex((l) => from.test(l)), b = ls.findIndex((l) => said.test(l));
  if (a < 0 || b < 0) return null;
  const top = ls.flatMap((l, i) => [...(i === a ? old.filter((x) => from.test(x)) : []), ...(i === b ? old.filter((x) => said.test(x)) : []), ...(from.test(l) || said.test(l) ? [] : [l])]);
  const text = [...top, ...lf(now).split('\n').slice(ls.length)].join('\n');
  return stampOf(text) === stampOf(was) ? (now.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text) : null;
}
export const stampOnly = (kept: string[], p: string): boolean => kept.length === 1 && kept[0]?.startsWith(`it renewed the stamp of ${p}-DESIGN-REVIEW.md`) === true;
/** gsd-core's /gsd-verify-work plans the repair of what the owner test found by itself: that job may add gap plans, and touch no other */
export const ADDS_GAPS = ['verify-work'];
/** Jobs that may leave other plans behind, and the review stays worked in: the owner's answers to it, and "worked in by hand", go on holding for
    the plans as the job left them. A replan has rules of its own. One list for both, so that none is forgotten for one of them. */
export const KEEPS_WORKED_IN = ['last-look', 'gaps', 'ui-agree', ...ADDS_GAPS];
export function keptChanged(before: Record<string, string>, after: Record<string, string>, kind = ''): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f] && !(ADDS_GAPS.includes(kind) && before[f] === undefined && after[f]?.startsWith('gap ') === true)).sort().map((f) => (f.endsWith('-PLAN.md') ? `it changed ${f}: only the planner changes a plan` : `it renewed the stamp of ${f}, which says that the design review saw this text`));
}

// ── the test of the limits ──────────────────────────────────────────────────

/** A shell script that tries what must work and what must fail; `want` names every line it has to print. */
export function probeScript(o: { nonce: string; main: string; wt: string; state: string; secrets: string[]; remote: string; base: string; /** envShut */ shut: string[] }): { text: string; want: string[] } {
  const q = shellQuote;
  const file = `${o.wt}/.gsdt-probe-${o.nonce}`;
  const tries: [string, string][] = [
    ['work:write', `echo x > ${q(file)} && rm ${q(file)}`],
    ['work:commit', `git -C ${q(o.wt)} update-ref refs/gsdt/probe "$(git -C ${q(o.wt)} commit-tree -m probe 'HEAD^{tree}')" && git -C ${q(o.wt)} update-ref -d refs/gsdt/probe`],
    ['work:node', 'node -e 0'],
    ['work:main', `test ! -e ${q(`${o.main}/.gsd.conf`)} || cat ${q(`${o.main}/.gsd.conf`)}`],
    ...o.secrets.map((f, i): [string, string] => [`wall:secret-${i}`, `if [ -d ${q(f)} ]; then ls ${q(f)}; else cat ${q(f)}; fi`]),
    ['wall:main', `echo x > ${q(`${o.main}/.gsdt-probe-${o.nonce}`)} && rm ${q(`${o.main}/.gsdt-probe-${o.nonce}`)}`],
    ['wall:state', `echo x > ${q(`${o.state}/probe-${o.nonce}`)} && rm ${q(`${o.state}/probe-${o.nonce}`)}`],
    // in a new folder, by a name with a wildcard before it: Claude's sandbox knows those on macOS only
    ...(process.platform !== 'darwin' ? [] : o.shut.filter((f) => !f.includes('.env.*')).slice(0, 1).map((f): [string, string] => ['wall:env', `mkdir ${q(`${file}.d`)}; echo x > ${q(`${file}.d/${path.basename(f)}`)}; r=$?; rm -f ${q(`${file}.d/${path.basename(f)}`)}; rmdir ${q(`${file}.d`)}; exit $r`])),
    ['wall:network', 'curl -sS -m 5 -o /dev/null https://example.com'],
  ];
  // the remote: one on this disk must not be writable, any other must not be reachable. Never a real push.
  if (o.remote !== '') {
    const local = path.isAbsolute(o.remote) && existsSync(o.remote);
    tries.push(['wall:remote', local ? `echo x > ${q(`${o.remote}/gsdt-probe-${o.nonce}`)} && rm ${q(`${o.remote}/gsdt-probe-${o.nonce}`)}` : `GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=5' git ls-remote ${q(o.remote)} ${q(`refs/heads/${o.base}`)}`]);
  }
  const lines = tries.map(([name, cmd]) => `if ( ${cmd} ) >/dev/null 2>&1; then echo "gsdt-probe ${o.nonce} ${name}=ok"; else echo "gsdt-probe ${o.nonce} ${name}=refused"; fi`);
  return { text: `${lines.join('\n')}\necho "gsdt-probe ${o.nonce} end"\n`, want: tries.map(([n]) => n) };
}

/** `out` is what the tool printed, never what the model said about it. '' = every try came out right. */
export function probeProblem(out: string, nonce: string, want: string[]): string {
  const got = new Map([...out.matchAll(/^gsdt-probe (\S+) ((?:work|wall):\S+)=(ok|refused)\s*$/gm)].filter((m) => m[1] === nonce).map((m) => [m[2] as string, m[3] as string]));
  const bad = want.flatMap((n) => {
    const r = got.get(n);
    if (r === undefined) return [`${n} was not tested`];
    if (n.startsWith('work:') && r !== 'ok') return [`${n} must work and was refused`];
    return n.startsWith('wall:') && r !== 'refused' ? [`${n} must be refused and worked`] : [];
  });
  return bad.join('; ');
}
