// src/domain.ts — the business-analyst steps (docs/plan-gsdt-domain.md), the
// one definition, like src/ui.ts: the knowledge base `.planning/domain/` (the
// fact-line parser `domainFacts`, the sources, the fold), the two switches
// (`domainSeeded`, `domainOn`) and `domainGate`, the ONE answer to "which
// domain step is open". gsdt-flow-next, the guard, the finish gates,
// gsdt-list (through flowNext), doctor and gsdt-reqs approve ask it; no caller
// re-derives it. `gapReviewProblem` and the gap-review parser are in
// src/common.ts, next to reviewsProblem.
//
// Conventions: see the top of src/common.ts. Text is read with `\r\n` as `\n`,
// so a Windows checkout gives the same hashes and the same answers.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { base, chomp, confGet, findMain, gapReviewParse, gapReviewProblem, git, isDir, isFile, lf } from './common.ts';
import { exampleClaims, exampleOutcomes, outcomeDifferences } from './example-results.ts';
import { relUnder } from './spawn.ts';

/** The knowledge base, relative to a checkout. */
export const DOMAIN_DIR = '.planning/domain';

// ── hashes ──────────────────────────────────────────────────────────────────

/** sha256 of a text with `\r\n` read as `\n` (every hash of this feature). */
export function domainHash(text: string): string {
  return createHash('sha256').update(lf(text), 'utf8').digest('hex');
}

/** domainHash of a file's text ('' when it cannot be read). */
export function domainHashFile(file: string): string {
  try {
    return domainHash(readFileSync(file, 'utf8'));
  } catch {
    return '';
  }
}

/** `YYYY-MM-DD`, local time */
export function domainToday(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ── the fact line (the one parser; nothing else may re-parse the format) ────

export const FACT_KINDS = ['decision', 'rule', 'product', 'code'] as const;
export const FACT_STATES = ['confirmed', 'not-confirmed', 'disputed', 'replaced'] as const;
export type FactKind = (typeof FACT_KINDS)[number];
export type FactState = (typeof FACT_STATES)[number];
const KEY_RE = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;
const RESERVED_TOPICS = ['index', 'sources', 'folded'];
const DATE_RE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

export type Fact = {
  kind: FactKind;
  state: FactState;
  key: string;
  /** the key's first segment: the fact lives in `<topic>.md` */
  topic: string;
  text: string;
  source: string;
  date: string;
  verify: string;
  replaces: string;
  from: string;
  /** the line as written (trailing blanks dropped) */
  line: string;
  /** 1-based line number in its file */
  lineNo: number;
};
export type Malformed = { lineNo: number; line: string; why: string };

function validDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = parseInt(m[1] as string, 10);
  const mo = parseInt(m[2] as string, 10);
  const d = parseInt(m[3] as string, 10);
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/**
 * One line → a fact, the reason it is malformed, or null for prose (a line that does not start with `- [`).
 * Grammar (docs/plan-gsdt-domain.md §1):
 *   - [<kind>·<state>] <key> — <the fact> (<source>, <YYYY-MM-DD>[; verify: …][; replaces: …][; from: …])
 */
export function domainParseLine(line0: string, lineNo = 0): { fact: Fact } | { why: string } | null {
  const line = line0.replace(/[ \t\r]+$/, '');
  if (!line.startsWith('- [')) return null;
  const close = line.indexOf(']', 3);
  if (close < 0) return { why: 'no ] after the kind and state' };
  const ks = line.slice(3, close);
  const dot = ks.indexOf('·');
  if (dot < 0) return { why: `"${ks}": kind and state are split by · (U+00B7)` };
  const kind = ks.slice(0, dot);
  const state = ks.slice(dot + 1);
  if (!(FACT_KINDS as readonly string[]).includes(kind)) return { why: `unknown kind "${kind}" (decision, rule, product, code)` };
  if (!(FACT_STATES as readonly string[]).includes(state)) return { why: `unknown state "${state}" (confirmed, not-confirmed, disputed, replaced)` };
  if (line[close + 1] !== ' ') return { why: 'no blank after the ]' };
  const rest = line.slice(close + 2);
  const sep = rest.indexOf(' — ');
  if (sep < 0) return { why: 'no " — " (space, em dash, space) after the key' };
  const key = rest.slice(0, sep);
  if (!KEY_RE.test(key)) return { why: `bad key "${key}" (lower case a-z 0-9 -, at least two segments joined by .)` };
  const topic = key.slice(0, key.indexOf('.'));
  if (RESERVED_TOPICS.includes(topic)) return { why: `the topic "${topic}" is reserved` };
  const after = rest.slice(sep + 3);
  if (!after.endsWith(')')) return { why: 'the line does not end with the ( source, date ) group' };
  // the group the line's last ) closes
  let depth = 0;
  let open = -1;
  for (let i = after.length - 1; i >= 0; i--) {
    const c = after[i];
    if (c === ')') depth++;
    else if (c === '(') {
      depth--;
      if (depth === 0) {
        open = i;
        break;
      }
    }
  }
  if (open < 0) return { why: 'the last ) has no (' };
  if (open === 0 || after[open - 1] !== ' ') return { why: 'no blank before the ( source, date ) group' };
  const text = after.slice(0, open - 1).trim();
  if (text === '') return { why: 'the fact is empty' };
  const parts = after.slice(open + 1, -1).split('; ');
  const first = parts[0] as string;
  const comma = first.lastIndexOf(', ');
  if (comma < 0) return { why: 'no ", <date>" after the source' };
  const source = first.slice(0, comma).trim();
  const date = first.slice(comma + 2);
  if (source === '') return { why: 'the source is empty' };
  if (!validDate(date)) return { why: `"${date}" is not a date (YYYY-MM-DD)` };
  const extra: Record<string, string> = { verify: '', replaces: '', from: '' };
  const seen = new Set<string>();
  for (const p of parts.slice(1)) {
    const m = /^(verify|replaces|from): (.*\S.*)$/.exec(p);
    if (!m) return { why: `"${p}": only verify:, replaces: and from: may follow the date` };
    const k = m[1] as string;
    if (seen.has(k)) return { why: `${k}: is there twice` };
    seen.add(k);
    extra[k] = (m[2] as string).trim();
  }
  return {
    fact: {
      kind: kind as FactKind,
      state: state as FactState,
      key,
      topic,
      text,
      source,
      date,
      verify: extra.verify as string,
      replaces: extra.replaces as string,
      from: extra.from as string,
      line,
      lineNo,
    },
  };
}

/** Every fact line of a text, and the lines that start like one but do not fit. */
export function domainFacts(text: string): { facts: Fact[]; malformed: Malformed[] } {
  const facts: Fact[] = [];
  const malformed: Malformed[] = [];
  const ls = lf(text).split('\n');
  for (let i = 0; i < ls.length; i++) {
    const r = domainParseLine(ls[i] as string, i + 1);
    if (r === null) continue;
    if ('fact' in r) facts.push(r.fact);
    else malformed.push({ lineNo: i + 1, line: (ls[i] as string).replace(/[ \t\r]+$/, ''), why: r.why });
  }
  return { facts, malformed };
}

/** The line with another state. */
export function factWithState(line: string, state: FactState): string {
  return line.replace(/^- \[([a-z]+)·[a-z-]+\]/, (_m, k: string) => `- [${k}·${state}]`);
}

const normClaim = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase().replace(/\.$/, '');
/** Two lines make the same claim: key and fact text equal after trimming, collapsing blanks, lower case, no final full stop. */
export function sameClaim(a: Fact, b: Fact): boolean {
  return normClaim(a.key) === normClaim(b.key) && normClaim(a.text) === normClaim(b.text);
}

// ── a phase's DOMAIN.md ─────────────────────────────────────────────────────

export type PhaseDomain = { facts: Fact[]; malformed: Malformed[]; sources: string[]; nothing: string };

/** `<P>-DOMAIN.md`: its facts (outside `## Sources`), its new sources, or its `nothing: <why>` line. */
export function phaseDomainParse(text: string): PhaseDomain {
  const ls = lf(text).split('\n');
  const body: string[] = [];
  const sources: string[] = [];
  let nothing = '';
  let inSources = false;
  for (const l of ls) {
    if (/^## /.test(l)) {
      inSources = /^## Sources[ \t]*$/.test(l);
      body.push('');
      continue;
    }
    if (inSources) {
      body.push('');
      const m = /^- (.*\S.*)$/.exec(l);
      if (m) sources.push((m[1] as string).trim());
      continue;
    }
    const n = /^nothing:[ \t]*(.*?)[ \t]*$/.exec(l);
    if (n && nothing === '') nothing = n[1] as string;
    body.push(l);
  }
  const { facts, malformed } = domainFacts(body.join('\n'));
  return { facts, malformed, sources, nothing };
}

// ── sources ─────────────────────────────────────────────────────────────────

export type Source = {
  /** as written in SOURCES.md */
  target: string;
  /** what it is for */
  what: string;
  kind: 'url' | 'path';
  /** a URL as is; a path resolved to an absolute one */
  resolved: string;
  /** null for a URL */
  exists: boolean | null;
};

function homeDir(): string {
  return process.env.HOME || process.env.USERPROFILE || '';
}

/** A source line's target: `- <path or URL> — <what it is for>` → [target, what]. */
export function sourceTarget(entry: string): [string, string] {
  const sep = entry.indexOf(' — ');
  return sep < 0 ? [entry.trim(), ''] : [entry.slice(0, sep).trim(), entry.slice(sep + 3).trim()];
}

/**
 * The sources of SOURCES.md (the checkout's, else the main checkout's), each resolved:
 * `http(s)://` is a URL; `~/…` is under the home folder; `/…` is taken as is; anything
 * else is relative — the checkout first, then the main checkout (a source may be
 * git-ignored, and a phase worktree has no ignored files).
 */
export function domainSources(checkout: string): Source[] {
  const main = findMain(checkout) || checkout;
  let text: string | null = null;
  for (const dir of [checkout, main]) {
    try {
      text = readFileSync(`${dir}/${DOMAIN_DIR}/SOURCES.md`, 'utf8');
      break;
    } catch {
      // the next
    }
  }
  if (text === null) return [];
  const out: Source[] = [];
  for (const l of lf(text).split('\n')) {
    const m = /^- (.*\S.*)$/.exec(l);
    if (!m) continue;
    const [target, what] = sourceTarget(m[1] as string);
    if (target === '') continue;
    if (/^https?:\/\//i.test(target)) {
      out.push({ target, what, kind: 'url', resolved: target, exists: null });
      continue;
    }
    let resolved: string;
    if (target === '~' || target.startsWith('~/')) resolved = path.join(homeDir(), target.slice(1));
    else if (path.isAbsolute(target)) resolved = target;
    else {
      const here = path.join(checkout, target);
      const there = path.join(main, target);
      resolved = existsSync(here) || !existsSync(there) ? here : there;
    }
    out.push({ target, what, kind: 'path', resolved, exists: existsSync(resolved) });
  }
  return out;
}

// ── the two switches ────────────────────────────────────────────────────────

/**
 * Is the repo seeded? `.planning/domain/INDEX.md` is on the base branch (origin's, else the local one),
 * read as uiExempt reads the base. A dirty or uncommitted INDEX.md in the main checkout does not count.
 */
export function domainSeeded(main: string, env?: NodeJS.ProcessEnv): boolean {
  if (main === '' || !isDir(main)) return false;
  const b = base(main, env);
  if (b === '') return false;
  for (const ref of [`refs/remotes/origin/${b}`, `refs/heads/${b}`]) {
    if (git(main, ['cat-file', '-e', `${ref}:${DOMAIN_DIR}/INDEX.md`], { env }).status === 0) return true;
  }
  return false;
}

/**
 * Do the domain steps run in this checkout? Its HEAD has `.planning/domain/INDEX.md` (a worktree
 * branched before the seed has nothing to read and is left alone), and the MAIN checkout's .gsd.conf
 * does not say `study = off` (policy is read from main, as the guard reads `flow`).
 */
export function domainOn(checkout: string, env?: NodeJS.ProcessEnv): boolean {
  const main = findMain(checkout, env) || checkout;
  if (confGet(main, 'study') === 'off') return false;
  return git(checkout, ['cat-file', '-e', `HEAD:${DOMAIN_DIR}/INDEX.md`], { env }).status === 0;
}

// ── the seed: in flight, or still to do ─────────────────────────────────────

/** A seed in flight: its `batch-*-domain-seed` branch and that branch's worktree ('' = none here). */
export type SeedInFlight = { br: string; wt: string };

/** The seed that is in flight (one at a time: gsdt-domain seed refuses a second), or null. */
export function domainSeedInFlight(main: string, env?: NodeJS.ProcessEnv): SeedInFlight | null {
  const r = git(main, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/batch-*-domain-seed'], { env });
  const br = chomp(r.stdout).split('\n').filter((b) => b !== '')[0];
  if (br === undefined) return null;
  let w = '';
  let wt = '';
  for (const line of git(main, ['worktree', 'list', '--porcelain'], { env }).stdout.split('\n')) {
    if (line.startsWith('worktree ')) w = line.slice(9);
    if (line === `branch refs/heads/${br}`) wt = w;
  }
  return { br, wt };
}

/**
 * The seed's report (missing, wrong, better: the roadmap held against what the seed learned), committed
 * with the seed. Its upper-case name is never a topic file (`isTopicFile`), so the fact parser, status'
 * "lines that do not fit", the fold and the sources never read it.
 */
export const SEED_REPORT = `${DOMAIN_DIR}/SEED-REPORT.md`;

/**
 * Where the seed's report is: on the base (the seed landed; the path in the main checkout), else in the
 * worktree of the seed in flight (it did not land); '' = none.
 */
export function domainSeedReport(main: string, env?: NodeJS.ProcessEnv): string {
  const b = base(main, env);
  if (b !== '') {
    for (const ref of [`refs/remotes/origin/${b}`, `refs/heads/${b}`]) {
      if (git(main, ['cat-file', '-e', `${ref}:${SEED_REPORT}`], { env }).status === 0) return `${main}/${SEED_REPORT}`;
    }
  }
  const f = domainSeedInFlight(main, env);
  if (f !== null && f.wt !== '' && isFile(`${f.wt}/${SEED_REPORT}`)) return `${f.wt}/${SEED_REPORT}`;
  return '';
}

/** The warning of a set-up repo that is not seeded (doctor T092, gsdt-start, gsdt-init's end): what is lost … */
export const SEED_MISSING = 'no knowledge base: phases skip the business steps (study, draft, review, approve, keep)';
/** … and the fix */
export const SEED_FIX = 'gsdt-domain seed  (once, in the main checkout; or study = off in .gsd.conf to never)';

/**
 * Does this repo still need its seed? THE answer for doctor (T092), gsdt-start and gsdt-init:
 * `seed` = it has a `.planning/ROADMAP.md` that is committed on the base, the base is not seeded, `study` is not `off` and no seed
 * is in flight; `resume` = all that, but a seed is in flight; null = nothing to say.
 */
export function domainSeedNeed(main: string, env?: NodeJS.ProcessEnv): ({ need: 'seed' } | ({ need: 'resume' } & SeedInFlight)) | null {
  if (main === '' || !isFile(`${main}/.planning/ROADMAP.md`)) return null;
  if (confGet(main, 'study') === 'off') return null;
  if (domainSeeded(main, env)) return null;
  // `.planning/` is not committed on the base (GSD's commit_docs = false): the seed would refuse, so
  // naming it helps nobody
  const b = base(main, env);
  if (b === '' || ![`refs/remotes/origin/${b}`, `refs/heads/${b}`].some((ref) => git(main, ['cat-file', '-e', `${ref}:.planning/ROADMAP.md`], { env }).status === 0)) return null;
  const f = domainSeedInFlight(main, env);
  return f === null ? { need: 'seed' } : { need: 'resume', ...f };
}

// ── the gate (docs/plan-gsdt-domain.md §3) ──────────────────────────────────

export type DomainStep = 'study' | 'draft' | 'gap-review' | 'approve' | 'keep';
export const DOMAIN_STEPS: DomainStep[] = ['study', 'draft', 'gap-review', 'approve', 'keep'];

export type DomainGate = {
  /** the open step ('' = none) */
  step: DomainStep | '';
  /** the row of the table that decided it (0–12) */
  row: number;
  /** what is open, in a few words */
  why: string;
  /** every domain step still to come, in order, the open one first (for --all) */
  rest: DomainStep[];
  /** the briefing's level ('' = no valid briefing) */
  level: string;
  /** a `full` phase whose review has no `second:` line yet */
  needSecond: boolean;
  /** a review that counts is there (gap-review: then the open part is the answers or the second review) */
  reviewCounts: boolean;
  /** phase files that are git-ignored: they close no step */
  ignored: string[];
};

/** The briefing's `level:` (and `reason:` for a skip), from its first lines. */
export function briefingLevel(file: string): { level: string; reason: string } {
  let t: string;
  try {
    t = lf(readFileSync(file, 'utf8'));
  } catch {
    return { level: '', reason: '' };
  }
  let level = '';
  let reason = '';
  for (const l of t.split('\n').slice(0, 15)) {
    const m = /^level:[ \t]*(\S*)[ \t]*$/.exec(l);
    if (m && level === '') level = m[1] as string;
    const r = /^reason:[ \t]*(.*?)[ \t]*$/.exec(l);
    if (r && reason === '') reason = r[1] as string;
  }
  return { level, reason };
}

/** a `key: value` line's value ('' when none) */
export function fileKey(file: string, key: string): string {
  let t: string;
  try {
    t = lf(readFileSync(file, 'utf8'));
  } catch {
    return '';
  }
  const re = new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`);
  for (const l of t.split('\n')) {
    const m = re.exec(l);
    if (m) return m[1] as string;
  }
  return '';
}

function names(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** a plain `*-SPEC.md` (not `-AI-SPEC.md` / `-UI-SPEC.md`): what gsd-core takes as locked requirements */
export function plainSpecs(pd: string): string[] {
  return names(pd).filter((n) => n.endsWith('-SPEC.md') && !n.endsWith('-AI-SPEC.md') && !n.endsWith('-UI-SPEC.md') && isFile(`${pd}/${n}`));
}

/** Is a file git-ignored in this checkout? (it would be lost when the worktree is removed) */
export function gitIgnored(checkout: string, file: string): boolean {
  return git(checkout, ['check-ignore', '-q', '--', file]).status === 0;
}

/** `<P>-DOMAIN.md` closes `keep`: there, not ignored, no malformed line, and it says something. ('' = ok) */
export function domainFileProblem(checkout: string, file: string): string {
  const name = path.basename(file);
  if (!isFile(file)) return `no ${name}`;
  if (gitIgnored(checkout, file)) return `${name} is git-ignored: it would be lost with the worktree`;
  let t = '';
  try {
    t = readFileSync(file, 'utf8');
  } catch {
    return `${name} cannot be read`;
  }
  const d = phaseDomainParse(t);
  if (d.malformed.length > 0) {
    const m = d.malformed[0] as Malformed;
    return `${name}:${m.lineNo} is not a fact line (${m.why})${d.malformed.length > 1 ? ` (and ${d.malformed.length - 1} more)` : ''}`;
  }
  if (d.facts.length === 0 && d.sources.length === 0 && d.nothing === '') return `${name} holds no fact, no source and no "nothing: <why>" line`;
  return '';
}

/**
 * domainGate — THE answer to "which domain step is open" for the phase folder `pd` (prefix `P`) in
 * `checkout`. First match wins (docs/plan-gsdt-domain.md §3, rows 0–12).
 */
export function domainGate(checkout: string, pd: string, P: string, env?: NodeJS.ProcessEnv): DomainGate {
  const g: DomainGate = { step: '', row: 0, why: '', rest: [], level: '', needSecond: false, reviewCounts: false, ignored: [] };
  if (!domainOn(checkout, env)) return g; // row 0
  const f = (suffix: string): string => `${pd}/${P}-${suffix}`;
  const present = (suffix: string): boolean => {
    if (!isFile(f(suffix))) return false;
    if (gitIgnored(checkout, f(suffix))) {
      g.ignored.push(`${P}-${suffix}`);
      return false;
    }
    return true;
  };
  const ign = (): string => (g.ignored.length > 0 ? ` (${g.ignored.join(', ')} is git-ignored: it closes no step, it would be lost with the worktree)` : '');
  const planRe = new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  const hasPlan = names(pd).some((n) => planRe.test(n) && isFile(`${pd}/${n}`));
  const hasContext = present('CONTEXT.md');
  const discussStarted = hasContext || isFile(f('DISCUSS-CHECKPOINT.json')) || hasPlan;

  const keepProblem = domainFileProblem(checkout, f('DOMAIN.md'));
  if (keepProblem !== '' && isFile(f('DOMAIN.md')) && gitIgnored(checkout, f('DOMAIN.md'))) g.ignored.push(`${P}-DOMAIN.md`);
  const restFrom = (s: DomainStep): DomainStep[] => {
    const chain = DOMAIN_STEPS.slice(DOMAIN_STEPS.indexOf(s), 4);
    return keepProblem !== '' ? [...chain, 'keep'] : chain;
  };
  const open = (row: number, step: DomainStep, why: string, rest?: DomainStep[]): DomainGate => {
    g.row = row;
    g.step = step;
    g.why = `${why}${ign()}`;
    g.rest = rest ?? restFrom(step);
    return g;
  };

  // the briefing: a level line, and a reason for a skip; one without them is no briefing
  const briefing = present('BRIEFING.md');
  const bl = briefing ? briefingLevel(f('BRIEFING.md')) : { level: '', reason: '' };
  let badBriefing = '';
  if (briefing && !['light', 'targeted', 'full', 'skip'].includes(bl.level)) badBriefing = `${P}-BRIEFING.md has no level: line (light, targeted, full or skip)`;
  else if (briefing && bl.level === 'skip' && bl.reason === '') badBriefing = `${P}-BRIEFING.md says level: skip without a reason: line`;
  if (!briefing || badBriefing !== '') {
    // a study taken away does not take the yes away
    if (discussStarted && isFile(f('SPEC.md')) && isFile(f('SPEC-APPROVAL.md')) && !hasPlan && domainHashFile(f('SPEC.md')) !== fileKey(f('SPEC-APPROVAL.md'), 'spec')) return open(5, 'approve', `${P}-SPEC.md changed after the approval: show the user what changed and ask again`, ['approve']);
    if (discussStarted) {
      g.row = 1; // the phase does not take part; never pulled back
      return g;
    }
    return open(2, 'study', badBriefing || `no ${P}-BRIEFING.md: the agent studies the field first`);
  }
  g.level = bl.level;
  if (bl.level === 'skip') {
    g.row = 3;
    return g;
  }

  const draft = present('REQS-DRAFT.md');
  const approval = present('SPEC-APPROVAL.md');
  const spec = present('SPEC.md');
  // row 4: the publish was cut short
  if (approval && draft && !spec) return open(4, 'approve', `${P}-SPEC-APPROVAL.md is written but the draft was not renamed to ${P}-SPEC.md: run gsdt-reqs approve again`);
  // row 5: the SPEC changed after the yes, before the first PLAN
  if (spec && approval && !hasPlan && domainHashFile(f('SPEC.md')) !== fileKey(f('SPEC-APPROVAL.md'), 'spec')) {
    return open(5, 'approve', `${P}-SPEC.md changed after the approval: show the user what changed and ask again`, keepProblem !== '' ? ['approve', 'keep'] : ['approve']);
  }
  const ownSpec = !approval && !draft && plainSpecs(pd).length > 0;
  const keepRow = (): DomainGate => {
    if (hasContext && keepProblem !== '') return open(11, 'keep', keepProblem, ['keep']);
    g.row = 12;
    if (keepProblem !== '' && !hasContext) g.rest = ['keep'];
    return g;
  };
  if (hasPlan) return keepRow();
  if ((spec && approval) || ownSpec) return keepRow();
  if (!draft) {
    if (!hasContext) return open(8, 'draft', `no ${P}-REQS-DRAFT.md: the agent writes the requirements`);
    return keepRow(); // discuss started straight after the study: no draft step
  }
  // rows 9 and 10: a draft waits
  const reviewFile = f('GAP-REVIEW.md');
  let reviewWhy = '';
  if (!present('GAP-REVIEW.md')) reviewWhy = isFile(reviewFile) ? `${P}-GAP-REVIEW.md is git-ignored` : `no ${P}-GAP-REVIEW.md: run gsdt-reqs review`;
  else reviewWhy = gapReviewProblem(reviewFile) ?? '';
  if (reviewWhy !== '') return open(9, 'gap-review', reviewWhy);
  g.reviewCounts = true;
  let text = '';
  try {
    text = readFileSync(reviewFile, 'utf8');
  } catch {
    // counted above
  }
  const rv = gapReviewParse(text);
  if (bl.level === 'full' && !rv.header.has('second')) {
    g.needSecond = true;
    return open(9, 'gap-review', 'a full phase gets a second review (or a second: none — <why> line)');
  }
  const ids = rv.parts.flatMap((p) => p.findings);
  const unanswered = [...new Set(ids)].filter((n) => !rv.answers.has(n));
  if (unanswered.length > 0) {
    return open(9, 'gap-review', `finding(s) without an answer line under ## Answers: ${unanswered.map((n) => `G${n}`).join(', ')}`);
  }
  // an answer that says the finding is real (or partly) means the draft was fixed: a draft
  // byte-identical to the reviewed one (the header's draft: hash) was not
  const fixed = [...new Set(ids)].filter((n) => rv.answers.get(n) === 'real' || rv.answers.get(n) === 'partly').sort((a, b) => a - b);
  if (fixed.length > 0 && domainHashFile(f('REQS-DRAFT.md')) === (rv.header.get('draft') ?? '')) {
    const which = fixed.map((n) => `G${n}`).join(', ');
    return open(9, 'gap-review', `${which} ${fixed.length === 1 ? 'is' : 'are'} answered real or partly, but ${P}-REQS-DRAFT.md is unchanged since the review: fix the draft, or answer wrong — <why>`);
  }
  return open(10, 'approve', `the draft is reviewed and answered: show the user ${P}-REQS-SHEET.md and ask for the yes`);
}

/** The step's position in the flow: before discuss (study … approve) or after it (keep). */
export const domainBeforeDiscuss = (s: DomainStep | ''): boolean => s !== '' && s !== 'keep';

// ── the worked examples of a SPEC (EX-<n>), and what names them ─────────────
//
// A worked example of `<P>-SPEC.md` that carries an id is threaded through the plan and the tests:
// a plan names it with the outcome it expects, a test names it. The line shape (the skill's draft
// part): `- EX-<n>: <the example, names and numbers> — not: <the rejected outcome>` (a list item;
// `**EX-<n>**` and a table row whose first cell is `EX-<n>` are read too). The fact-line parser
// ignores it (it reads only `- [` lines), and gsd-core reads it as plain text. A SPEC with no id —
// every phase from before, and one with nothing to pin — gives an empty list: nothing applies.

/** a worked example of a SPEC: `EX-<n>`, its text, its line (1-based) */
export type SpecExample = { id: string; text: string; lineNo: number };

const EX_LIST_RE = /^[ \t]*(?:[-*+]|[0-9]+\.)[ \t]+(?:\*\*)?(EX-[0-9]+)(?:\*\*)?[ \t]*(?::|—|–|-)[ \t]*(.*?)[ \t]*$/;
const EX_ROW_RE = /^[ \t]*\|[ \t]*(?:\*\*)?(EX-[0-9]+)(?:\*\*)?[ \t]*\|(.*)$/;

/**
 * The id as a whole word: `EX-1` never matches `EX-10`, `EX-1a` or `TEX-1`; it matches `EX-1.`,
 * `(EX-1)`, `EX-1,` and a YAML list item. Case as written (upper case).
 */
export function exampleIdRe(id: string): RegExp {
  return new RegExp(`(?<![A-Za-z0-9_-])${id.replace(/[-]/g, '\\-')}(?![0-9A-Za-z_])`);
}

/** The worked examples of a SPEC's text, in order; an id written twice counts once (the first). */
export function specExamples(specText: string): SpecExample[] {
  const out: SpecExample[] = [];
  const seen = new Set<string>();
  let fence = false;
  const ls = lf(specText).split('\n');
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i] as string;
    if (/^[ \t]*(```|~~~)/.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    let id = '';
    let text = '';
    const m = EX_LIST_RE.exec(l);
    if (m) {
      id = m[1] as string;
      text = m[2] as string;
    } else {
      const r = EX_ROW_RE.exec(l);
      if (!r) continue;
      id = r[1] as string;
      text = (r[2] as string)
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c !== '')
        .join(' — ');
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, text, lineNo: i + 1 });
  }
  return out;
}

export type ExampleCover = SpecExample & {
  /** the plans that name it (`03-02` for `03-02-PLAN.md`) */
  plans: string[];
  /** test files outside `.planning/` that reference the example */
  tests: string[];
  /** completed manual check with the reviewer's name ('' = none) */
  byHand: string;
};
export type ExampleCoverage = {
  examples: ExampleCover[];
  /** a plan of the phase has a SUMMARY: the build started */
  executed: boolean;
  /** the ids no plan names */
  noPlan: string[];
  /** the ids with neither a test reference nor a completed manual check */
  noTest: string[];
  mismatches: string[];
  planMismatches: string[];
  /** the plan file of each of planMismatches */
  mismatchFile: Map<string, string>;
};

const TEST_DIR_RE = /^(?:tests?|specs?|__tests__|e2e|cypress)$/i;
const TEST_FILE_RE = /(?:^test[_.-]|[_.-](?:test|spec|tests)\.)/i;
const CAMEL_TEST_FILE_RE = /(?:^Test[A-Z0-9]|(?:Tests?|Spec)\.)/;
const TEST_SOURCE_RE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|php|java|kts?|scala|cs|fs|swift|dart|sh|bats|feature|robot|exs|r)$/i;
const TEST_SUPPORT_DIR_RE = /^(?:fixtures?|__fixtures__|__snapshots__|mocks?|__mocks__|helpers?|support|testdata)$/i;
const PENDING_TEST_RE = /\b(?:TODO|FIXME|pending|skipped)\s*:|\.(?:skip|todo|fixme)\s*\(/i;

function exampleTestFile(file: string, extraGlobs: string[]): boolean {
  if (extraGlobs.some((glob) => path.posix.matchesGlob(file, glob))) return true;
  const parts = file.split('/');
  const name = parts.pop() ?? '';
  return TEST_SOURCE_RE.test(name) && !parts.some((part) => TEST_SUPPORT_DIR_RE.test(part)) &&
    (TEST_FILE_RE.test(name) || CAMEL_TEST_FILE_RE.test(name) ||
      parts.some((part) => TEST_DIR_RE.test(part)) || /\.bats$/i.test(name));
}

/** The explicit result keeps planned manual checks from counting as completed. */
const MANUAL_EXAMPLE_RE = /^\s*(?:[-*+]|[0-9]+\.)\s+(?:\[x\]\s+)?(?:\*\*)?(EX-[0-9]+)(?:\*\*)?\s*:\s*checked by hand by\s+(?=[\p{L}\p{N}])([^,\n]+)(?:,.*)?$/iu;

/**
 * exampleCoverage — THE answer to "which worked examples of `<P>-SPEC.md` have no plan and no test",
 * for the phase folder `pd` in `checkout`. gsdt-reqs examples, gsdt-flow-next's notes and the
 * guard's strict execute rule ask it. A plan names an id anywhere in the file (body or frontmatter);
 * a test reference comes from a conventional or configured test file. Git ignores apply to
 * untracked files. A completed manual check is recorded in `<P>-VALIDATION.md`.
 */
export function exampleCoverage(checkout: string, pd: string, P: string): ExampleCoverage {
  const cov: ExampleCoverage = { examples: [], executed: false, noPlan: [], noTest: [], mismatches: [], planMismatches: [], mismatchFile: new Map() };
  let spec = '';
  try {
    spec = readFileSync(`${pd}/${P}-SPEC.md`, 'utf8');
  } catch {
    return cov;
  }
  const exs = specExamples(spec);
  if (exs.length === 0) return cov;
  const read = (f: string): string => {
    try {
      return lf(readFileSync(f, 'utf8'));
    } catch {
      return '';
    }
  };
  const planRe = new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  const plans = names(pd)
    .filter((n) => planRe.test(n) && isFile(`${pd}/${n}`))
    .map((n) => {
      const stem = n.slice(0, -'-PLAN.md'.length);
      if (isFile(`${pd}/${stem}-SUMMARY.md`)) cov.executed = true;
      return { id: stem, text: read(`${pd}/${n}`) };
    });
  const extraGlobs = confGet(checkout, 'example_test_files').split(',').map((glob) => glob.trim()).filter(Boolean);
  // Search tests outside .planning/, with the same tracked/untracked rules as the working tree.
  const hits: [string, string][] = [];
  const g = git(checkout, ['grep', '-I', '-z', '--untracked', '-E', '-e', 'EX-[0-9]', '--', '.', ':(exclude).planning']);
  if (g.status === 0) {
    for (const l of g.stdout.split('\n')) {
      const z = l.indexOf('\0');
      const file = l.slice(0, z);
      const line = l.slice(z + 1);
      if (z > 0 && exampleTestFile(file, extraGlobs) && !PENDING_TEST_RE.test(line)) hits.push([file, line]);
    }
  }
  const checkedByHand = new Map<string, string>();
  let fence = false;
  for (const line of read(`${pd}/${P}-VALIDATION.md`).split('\n')) {
    if (/^[ \t]*(?:```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const match = MANUAL_EXAMPLE_RE.exec(line);
    if (match?.[1] && match[2] && !/^(?:todo|tbd|pending|n\/a)$/i.test(match[2].trim())) {
      if (!checkedByHand.has(match[1])) checkedByHand.set(match[1], line.trim());
    }
  }
  const expected = new Map(exs.map((ex) => [ex.id, exampleOutcomes(ex.text)]));
  if ([...expected.values()].some((fields) => fields.length > 0)) {
    // EX identifiers restart in each phase. An unqualified test claim must
    // identify one example among the phase specs in this checkout.
    const repeated = new Set<string>();
    const phases = path.dirname(pd);
    for (const sibling of names(phases)) {
      const dir = path.join(phases, sibling);
      if (path.resolve(dir) === path.resolve(pd)) continue;
      for (const file of plainSpecs(dir)) {
        for (const other of specExamples(read(path.join(dir, file)))) repeated.add(other.id);
      }
    }
    const compare = (file: string, line: string, plan: boolean): void => {
      for (const claim of exampleClaims(line)) {
        if (claim.phase && claim.phase !== P) continue;
        if (!plan && !claim.phase && repeated.has(claim.id)) continue;
        for (const difference of outcomeDifferences(expected.get(claim.id) ?? [], claim.outcomes)) {
          const message = `${claim.id} in ${file}: ${difference}`;
          if (!cov.mismatches.includes(message)) cov.mismatches.push(message);
          if (plan && !cov.planMismatches.includes(message)) { cov.planMismatches.push(message); cov.mismatchFile.set(message, file); }
        }
      }
    };
    for (const plan of plans) {
      for (const line of plan.text.split('\n')) compare(`${plan.id}-PLAN.md`, line, true);
    }
    for (const [file, line] of hits) compare(file, line, false);
  }
  for (const ex of exs) {
    const re = exampleIdRe(ex.id);
    const tests = [...new Set(hits.filter(([, line]) => re.test(line) &&
      exampleClaims(line).some((claim) => claim.id === ex.id && (!claim.phase || claim.phase === P)))
      .map(([file]) => file))].sort();
    const byHand = checkedByHand.get(ex.id) ?? '';
    const c: ExampleCover = { ...ex, plans: plans.filter((p) => re.test(p.text)).map((p) => p.id), tests, byHand };
    cov.examples.push(c);
    if (c.plans.length === 0) cov.noPlan.push(ex.id);
    if (tests.length === 0 && byHand === '') cov.noTest.push(ex.id);
  }
  return cov;
}

// ── the knowledge base's files ──────────────────────────────────────────────

/** The topic files of `.planning/domain/` (not INDEX.md, SOURCES.md), as [name, text]; from a ref, or the disk. */
export function domainTopicFiles(checkout: string, ref = ''): [string, string][] {
  const out: [string, string][] = [];
  if (ref !== '') {
    const r = git(checkout, ['ls-tree', '--name-only', `${ref}:${DOMAIN_DIR}`]);
    if (r.status !== 0) return out;
    for (const n of chomp(r.stdout).split('\n').sort()) {
      if (!isTopicFile(n)) continue;
      const s = git(checkout, ['show', `${ref}:${DOMAIN_DIR}/${n}`]);
      if (s.status === 0) out.push([n, lf(s.stdout)]);
    }
    return out;
  }
  for (const n of names(`${checkout}/${DOMAIN_DIR}`)) {
    if (!isTopicFile(n) || !isFile(`${checkout}/${DOMAIN_DIR}/${n}`)) continue;
    try {
      out.push([n, lf(readFileSync(`${checkout}/${DOMAIN_DIR}/${n}`, 'utf8'))]);
    } catch {
      // unreadable: left out
    }
  }
  return out;
}

const isTopicFile = (n: string): boolean => n.endsWith('.md') && n !== 'INDEX.md' && n !== 'SOURCES.md' && /^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(n);

export type DomainState = {
  facts: (Fact & { file: string })[];
  malformed: (Malformed & { file: string })[];
  /** a fact whose key is not its file's topic */
  misplaced: (Fact & { file: string })[];
};

/** Every fact of the knowledge base (the disk, or a ref). */
export function domainRead(checkout: string, ref = ''): DomainState {
  const st: DomainState = { facts: [], malformed: [], misplaced: [] };
  for (const [n, text] of domainTopicFiles(checkout, ref)) {
    const file = `${DOMAIN_DIR}/${n}`;
    const { facts, malformed } = domainFacts(text);
    for (const fct of facts) {
      st.facts.push({ ...fct, file });
      if (`${fct.topic}.md` !== n) st.misplaced.push({ ...fct, file });
    }
    for (const m of malformed) st.malformed.push({ ...m, file });
  }
  return st;
}

/** The FOLDED list: the content hashes of the phase files already folded in. */
export function foldedHashes(checkout: string, ref = ''): Set<string> {
  let t = '';
  if (ref !== '') {
    const r = git(checkout, ['show', `${ref}:${DOMAIN_DIR}/FOLDED`]);
    t = r.status === 0 ? r.stdout : '';
  } else {
    try {
      t = readFileSync(`${checkout}/${DOMAIN_DIR}/FOLDED`, 'utf8');
    } catch {
      t = '';
    }
  }
  const s = new Set<string>();
  for (const l of lf(t).split('\n')) {
    const m = /^([0-9a-f]{64})\s/.exec(l);
    if (m) s.add(m[1] as string);
  }
  return s;
}

const PHASE_DOMAIN_RE = /^\.planning\/(phases\/[^/]+|milestones\/[^/]+-phases\/[^/]+)\/[^/]*-DOMAIN\.md$/;

/** The `*-DOMAIN.md` files of a ref (phases and archived milestones) whose hash is not in FOLDED: [path, text, hash]. */
export function domainUnfolded(checkout: string, ref = 'HEAD'): [string, string, string][] {
  const r = git(checkout, ['ls-tree', '-r', '--name-only', ref, '--', '.planning/phases', '.planning/milestones']);
  if (r.status !== 0) return [];
  const done = foldedHashes(checkout, ref);
  const out: [string, string, string][] = [];
  for (const p of chomp(r.stdout).split('\n').sort()) {
    if (!PHASE_DOMAIN_RE.test(p)) continue;
    const s = git(checkout, ['show', `${ref}:${p}`]);
    if (s.status !== 0) continue;
    const h = domainHash(s.stdout);
    if (!done.has(h)) out.push([p, lf(s.stdout), h]);
  }
  return out;
}

// ── the fold (docs/plan-gsdt-domain.md §8) ──────────────────────────────────

export type FoldResult = {
  ok: boolean;
  /** the phase files folded in */
  files: string[];
  added: number;
  changed: number;
  /** keys that became disputed */
  clashes: string[];
  /** `path:line — why` of skipped lines */
  malformed: string[];
  /** the fold commit ('' = none) */
  commit: string;
  /** why it failed (ok = false) */
  error: string;
};

type TopicDoc = { name: string; lines: string[]; isNew: boolean; dirty: boolean };

/**
 * Fold every phase file of HEAD not yet in FOLDED into the topic files, and commit exactly
 * `.planning/domain/` (nothing else the user staged). Run under the checkout lock, on the base.
 * It never pushes. A failed write or commit puts `.planning/domain/` back as HEAD has it.
 * `failAt` is for the tests only.
 */
export function domainFold(checkout: string, opts: { commit?: boolean; message?: string; failAt?: 'write' | 'commit' } = {}): FoldResult {
  const res: FoldResult = { ok: true, files: [], added: 0, changed: 0, clashes: [], malformed: [], commit: '', error: '' };
  if (git(checkout, ['cat-file', '-e', `HEAD:${DOMAIN_DIR}/INDEX.md`]).status !== 0) return res; // not seeded: nothing to fold into
  const todo = domainUnfolded(checkout, 'HEAD');
  if (todo.length === 0) return res;
  const dirty = chomp(git(checkout, ['status', '--porcelain', '--untracked-files=all', '--', DOMAIN_DIR]).stdout);
  if (dirty !== '') return { ...res, ok: false, error: `${DOMAIN_DIR}/ has uncommitted changes — commit or drop them first` };

  const dir = `${checkout}/${DOMAIN_DIR}`;
  const docs = new Map<string, TopicDoc>();
  const doc = (topic: string): TopicDoc => {
    let d = docs.get(topic);
    if (d === undefined) {
      const file = `${dir}/${topic}.md`;
      let t: string | null = null;
      try {
        t = lf(readFileSync(file, 'utf8'));
      } catch {
        t = null;
      }
      const lines = t === null ? [`# ${topic}`, ''] : t.split('\n');
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      d = { name: topic, lines, isNew: t === null, dirty: false };
      docs.set(topic, d);
    }
    return d;
  };
  const sourceLines: string[] = [];
  let sourcesText = '';
  try {
    sourcesText = lf(readFileSync(`${dir}/SOURCES.md`, 'utf8'));
  } catch {
    sourcesText = '';
  }
  const knownSources = new Set(
    sourcesText
      .split('\n')
      .map((l) => /^- (.*\S.*)$/.exec(l))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => sourceTarget(m[1] as string)[0]),
  );

  for (const [p, text] of todo) {
    res.files.push(p);
    const pdm = phaseDomainParse(text);
    for (const m of pdm.malformed) res.malformed.push(`${p}:${m.lineNo} — ${m.why}`);
    for (const s of pdm.sources) {
      const [target] = sourceTarget(s);
      if (target === '' || knownSources.has(target)) continue;
      knownSources.add(target);
      sourceLines.push(`- ${s}`);
    }
    for (const inc of pdm.facts) {
      const d = doc(inc.topic);
      const existing: { i: number; f: Fact }[] = [];
      d.lines.forEach((l, i) => {
        const r = domainParseLine(l, i + 1);
        if (r !== null && 'fact' in r && r.fact.key === inc.key && r.fact.state !== 'replaced') existing.push({ i, f: r.fact });
      });
      if (existing.length === 0) {
        d.lines.push(inc.line);
        d.dirty = true;
        res.added++;
        continue;
      }
      const same = existing.find((e) => sameClaim(e.f, inc));
      if (same !== undefined) {
        if (inc.state === 'confirmed' && same.f.state === 'not-confirmed') {
          d.lines[same.i] = inc.line;
          d.dirty = true;
          res.changed++;
        }
        continue;
      }
      if (inc.replaces !== '') {
        for (const e of existing) d.lines[e.i] = factWithState(e.f.line, 'replaced');
        d.lines.push(inc.line);
        d.dirty = true;
        res.changed += existing.length;
        res.added++;
        continue;
      }
      // a clash: both (all) become disputed
      for (const e of existing) d.lines[e.i] = factWithState(e.f.line, 'disputed');
      d.lines.push(factWithState(inc.line, 'disputed'));
      d.dirty = true;
      res.added++;
      res.changed += existing.length;
      if (!res.clashes.includes(inc.key)) res.clashes.push(inc.key);
    }
  }

  const created: string[] = [];
  const restore = (why: string): FoldResult => {
    git(checkout, ['reset', '-q', '--', DOMAIN_DIR]);
    git(checkout, ['checkout', '-q', 'HEAD', '--', DOMAIN_DIR]);
    for (const c of created) rmSync(c, { force: true });
    return { ...res, ok: false, commit: '', error: why };
  };
  try {
    mkdirSync(dir, { recursive: true });
    const newTopics: string[] = [];
    for (const d of docs.values()) {
      if (!d.dirty) continue;
      const file = `${dir}/${d.name}.md`;
      if (d.isNew) {
        created.push(file);
        newTopics.push(d.name);
      }
      writeFileSync(file, `${d.lines.join('\n')}\n`);
    }
    if (newTopics.length > 0) {
      let idx = lf(readFileSync(`${dir}/INDEX.md`, 'utf8'));
      if (idx !== '' && !idx.endsWith('\n')) idx += '\n';
      for (const t of newTopics) idx += `- ${t}.md — facts on ${t} (added by the fold)\n`;
      writeFileSync(`${dir}/INDEX.md`, idx);
    }
    if (sourceLines.length > 0) {
      if (!existsSync(`${dir}/SOURCES.md`)) created.push(`${dir}/SOURCES.md`);
      let st = sourcesText === '' ? '# Sources\n\n' : sourcesText;
      if (!st.endsWith('\n')) st += '\n';
      writeFileSync(`${dir}/SOURCES.md`, `${st}${sourceLines.join('\n')}\n`);
    }
    if (!existsSync(`${dir}/FOLDED`)) created.push(`${dir}/FOLDED`);
    if (opts.failAt === 'write') throw new Error('a test write failure');
    appendFileSync(`${dir}/FOLDED`, todo.map(([p, , h]) => `${h}  ${p}\n`).join(''));
  } catch (e) {
    return restore(`a write failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (opts.commit === false) return res;
  const add = git(checkout, ['add', '--', DOMAIN_DIR]);
  if (add.status !== 0) return restore(`git add failed: ${chomp(add.stderr)}`);
  if (opts.failAt === 'commit') return restore('a test commit failure');
  const msg = opts.message ?? `domain: fold ${todo.length} phase file(s) into the knowledge base`;
  const c = git(checkout, ['commit', '-q', '-m', msg, '--', DOMAIN_DIR]);
  if (c.status !== 0) return restore(`git commit failed: ${chomp(c.stderr || c.stdout)}`);
  res.commit = chomp(git(checkout, ['rev-parse', 'HEAD']).stdout);
  return res;
}

// ── a clash, settled (docs/plan-gsdt-domain.md §8) ──────────────────────────

/** The disputed lines of a key, numbered from 1, in file order: [file, line index, fact]. */
export function domainDisputed(checkout: string, key: string): { file: string; i: number; fact: Fact }[] {
  const topic = key.includes('.') ? key.slice(0, key.indexOf('.')) : key;
  const file = `${checkout}/${DOMAIN_DIR}/${topic}.md`;
  let t = '';
  try {
    t = lf(readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  const out: { file: string; i: number; fact: Fact }[] = [];
  t.split('\n').forEach((l, i) => {
    const r = domainParseLine(l, i + 1);
    if (r !== null && 'fact' in r && r.fact.key === key && r.fact.state === 'disputed') out.push({ file, i, fact: r.fact });
  });
  return out;
}

/**
 * Keep claim `keep` (1-based) of a disputed key: it becomes `confirmed` for a decision and
 * `not-confirmed` otherwise; the other disputed lines become `replaced`. Writes the topic file only.
 */
export function domainResolveWrite(checkout: string, key: string, keep: number): { ok: boolean; file: string; error: string } {
  const list = domainDisputed(checkout, key);
  if (list.length === 0) return { ok: false, file: '', error: `no disputed claim for ${key}` };
  if (!Number.isInteger(keep) || keep < 1 || keep > list.length) return { ok: false, file: '', error: `--keep must be 1 to ${list.length}` };
  const file = (list[0] as { file: string }).file;
  const t = lf(readFileSync(file, 'utf8'));
  const ls = t.split('\n');
  list.forEach((e, k) => {
    const state: FactState = k + 1 === keep ? (e.fact.kind === 'decision' ? 'confirmed' : 'not-confirmed') : 'replaced';
    ls[e.i] = factWithState(e.fact.line, state);
  });
  writeFileSync(file, ls.join('\n'));
  return { ok: true, file, error: '' };
}

/** Where the phase folder sits, relative to its checkout (for messages). */
export const relPhase = (checkout: string, pd: string): string => relUnder(checkout, pd);

// ── the state of a knowledge base (gsdt-domain status, doctor, gsdt-list) ──

export type DomainStatus = {
  seeded: boolean;
  on: boolean;
  topics: number;
  facts: number;
  byKind: Record<string, number>;
  byState: Record<string, number>;
  malformed: string[];
  disputed: string[];
  unfolded: string[];
  indexBytes: number;
};

/** what `status` reports (the checkout's knowledge base as it is on disk) */
export function domainStatus(top: string, main: string): DomainStatus {
  const st = domainRead(top);
  const byKind: Record<string, number> = {};
  const byState: Record<string, number> = {};
  for (const f of st.facts) {
    byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
    byState[f.state] = (byState[f.state] ?? 0) + 1;
  }
  const disputed = [...new Set(st.facts.filter((f) => f.state === 'disputed').map((f) => f.key))].sort();
  const malformed = [
    ...st.malformed.map((m) => `${m.file}:${m.lineNo} — ${m.why}`),
    ...st.misplaced.map((f) => `${f.file}:${f.lineNo} — the key ${f.key} belongs in ${DOMAIN_DIR}/${f.topic}.md`),
  ];
  let indexBytes = 0;
  try {
    indexBytes = readFileSync(`${top}/${DOMAIN_DIR}/INDEX.md`).length;
  } catch {
    indexBytes = 0;
  }
  return {
    seeded: domainSeeded(main),
    on: domainOn(top),
    topics: new Set(st.facts.map((f) => f.file)).size,
    facts: st.facts.length,
    byKind,
    byState,
    malformed,
    disputed,
    unfolded: isDir(`${top}/${DOMAIN_DIR}`) ? domainUnfolded(top, 'HEAD').map(([p]) => p) : [],
    indexBytes,
  };
}
