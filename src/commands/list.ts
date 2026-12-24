// gsdt-list — list the GSD phases of a repo: number, description, plan
// progress, and worktree/branch state. Read-only; safe from anywhere.
// Port of the bash bin/gsdt-list (kept as the parity oracle in
// tests/fixtures/p5-old-bins/); the table was a Perl program there.
//
// Lengths and padding count characters (code points), like the Perl did with
// the roadmap decoded as UTF-8. Branch names and paths came into the Perl
// through %ENV, undecoded, so a non-ASCII branch name was printed as latin1
// mojibake; `bytes()` keeps that (never reached by ASCII names).
import { legacyInstructionProblem } from '../instruction-files.ts';
import { WIN, normalizePath, spawnSyncX as spawnSync } from '../spawn.ts';
import { readFileSync, readdirSync, realpathSync, type Dirent } from 'node:fs';
import path from 'node:path';
import { gateTree, gateTreeDone, git, isDir, isFile, isPrHelperBranch, lf, pendingTodos, phaseDir, phaseFileNames } from '../common.ts';
import { attention, cleanLine, renderAttention } from '../attention.ts';
import { phaseBranches, phaseKey, recoverPhase, renderRecovery } from '../recovery.ts';
import { renderSchedule, schedule, scheduleRoadmap } from '../schedule.ts';
import { planProgress } from '../roadmap.ts';
import { flowNext } from './flow-next.ts';
import { DOMAIN_DIR, domainStatus } from '../domain.ts';
import { phaseProof, proofView, savedProof } from '../proof.ts';
import { ago, readSessions, type SessionNote, type SessionProvider, type SessionState } from '../sessions.ts';
import { staleHooksNotice } from '../provider.ts';
import { updateNotice } from '../version.ts';

const HELP = `gsdt-list — list GSD phases: number, description, plan progress, worktree

USAGE
  gsdt-list [--repo <path>] [--compact | --brief]
  gsdt-list <N> [--json] [--repo <path>]
  gsdt-list (--attention | --recover <N> | --schedule) [--json] [--repo <path>]
  gsdt-list --milestones [--repo <path>]
  gsdt-list --milestone <version> [--repo <path>] [--compact | --brief]
  gsdt-list --json [--repo <path>] [--milestone <version>]

  <N>             one phase: what it proved and what not. First what to look
                  at (missing or old proofs, what was not tested, findings
                  without an answer or called wrong), then what was asked,
                  changed and tested, and each review finding. Each proof
                  names the code it saw. A landed phase shows the page that
                  gsdt-finish saved (<P>-PROOF.md). It only tells.

OPTIONS
  --repo <path>   main checkout (default: detected from the current directory)
  --compact, -c   clip table cells to one line (default wraps)
  --brief         all phases without borders, padding or clipping
  --attention     prioritized follow-ups (all repos: gsdt-board --attention)
  --recover <N>   inspect writers, edits and guarded checkpoint without launching
  --schedule      preview parallel waves from explicit roadmap dependencies
  --milestones    archived and current versions, names, phase counts and ship dates
  --milestone <v> phases of one archived or current milestone (v1.0 or 1.0)
  --json          one object with repo, path, phases (n, title, plans
                  {done,total}, stage, branch, worktree, next, sessions),
                  batches, otherSessions, todos, at. No notices on stderr.
  -h, --help      show this help

COLUMNS
  N         phase number for gsdt-start -p <N>
  PHASE     '### Phase N:' title in ROADMAP.md
  PLANS     plans executed/total (a matching SUMMARY marks a plan done),
            e.g. 5/6 · ✔ = all executed · — = none yet
  STAGE     furthest lifecycle step reached, from the phase's artifact files:
            spec → discuss → ui → plan → execute → verify → done
            verify = all plans executed, awaiting /gsd-verify-work
            done = ROADMAP ticked, even for work without plan files
  WORKTREE  the phase's phase-<N>-* branch; ● = worktree attached

  "In flight" shows attached phase and batch worktrees, each phase's
  next step from gsdt-flow-next and its Claude or Codex sessions.
  ◆ your turn (question below), ▶ working or background, – idle,
  ? unconfirmed, · no session seen. "Other sessions" covers the main
  checkout and side worktrees. Tracking starts on the next turn after
  gsdt-setup installs gsdt-notify hooks (approve in Codex with /hooks).

  Then the batch-* branches of gsdt-batch runs not landed yet
  (● = worktree attached). Land one with gsdt-finish <branch>.
  Then how many gsd-core todos wait in .planning/todos/pending, if any.

RELATED
  gsdt-start -n "<desc>"     claim a NEW phase and open its session
  gsdt-start -p <N>       attach to an existing phase (no duplicate claim)
  gsdt-finish             finish the phase from inside its worktree
`;

class Die extends Error {}
const die = (msg: string): never => {
  throw new Die(msg);
};

/** What Perl sees for a string that came through %ENV / argv: its UTF-8 bytes as latin1 characters. */
const bytes = (s: string): string => Buffer.from(s, 'utf8').toString('latin1');
/** Perl `length`: characters. */
const len = (s: string): number => Array.from(s).length;
const substr = (s: string, from: number, n?: number): string => {
  const a = Array.from(s);
  return (n === undefined ? a.slice(from) : a.slice(from, from + n)).join('');
};
/** sprintf `%*s` / `%-*s` */
const padL = (s: string, w: number): string => ' '.repeat(Math.max(0, w - len(s))) + s;
const padR = (s: string, w: number): string => s + ' '.repeat(Math.max(0, w - len(s)));
/** Perl numification of a string ("70abc" is 70, "abc" is 0) */
const num = (s: string): number => {
  const m = /^\s*[-+]?(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)/.exec(s);
  return m ? parseFloat(m[0]) : 0;
};

type Phase = { n: string; title: string; plans: string; stage: string; wt: string; wtmark: string };
type Scan = { fp: number; fs: number; planning: boolean; ui: boolean; discuss: boolean; spec: boolean };

// phase number → its .planning/phases/<NN>-* directory. Dir prefixes are
// zero-padded ('01', '10', '01.1'); ROADMAP numbers aren't ('1', '10', '01.1'),
// so normalize both by stripping one leading zero before matching.
const norm = (k: string): string => k.replace(/^0(?=\d)/, '');

function dirIn(cache: Map<string, Map<string, string>>, proot: string, n: string): string | undefined {
  if (!proot) return undefined;
  let m = cache.get(proot);
  if (!m) {
    m = new Map();
    let entries: Dirent[] = [];
    try {
      entries = readdirSync(proot, { withFileTypes: true });
    } catch {
      // no phases dir
    }
    for (const entry of entries) {
      const d = entry.name;
      if (d.startsWith('.')) continue;
      if (!entry.isDirectory() && !(entry.isSymbolicLink() && isDir(`${proot}/${d}`))) continue;
      m.set(norm(d.replace(/-[^\n]*$/, '')), `${proot}/${d}`);
    }
    cache.set(proot, m);
  }
  return m.get(norm(n));
}

// Scan a phase's artifact files: how many plans exist / were executed (a plan
// is executed once it has a matching SUMMARY), plus which earlier steps ran.
// In-flight artifacts live on the phase BRANCH, so prefer the phase's attached
// worktree when there is one — the main checkout only sees merged state.
function scan(cache: Map<string, Map<string, string>>, phasesRoot: string, n: string, wtroot: string | undefined): Scan {
  const r: Scan = { fp: 0, fs: 0, planning: false, ui: false, discuss: false, spec: false };
  const dir = (wtroot ? dirIn(cache, `${wtroot}/.planning/phases`, n) : undefined) || dirIn(cache, phasesRoot, n);
  if (!dir) return r;
  let files: string[];
  try {
    files = phaseFileNames(dir);
  } catch {
    return r;
  }
  const { done, total } = planProgress(files);
  r.fp = total;
  r.fs = done;
  for (const f of files) {
    if (/RESEARCH\.md$/i.test(f) || /PATTERNS\.md$/i.test(f) || /PLAN-OUTLINE\.md$/i.test(f)) r.planning = true;
    if (/UI-SPEC\.md$/i.test(f)) r.ui = true;
    // TICKET.md / STORY.md: saved tickets of phases from before 0.23.0
    if (/CONTEXT\.md$/i.test(f) || /DISCUSSION-LOG\.md$/i.test(f) || /(TICKET|STORY)\.md$/i.test(f) || /DISCUSS-CHECKPOINT\.json$/i.test(f)) r.discuss = true;
    if (/SPEC\.md$/i.test(f) && !/UI-SPEC\.md$/i.test(f)) r.spec = true;
  }
  return r;
}

/** `split /\s+/, $s` in Perl: a leading empty field stays, trailing ones go. */
function splitWords(s: string): string[] {
  const a = s.split(/\s+/);
  while (a.length > 0 && a[a.length - 1] === '') a.pop();
  return a;
}

// word-wrap a description to width w, hard-breaking any word longer than w
function wrapWords(s: string, w: number): string[] {
  const out: string[] = [];
  let line = '';
  for (let word of splitWords(s)) {
    while (len(word) > w) {
      if (len(line) > 0) {
        out.push(line);
        line = '';
      }
      out.push(substr(word, 0, w));
      word = substr(word, w);
    }
    if (len(line) === 0) line = word;
    else if (len(line) + 1 + len(word) <= w) line += ` ${word}`;
    else {
      out.push(line);
      line = word;
    }
  }
  if (len(line) > 0) out.push(line);
  return out.length > 0 ? out : [''];
}

// hard-wrap a branch name to width w, keeping the ● marker on the last line
function wrapWt(p: Phase, w: number): string[] {
  if (p.wt === '—') return ['—'];
  let s = p.wt;
  const out: string[] = [];
  while (len(s) > 0) {
    out.push(substr(s, 0, w));
    s = substr(s, w);
  }
  const mark = p.wtmark;
  if (len(mark) > 0) {
    if (len(out[out.length - 1] as string) + len(mark) <= w) out[out.length - 1] += mark;
    else out.push(substr(mark, 1));
  }
  return out;
}

/** One Claude or Codex session, as the "in flight" section shows it. */
export type FlightSession = { state: SessionState; since: number; updated: number; title: string; last: string; provider: SessionProvider };
/** Worktrees and sessions in flight (the section under the table). */
export type Flight = {
  /** ms since the epoch */
  now: number;
  /** attached phase-* and batch-* worktrees: the next flow step ('' = unknown, or a batch) and the sessions standing there */
  rows: { branch: string; next: string; sessions: FlightSession[] }[];
  /** sessions of this repo outside those worktrees */
  others: (FlightSession & { where: string })[];
};

const STATE_TEXT: Record<SessionState, string> = {
  waiting: 'your turn', asking: 'asks you', working: 'working', background: 'background work reported',
  idle: 'idle', unknown: 'activity unconfirmed',
};
const stateMark = (s: SessionState): string => (s === 'waiting' || s === 'asking' ? '◆' : s === 'unknown' ? '?' : s === 'idle' ? '–' : '▶');

/** The "in flight" section: '' when nothing is attached and no session is known. */
export function renderFlight(f: Flight, idOf: (branch: string) => string, termcols?: number): string {
  if (f.rows.length === 0 && f.others.length === 0) return '';
  const clipTo = (s: string, w: number): string => (len(s) <= w ? s : `${Array.from(s).slice(0, Math.max(1, w - 1)).join('')}…`);
  // a Codex session says so; a Claude one (the default) keeps the line it always had
  const what = (s: FlightSession, id: string): string => {
    const latest = s.state === 'unknown' ? ` · last activity ${ago(f.now - s.updated)}` : ` ${ago(f.now - s.since)}`;
    const activity = s.updated > s.since && s.state !== 'unknown' ? ` · last activity ${ago(f.now - s.updated)}` : '';
    return cleanLine(`${STATE_TEXT[s.state]}${latest}${s.provider === 'codex' ? ' · codex' : ''}${s.title !== '' && s.title !== id ? ` · ${s.title}` : ''}${activity}`);
  };
  const said = (s: FlightSession, indent: number): string => {
    if (!s.last || !['idle', 'waiting', 'asking'].includes(s.state)) return '';
    if (termcols === undefined) return `      ${cleanLine(s.last)}\n`;
    return `${' '.repeat(indent)}${clipTo(cleanLine(s.last), Math.max(20, termcols - indent))}\n`;
  };
  const label = (s: string, width: number): string => termcols === undefined ? cleanLine(s) : padR(clipTo(cleanLine(s), width), width);
  let out = '';
  if (f.rows.length > 0) {
    const rows = f.rows.map((r) => ({ ...r, id: cleanLine(idOf(r.branch)), nx: r.next !== '' ? `next: ${cleanLine(r.next)}` : '' }));
    const wI = Math.min(34, rows.reduce((w, r) => Math.max(w, len(r.id)), 0));
    const wX = rows.reduce((w, r) => Math.max(w, len(r.nx)), 0);
    out += '\n  in flight (◆ your turn · ▶ working · · no session seen):\n';
    for (const r of rows) {
      const head = termcols === undefined ? [r.id, r.nx].filter(Boolean).join(' ') : `${label(r.id, wI)}${wX > 0 ? `  ${padR(r.nx, wX)}` : ''}`;
      if (r.sessions.length === 0) out += `    · ${head}`.replace(/ +$/, '') + '\n';
      for (const s of r.sessions) {
        out += `    ${stateMark(s.state)} ${head}  ${what(s, r.id)}\n`;
        out += said(s, 6 + wI + (wX > 0 ? wX + 2 : 0) + 2);
      }
    }
  }
  if (f.others.length > 0) {
    const wI = Math.min(34, f.others.reduce((w, s) => Math.max(w, len(s.where)), 0));
    out += '\n  other sessions:\n';
    for (const s of f.others) {
      out += `    ${stateMark(s.state)} ${label(s.where, wI)}  ${what(s, s.where)}\n`;
      out += said(s, 6 + wI + 2);
    }
  }
  return out;
}

export type ListInput = {
  roadmap: string; // path, printed in the "no phases" line
  text: string; // ROADMAP.md, decoded
  wt: Map<string, string>; // branch → worktree path
  branches: string[];
  batches: string[];
  /** gsd-core todos waiting in .planning/todos/pending (none: no line) */
  todos?: { files: number; boxes: number };
  phasesRoot: string;
  termcols: number;
  full: boolean;
  /** an archived milestone's version (v1.0): only its phases, and its own footer */
  milestone?: string;
  /** how a branch/path is shown (Perl's byte strings) */
  show?: (s: string) => string;
  /** worktrees and sessions in flight (none: no section) */
  flight?: Flight;
  /** the keys of disputed facts in .planning/domain/ (none: no line) */
  disputed?: string[];
};

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The `### Phase N: title` headings of a ROADMAP. With a milestone version,
 * an archived ROADMAP that has `## v<version>` sections (gsd-core copies the
 * whole ROADMAP, later milestones too) gives only the phases under them. */
export function phaseHeadings(text: string, milestone?: string): { n: string; title: string }[] {
  const lines = text.split('\n');
  const sec = milestone === undefined ? null : new RegExp(`^## v?${escRe(milestone.replace(/^v/, ''))}(?:\\s|$)`);
  const scoped = sec !== null && lines.some((l) => sec.test(l));
  const out: { n: string; title: string }[] = [];
  let inSec = !scoped;
  for (const line of lines) {
    if (scoped && line.startsWith('## ')) inSec = (sec as RegExp).test(line);
    const m = /^### Phase ([0-9]+(?:\.[0-9]+)?):\s*([^\n]+?)\s*$/.exec(line);
    if (m && inSec) out.push({ n: m[1] as string, title: m[2] as string });
  }
  return out;
}

export type Milestone = { version: string; roadmap: string; phasesRoot: string };

/** `v1.10` after `v1.9`: numbers compared part by part, base 10. */
const cmpVersion = (a: string, b: string): number => {
  const pa = a.replace(/^v/, '').split(/[^0-9]+/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split(/[^0-9]+/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return a < b ? -1 : a > b ? 1 : 0;
};

/** The milestones /gsd-complete-milestone archived: `.planning/milestones/<v>-ROADMAP.md`, oldest first. */
export function archivedMilestones(planning: string): Milestone[] {
  const dir = `${planning}/milestones`;
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .map((f) => /^(v?[0-9][^/]*?)-ROADMAP\.md$/.exec(f)?.[1])
    .filter((v): v is string => v !== undefined && isFile(`${dir}/${v}-ROADMAP.md`))
    .sort(cmpVersion)
    .map((v) => ({ version: v, roadmap: `${dir}/${v}-ROADMAP.md`, phasesRoot: `${dir}/${v}-phases` }));
}

export type Current = { version: string; name: string; phases: number };

/** The milestone in progress: STATE.md's frontmatter `milestone:` (gsd-core
 * writes it), named by ROADMAP's milestone bullet (`**v1.1 <name>**`) when that
 * has a name. Its phases are the ROADMAP's `### Phase` headings: archived
 * milestones have left it. None when STATE.md names no milestone. */
export function currentMilestone(planning: string, read: (f: string) => string | null): Current | null {
  const state = lf(read(`${planning}/STATE.md`) ?? '');
  const fm = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(state)?.[1] ?? '';
  const version = /^milestone:[ \t]*["']?([^"'\s]+)["']?[ \t]*$/m.exec(fm)?.[1];
  if (version === undefined) return null;
  const roadmap = lf(read(`${planning}/ROADMAP.md`) ?? '');
  const bullet = new RegExp(`^\\s*[-*][^\\n]*?\\*\\*v?${escRe(version.replace(/^v/, ''))}(?:\\s+([^*\\n]+?))?\\s*\\*\\*`, 'm').exec(roadmap);
  return { version, name: (bullet?.[1] ?? '').trim(), phases: phaseHeadings(roadmap).length };
}

/** `gsdt-list --milestones`: one line per archived milestone, then the current
 * one. Name and date come from MILESTONES.md (`## v1.0 <name> (Shipped: <date>)`),
 * when it has them. */
export function renderMilestones(planning: string, ms: Milestone[], read: (f: string) => string | null, current: Current | null = null): string {
  const sameV = (a: string, b: string): boolean => a.replace(/^v/, '') === b.replace(/^v/, '');
  // closed and archived, but STATE.md not moved on yet: the archive row says it
  const cur = current !== null && !ms.some((m) => sameV(m.version, current.version)) ? current : null;
  if (ms.length === 0 && cur === null) return `no archived milestones in ${planning}/milestones (/gsd-complete-milestone makes them)\n`;
  const index = read(`${planning}/MILESTONES.md`) ?? '';
  const rows = ms.map((m) => {
    const head = new RegExp(`^## v?${escRe(m.version.replace(/^v/, ''))}(?:\\s+(.*?))?\\s*$`, 'm').exec(index);
    let name = (head?.[1] ?? '').trim();
    let shipped = '';
    const d = /\(\s*shipped:?\s*([^)]*?)\s*\)\s*$/i.exec(name);
    if (d) {
      shipped = d[1] as string;
      name = name.slice(0, d.index).trim();
    }
    const text = read(m.roadmap);
    const phases = text === null ? '?' : String(phaseHeadings(lf(text), m.version).length);
    return [m.version, name || '—', phases, shipped || '—'];
  });
  if (cur !== null) rows.push([cur.version, cur.name || '—', String(cur.phases), 'current']);
  const head = ['MILESTONE', 'NAME', 'PHASES', 'SHIPPED'];
  const w = head.map((h, i) => Math.max(len(h), ...rows.map((r) => len(r[i] as string))));
  const line = (r: string[]): string => `  ${padR(r[0] as string, w[0] as number)}  ${padR(r[1] as string, w[1] as number)}  ${padL(r[2] as string, w[2] as number)}  ${r[3]}\n`;
  let out = line(head);
  for (const r of rows) out += line(r);
  if (ms.length === 0) out += `  (none archived yet: /gsd-complete-milestone archives a shipped one)\n`;
  out += '\n  one milestone\'s phases: gsdt-list --milestone <version> · current: gsdt-list\n';
  return out;
}

/** The table and the lines under it, as the Perl printed them. */
/** One phase as the table (and `--json`) knows it. */
export type PhaseRow = {
  n: string;
  title: string;
  /** plans with a SUMMARY / plan files */
  plans: { done: number; total: number };
  /** furthest lifecycle step: spec, discuss, ui, plan, execute, verify, done, or — */
  stage: string;
  /** the phase-<N>-* branch (none: null) */
  branch: string | null;
  /** its attached worktree (none: null) */
  worktree: string | null;
};

/** The phase rows and which branch is which phase: the one reading behind the table and `--json`. */
export function listPhases(inp: Pick<ListInput, 'text' | 'wt' | 'branches' | 'phasesRoot' | 'milestone'>): { phases: PhaseRow[]; phaseOf: Map<string, string> } {
  // phases ticked "- [x] **Phase N" in the checklist: one done outside GSD has no plan files to count
  const ticked = new Set<string>();
  for (const line of inp.text.split('\n')) {
    const m = /^- \[[xX]\] \*\*Phase ([0-9]+(?:\.[0-9]+)?)(?![0-9.])/.exec(line);
    if (m) ticked.add(norm(m[1] as string));
  }
  const cache = new Map<string, Map<string, string>>();
  const phaseOf = new Map<string, string>(); // phase branch → N
  const phases = phaseHeadings(inp.text, inp.milestone).map((h): PhaseRow => {
    const candidates = phaseBranches(inp.branches, h.n);
    const br = candidates.find(b => b.startsWith(`phase-${h.n}-`)) ?? candidates[0];
    const wtroot = br !== undefined ? inp.wt.get(br) : undefined;
    if (br !== undefined) phaseOf.set(br, h.n);
    const s = scan(cache, inp.phasesRoot, h.n, wtroot ? wtroot : undefined);
    // STAGE: furthest lifecycle step reached; 'verify' once every plan is executed, 'done' once ROADMAP ticks it
    const stage =
      s.fp > 0 ? (s.fs >= s.fp ? (ticked.has(norm(h.n)) ? 'done' : 'verify') : s.fs > 0 ? 'execute' : 'plan') : ticked.has(norm(h.n)) ? 'done' : s.planning ? 'plan' : s.ui ? 'ui' : s.discuss ? 'discuss' : s.spec ? 'spec' : '—';
    return { n: h.n, title: h.title, plans: { done: s.fs, total: s.fp }, stage, branch: br ?? null, worktree: wtroot ? wtroot : null };
  });
  return { phases, phaseOf };
}

export function renderList(inp: ListInput): string {
  const show = inp.show ?? ((s: string): string => s);
  const { phases: rows, phaseOf } = listPhases(inp);
  if (rows.length === 0) return `no phases found in ${show(inp.roadmap)}\n`;
  const phases: Phase[] = rows.map((r) => ({
    n: r.n,
    title: r.title,
    // PLANS: executed/total from the files · ✔ all executed · — no plans yet
    plans: r.plans.total === 0 ? '—' : r.plans.done >= r.plans.total ? '✔' : `${r.plans.done}/${r.plans.total}`,
    stage: r.stage,
    // keep the branch name and the ● attached-marker apart so clipping a long
    // branch never eats the marker (it lives at the end of the cell)
    wt: r.branch !== null ? show(r.branch) : '—',
    wtmark: r.branch !== null && inp.wt.has(r.branch) ? ' ●' : '',
  }));

  const max = (...xs: string[]): number => xs.reduce((w, x) => Math.max(w, len(x)), 0);
  const termcols = inp.termcols;
  const wN = max('N', ...phases.map((p) => p.n));
  const wP = max('PLANS', ...phases.map((p) => p.plans));
  const wS = max('STAGE', ...phases.map((p) => p.stage));
  const wWnat = max('WORKTREE', ...phases.map((p) => p.wt + p.wtmark));
  const wTnat = max('PHASE', ...phases.map((p) => p.title));
  let wW = wWnat;
  let wT = wTnat;
  const frame = 16; // '│ ' + ' │ '×4 + ' │'
  const avail = termcols - frame - wN - wP - wS;

  if (inp.full) {
    // wrap mode: fit the real screen and wrap long cells instead of truncating.
    // Branch names have no spaces (they wrap poorly), so cap WORKTREE to a
    // third of the row and give the rest to PHASE — but never stretch either
    // column past the text it actually holds.
    let cap = Math.trunc(avail / 3);
    if (cap > 40) cap = 40;
    if (cap < 12) cap = 12;
    if (wW > cap) wW = cap;
    wT = avail - wW;
    if (wT > wTnat) wT = wTnat;
    if (wT < 20) wT = 20;
  } else if (wT + wW > avail) {
    // clip mode: PHASE is the description humans read; the WORKTREE branch name
    // just repeats N + a slug of it, so surrender space from WORKTREE first.
    wW = avail - wT;
    if (wW < 12) {
      wW = 12;
      wT = avail - wW;
      if (wT < 20) wT = 20;
    }
  }
  const clip = (s: string, w: number): string => (len(s) <= w ? s : `${perlSubstr(s, w - 1)}…`);
  // clip the branch name but always keep the trailing ● marker visible
  const wtcell = (p: Phase): string => (p.wtmark === '' ? clip(p.wt, wW) : clip(p.wt, wW - len(p.wtmark)) + p.wtmark);

  const rowMulti = (p: Phase): string => {
    const tl = wrapWords(p.title, wT);
    const wl = wrapWt(p, wW);
    const lines = Math.max(tl.length, wl.length);
    let out = '';
    for (let i = 0; i < lines; i++) {
      out += `│ ${padL(i ? '' : p.n, wN)} │ ${padR(tl[i] ?? '', wT)} │ ${padL(i ? '' : p.plans, wP)} │ ${padR(i ? '' : p.stage, wS)} │ ${padR(wl[i] ?? '', wW)} │\n`;
    }
    return out;
  };
  const rule = (l: string, m: string, r: string, fill = '─'): string =>
    `${l}${fill.repeat(wN + 2)}${m}${fill.repeat(wT + 2)}${m}${fill.repeat(wP + 2)}${m}${fill.repeat(wS + 2)}${m}${fill.repeat(wW + 2)}${r}\n`;
  const row = (n: string, t: string, pl: string, st: string, w: string): string =>
    `│ ${padL(n, wN)} │ ${padR(clip(t, wT), wT)} │ ${padL(pl, wP)} │ ${padR(st, wS)} │ ${padR(w, wW)} │\n`;

  let out = rule('┌', '┬', '┐');
  out += row('N', 'PHASE', 'PLANS', 'STAGE', 'WORKTREE');
  out += rule('├', '┼', '┤');
  phases.forEach((p, i) => {
    out += inp.full ? rowMulti(p) : row(p.n, p.title, p.plans, p.stage, wtcell(p));
    if (i < phases.length - 1) out += rule('├', '┼', '┤', '┈');
  });
  out += rule('└', '┴', '┘');
  return out + listFooter(inp, phaseOf, show, termcols);
}

/** A complete inventory for pre-claim checks, independent of terminal width. */
export function renderBrief(inp: Gathered): string {
  const { phases, phaseOf } = listPhases(inp);
  let out = phases.length ? 'N PLANS STAGE WORKTREE | PHASE\n' : `no phases found in ${cleanLine(inp.roadmap)}\n`;
  for (const p of phases) {
    out += cleanLine(`${p.n} ${p.plans.done}/${p.plans.total} ${p.stage} ${p.branch ?? '—'}${p.worktree ? ' ●' : ''} | ${p.title}`) + '\n';
  }
  return out + listFooter(inp, phaseOf, cleanLine);
}

function listFooter(inp: Gathered, phaseOf: Map<string, string>, show: (s: string) => string, termcols?: number): string {
  let out = '';
  if (inp.milestone !== undefined) {
    out += `  milestone ${cleanLine(inp.milestone)} (archived) · all milestones: gsdt-list --milestones · current: gsdt-list\n`;
    return out;
  }
  out += '  new phase: gsdt-start -n "<desc>" · attach: gsdt-start -p <N> · ● worktree attached\n';
  if (inp.flight) out += renderFlight(inp.flight, (b) => phaseOf.get(b) ?? show(b), termcols);
  if (inp.batches.length > 0) {
    out += '\n  batches (gsdt-batch; land with gsdt-finish <branch>):\n';
    for (const b of inp.batches) out += `    ${inp.wt.has(b) ? '● ' : '  '}${show(b)}\n`;
  }
  const t = inp.todos;
  if (t && t.files > 0) {
    const boxes = t.boxes > 0 ? ` (${t.boxes} open checkbox${t.boxes === 1 ? '' : 'es'})` : '';
    out += `\n  todos waiting: ${t.files} in .planning/todos/pending${boxes} — /gsd-capture --list;\n  a phase-sized one → /gsd-capture --backlog, then /gsd-review-backlog\n`;
  }
  const d = inp.disputed ?? [];
  if (d.length > 0) out += `\n  disputed facts in .planning/domain/: ${d.map(cleanLine).join(', ')} — ask the user which holds, then gsdt-domain resolve <key>\n`;
  return out;
}

/** Perl `substr($s, 0, $n)` with a negative $n (drop that many from the end) */
function perlSubstr(s: string, n: number): string {
  const a = Array.from(s);
  return (n >= 0 ? a.slice(0, n) : a.slice(0, Math.max(0, a.length + n))).join('');
}

const lineList = (s: string): string[] => s.split('\n').filter((l) => l !== '');

/** What is in flight in this repo: its attached phase/batch worktrees (with the phase's next flow step) and its Claude and Codex sessions. Read-only. */
export function buildFlight(main: string, branches: string[], batches: string[], wt: Map<string, string>, notes: SessionNote[], now: number = Date.now()): Flight {
  const paths = new Map<string, string>();
  const real = (p: string): string => {
    const cached = paths.get(p);
    if (cached !== undefined) return cached;
    let resolved: string;
    try {
      resolved = realpathSync(p);
    } catch {
      resolved = p;
    }
    const key = normalizePath(resolved);
    paths.set(p, key);
    return key;
  };
  const view = (n: SessionNote): FlightSession => ({ state: n.state, since: n.since, updated: n.updated, title: n.title, last: n.last, provider: n.provider });
  const mainReal = real(main);
  const byCheckout = Map.groupBy(notes, n => real(n.top));
  const taken = new Set<string>();
  const rows: Flight['rows'] = [];
  for (const br of [...branches.filter(b => !isPrHelperBranch(b, branches)), ...batches]) {
    const dir = wt.get(br);
    if (dir === undefined) continue;
    const at = real(dir);
    if (at === mainReal) continue; // a phase branch checked out in the main checkout is not a phase worktree
    let next = '';
    if (br.startsWith('phase-')) {
      try {
        // the one answer to "which step is open": gsdt-flow-next, asked in the phase's own worktree
        const r = flowNext([], { ...process.env, PWD: dir }, dir);
        next = (/^step=(.*)$/m.exec(r.stdout) ?? [])[1] ?? '';
      } catch {
        // no step to show
      }
    }
    const here = byCheckout.get(at) ?? [];
    for (const n of here) taken.add(n.id);
    rows.push({ branch: br, next, sessions: here.map(view) });
  }
  const others = notes
    .filter((n) => !taken.has(n.id))
    .map((n) => ({ ...view(n), where: real(n.top) === mainReal ? 'main checkout' : path.basename(n.top) }));
  return { now, rows, others };
}

/** What gsdt-list reads from a repo, before any rendering. Throws Die when the ROADMAP is missing. */
export type Gathered = Omit<ListInput, 'termcols' | 'full' | 'show'>;

export function gather(main: string, ms?: Milestone, scheduleOnly = false): Gathered {
  const planning = `${main}/.planning`;
  const roadmap = ms ? ms.roadmap : `${planning}/ROADMAP.md`;
  if (!isFile(roadmap)) die(`${roadmap} not found — is GSD initialized here?`);
  // phase-* branches and which of them are attached as worktrees
  const refs = (pat: string): string[] => {
    // A tag with the same name makes refname:short return heads/phase-… .
    const r = git(main, ['for-each-ref', '--format=%(refname:strip=2)', pat]);
    if (scheduleOnly && r.status) die('cannot check phase branches');
    return lineList(r.stdout);
  };
  // an archived milestone's phases have landed: no branches, no batches
  const branches = ms ? [] : refs('refs/heads/phase-*');
  // gsdt-batch runs: batch-* branches, listed under the table
  const batches = ms || scheduleOnly ? [] : refs('refs/heads/batch-*');
  const wt = new Map<string, string>();
  let cur = '';
  const worktrees = git(main, ['worktree', 'list', '--porcelain']);
  if (scheduleOnly && worktrees.status) die('cannot check attached worktrees');
  for (const l of worktrees.stdout.split('\n')) {
    if (l.startsWith('worktree ')) cur = l.slice(9);
    if (l.startsWith('branch ')) wt.set(l.slice(7).replace('refs/heads/', ''), cur);
  }
  const text = lf(readFileSync(roadmap, 'utf8'));
  return {
    roadmap,
    text,
    wt,
    branches,
    batches,
    todos: ms || scheduleOnly ? undefined : pendingTodos(main),
    disputed: ms || scheduleOnly || !isDir(`${main}/${DOMAIN_DIR}`) ? [] : domainStatus(main, main).disputed,
    ...(ms || scheduleOnly ? {} : { flight: buildFlight(main, branches, batches, wt, readSessions(main)) }),
    phasesRoot: ms ? ms.phasesRoot : `${planning}/phases`,
    ...(ms ? { milestone: ms.version } : {}),
  };
}

/** `gsdt-list --json` and gsdt-board: the same facts as the table, for a program to read. */
export type RepoStatus = {
  repo: string;
  path: string;
  /** an archived milestone's version, when --milestone named one */
  milestone?: string;
  phases: (PhaseRow & { next: string | null; sessions: FlightSession[] })[];
  batches: { branch: string; worktree: string | null; sessions: FlightSession[] }[];
  /** Claude and Codex sessions of this repo outside the phase and batch worktrees */
  otherSessions: (FlightSession & { where: string })[];
  todos: { files: number; boxes: number };
  /** the keys of disputed facts in .planning/domain/ (only when there are some) */
  disputed?: string[];
  /** when this was read, ms since the epoch */
  at: number;
};

export function repoStatus(main: string, g: Gathered): RepoStatus {
  const { phases, phaseOf } = listPhases(g);
  const rowOf = new Map((g.flight?.rows ?? []).map((r) => [r.branch, r]));
  // A phase can leave the roadmap while its checkout and session are still
  // open. Keep those sessions visible even without a phase to attach them to.
  const others = [...(g.flight?.others ?? [])];
  for (const [branch, row] of rowOf) {
    if (branch.startsWith('phase-') && !phaseOf.has(branch)) {
      for (const s of row.sessions) others.push({ ...s, where: branch });
    }
  }
  return {
    repo: path.basename(main),
    path: main,
    ...(g.milestone !== undefined ? { milestone: g.milestone } : {}),
    phases: phases.map((p) => {
      const r = p.branch !== null ? rowOf.get(p.branch) : undefined;
      return { ...p, next: r !== undefined && r.next !== '' ? r.next : null, sessions: r?.sessions ?? [] };
    }),
    batches: g.batches.map((b) => ({ branch: b, worktree: g.wt.get(b) ?? null, sessions: rowOf.get(b)?.sessions ?? [] })),
    otherSessions: others,
    todos: g.todos ?? { files: 0, boxes: 0 },
    ...((g.disputed ?? []).length > 0 ? { disputed: g.disputed } : {}),
    at: g.flight?.now ?? Date.now(),
  };
}

/** `gsdt-list <N>`: the proofs of one phase, from its worktree, its branch, or the main checkout once it landed. */
function onePhase(main: string, row: PhaseRow, json: boolean): string {
  const branch = row.branch ?? `phase-${row.n}-x`;
  const live = row.branch !== null;
  const tree = live ? gateTree(main, branch, row.worktree ?? '') : { ok: true, wt: main, tmp: '' };
  if (!tree.ok) die(`could not check out '${branch}' to read phase ${row.n}`);
  try {
    const phase = phaseDir(tree.wt, branch);
    if (phase === null) {
      const why = 'no folder in .planning/phases/: no proof was kept';
      return json ? `${JSON.stringify({ n: row.n, title: row.title, landed: !live, missing: why })}\n` : `${cleanLine(`Phase ${row.n}: ${row.title}`)}\n\n  Look at these\n    ${why}\n`;
    }
    const { page, head } = live ? { page: '', head: {} } : savedProof(phase.pd, phase.p);
    // the record of the finish, never a new look at old files
    if (page !== '' && json) return `${JSON.stringify({ n: phase.n, p: phase.p, title: row.title, landed: true, saved: head, page })}\n`;
    if (page !== '') return `${page.split('\n').map(cleanLine).join('\n').replace(/&lt;/g, '<').trimEnd()}\n`;
    const proof = phaseProof({ main, checkout: tree.wt, phase, landed: !live });
    return json ? `${JSON.stringify(proof)}\n` : proofView(proof);
  } finally {
    gateTreeDone(main, tree, false); // reading never prunes another session's worktree
  }
}

// Both --repo and the board resolve subdirectories to their checkout root.
export function listRoot(repo: string): string {
  const r = git(repo, ['rev-parse', '--show-toplevel']);
  if (r.status !== 0) die(`--repo is not a git checkout: ${repo}`);
  return r.stdout.replace(/\n+$/, '');
}

export function main(argv: string[]): number {
  const err = (s: string): void => void process.stderr.write(s);
  try {
    let repo = '';
    let full = true; // wrap-to-screen is the default; --compact opts out
    let listMilestones = false;
    let milestone: string | undefined;
    let json = false;
    let focused = false;
    let recover: string | undefined;
    let one: string | undefined;
    let scheduling = false;
    let brief = false;
    let tableFormat = false;
    for (let i = 0; i < argv.length; ) {
      const a = argv[i] as string;
      if (a === '-h' || a === '--help') {
        process.stdout.write(HELP);
        return 0;
      }
      if (a === '--repo') {
        if (argv.length - i < 2) die('--repo needs a value');
        repo = argv[i + 1] as string;
        i += 2;
      } else if (a === '-c' || a === '--compact') {
        tableFormat = true;
        full = false;
        i++;
      } else if (a === '--brief') {
        brief = true;
        i++;
      } else if (a === '--milestones') {
        listMilestones = true;
        i++;
      } else if (a === '--milestone') {
        if (argv.length - i < 2 || (argv[i + 1] as string) === '') die('--milestone needs a version (e.g. v1.0; see gsdt-list --milestones)');
        milestone = argv[i + 1] as string;
        i += 2;
      } else if (a === '--schedule') {
        scheduling = true;
        i++;
      } else if (a === '--recover') {
        if (recover !== undefined || !/^\d+(?:\.\d+)?$/.test(argv[i + 1] ?? '')) die('--recover needs one phase number');
        recover = argv[i + 1];
        i += 2;
      } else if (a === '--attention') {
        focused = true;
        i++;
      } else if (a === '--json') {
        json = true;
        i++;
      } else if (a === '--full') {
        tableFormat = true;
        full = true; // accepted for back-compat (now the default)
        i++;
      } else if (/^\d+(?:\.\d+)?$/.test(a)) {
        if (one !== undefined) die('one phase at a time');
        one = a;
        i++;
      } else die(`unknown argument: ${a} (see gsdt-list --help)`);
    }
    if (one !== undefined && (scheduling || recover !== undefined || focused || brief || tableFormat || listMilestones || milestone !== undefined)) die('gsdt-list <N> accepts only --repo and --json');
    if (scheduling && (recover !== undefined || focused || brief || tableFormat || listMilestones || milestone !== undefined)) die('--schedule accepts only --repo and --json');
    if (recover !== undefined && (focused || brief || tableFormat || listMilestones || milestone !== undefined)) die('--recover accepts only --repo and --json');
    if (brief && (json || focused || listMilestones || tableFormat)) die('--brief cannot be combined with --json, --attention, --milestones, --compact or --full');
    if (focused && tableFormat) die('--attention cannot be combined with --compact or --full');
    if (focused && (listMilestones || milestone !== undefined)) die('--attention is for current work only, omit milestone options');
    if (listMilestones && milestone !== undefined) die('use --milestones or --milestone <version>, not both');
    if (listMilestones && json) die('--json is for the phase table, not --milestones');

    if (!json) {
      updateNotice();
      for (const l of staleHooksNotice()) err(`${l}\n`);
    }

    // ── locate the main checkout (same detection as gsdt-start) ──
    let main: string;
    if (repo !== '') {
      main = listRoot(repo);
    } else {
      if (git('.', ['rev-parse', '--show-toplevel']).status !== 0) die('not inside a git repo — cd into the target repo or pass --repo <path>');
      const w = git('.', ['worktree', 'list', '--porcelain']);
      main = (w.stdout.split('\n').find((l) => l.startsWith('worktree ')) ?? '').slice(9);
    }
    const instructionProblem = legacyInstructionProblem(repo, main);
    if (instructionProblem) die(instructionProblem);
    const planning = `${main}/.planning`;
    const readOrNull = (f: string): string | null => {
      try {
        return readFileSync(f, 'utf8');
      } catch {
        return null;
      }
    };
    if (listMilestones) {
      if (!isDir(planning)) die(`${planning} not found — is GSD initialized here?`);
      process.stdout.write(renderMilestones(planning, archivedMilestones(planning), readOrNull, currentMilestone(planning, readOrNull)));
      return 0;
    }
    let ms: Milestone | undefined;
    if (milestone !== undefined) {
      const all = archivedMilestones(planning);
      const want = milestone.replace(/^v/, '');
      ms = all.find((m) => m.version.replace(/^v/, '') === want);
      // the milestone in progress is the ROADMAP itself: the usual table
      const cur = ms ? null : currentMilestone(planning, readOrNull);
      if (!ms && !(cur !== null && cur.version.replace(/^v/, '') === want)) die(`no archived milestone ${milestone} in ${planning}/milestones (${all.length > 0 ? `there: ${all.map((m) => m.version).join(', ')}` : 'none archived yet'})`);
    }
    let g: Gathered;
    try {
      g = gather(main, ms, scheduling || one !== undefined); // one phase needs no sessions and no next step
    } catch (e) {
      const f = ms ? ms.roadmap : `${planning}/ROADMAP.md`;
      // only a ROADMAP that cannot be read is reported as one; anything else keeps its own reason
      if (e instanceof Die || (e as NodeJS.ErrnoException).path !== f) throw e;
      err(`cannot read ${f}\n`);
      return (e as NodeJS.ErrnoException).code === 'EACCES' ? 13 : 255;
    }
    if (scheduling) {
      const text = scheduleRoadmap(g.text);
      const plan = schedule(text, listPhases({ ...g, text }).phases, g.branches, g.wt);
      process.stdout.write(json ? JSON.stringify(plan) + '\n' : renderSchedule(plan));
      return 0;
    }
    if (one !== undefined) {
      const key = phaseKey(one);
      const matches = listPhases(g).phases.filter((p) => phaseKey(p.n) === key);
      if (matches.length !== 1) die(matches.length === 0 ? `no phase ${one} in ${planning}/ROADMAP.md` : `phase ${one} is in ${planning}/ROADMAP.md ${matches.length} times`);
      process.stdout.write(onePhase(main, matches[0] as PhaseRow, json));
      return 0;
    }
    if (recover !== undefined) {
      const key = phaseKey(recover);
      const matches = repoStatus(main, g).phases.filter(p => phaseKey(p.n) === key);
      if (matches.length !== 1) die(`expected one roadmap entry for phase ${recover}, found ${matches.length}`);
      const result = recoverPhase(main, matches[0]!, g.branches);
      process.stdout.write(json ? JSON.stringify(result) + '\n' : renderRecovery(result));
      return 0;
    }
    if (focused) {
      const items = attention([repoStatus(main, g)]);
      process.stdout.write(json ? JSON.stringify(items) + '\n' : renderAttention(items));
      return 0;
    }
    if (json) {
      process.stdout.write(`${JSON.stringify(repoStatus(main, g))}\n`);
      return 0;
    }
    if (brief) {
      process.stdout.write(renderBrief(g));
      return 0;
    }
    // COLUMNS first: without a terminal (pipes, CI) tput cannot know the width.
    let cols = process.env.COLUMNS ?? '';
    if (cols === '' && WIN) {
      cols = String(process.stdout.columns || 80); // no tput on Windows; 80 is what tput answers on a pipe with TERM set
    } else if (cols === '') {
      const t = spawnSync('tput', ['cols'], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'ignore'] });
      cols = t.error || t.status !== 0 ? '120' : t.stdout.replace(/\n+$/, '');
    }
    process.stdout.write(
      renderList({
        ...g,
        termcols: cols === '' || cols === '0' ? 120 : num(cols), // Perl: `$ENV{TERMCOLS} || 120` (the string's truthiness)
        full,
        show: bytes,
      }),
    );
    return 0;
  } catch (e) {
    if (e instanceof Die) {
      err(`✖ ${e.message}\n`);
      return 1;
    }
    throw e;
  }
}
