// ROADMAP.md bookkeeping — port of lib/roadmap-audit.pl and lib/roadmap-rows.pl.
// Bash/perl callers keep using the perl files until P5/P6; the CLI entries are
// src/commands/roadmap-audit.ts and roadmap-rows.ts.
//
// Perl semantics kept on purpose:
//  - Files are read and written as BYTES (latin1 strings here), so substr(…, 0, 40)
//    counts bytes, and \s / /i are ASCII-only (JS \s also matches U+00A0 etc.,
//    which a UTF-8 non-breaking space would turn into under latin1).
//  - `.` never matches "\n" only (JS `.` also skips "\r"), so `[^\n]` is used.
//  - Lines keep "\r"; only a trailing "\n" is dropped (chomp) or kept (rows).
import { readFileSync, writeFileSync } from 'node:fs';
import { eolOf, lf } from './common.ts';

// Perl's ASCII \s: space \t \n \r \f \v.
const SC = ' \\t\\n\\r\\f\\v';
const S = `[${SC}]`;
const NUM = '(\\d+(?:\\.\\d+)?)';

/** Perl's `<$fh>`: lines, each keeping its "\n" (the last may lack one). */
function readLines(file: string): string[] | null {
  return readLinesEol(file)?.lines ?? null;
}
/** Same, with the file's dominant line ending: CRLF files are read as LF (what perl would see
 *  on the LF version) and written back with CRLF, so a ROADMAP.md edit never flips a user's file. */
function readLinesEol(file: string): { lines: string[]; eol: '\r\n' | '\n' } | null {
  let text: string;
  try {
    text = readFileSync(file, 'latin1');
  } catch {
    return null;
  }
  const eol = eolOf(text);
  return { lines: lf(text).match(/[^\n]*\n|[^\n]+/g) ?? [], eol };
}

// ── roadmap-audit.pl ────────────────────────────────────────────────────────

// GSD Core can write a padded heading and an unpadded Progress row for one phase.
const phaseKey = (phase: string): string => phase.replace(/\b0+(?=\d)/g, '');

type Box = { tick: string; own: string | null; text: string };

const ownPhaseRe = new RegExp(`\\*\\*Phase${S}+${NUM}${S}*:`);
const detailRe = new RegExp(`^#{2,4}${S}*Phase${S}+${NUM}${S}*:`);
const boxRe = new RegExp(`^${S}*-${S}*\\[([ x])\\]`);
const tableHeadRe = new RegExp(`^\\|${S}*Phase${S}*\\|`, 'i');
const progressRe = new RegExp(`^\\|${S}*${NUM}[.${SC}]`);
const leadTickRe = new RegExp(`^${S}*-${S}*\\[ \\]${S}*`);

/** own_phase: the bolded number of a checklist row, never one in the prose. */
function ownPhase(line: string): string | null {
  return ownPhaseRe.exec(line)?.[1] ?? null;
}

/** The findings of `perl lib/roadmap-audit.pl <file>` (TICK|p|what, NOROW|p,
 *  NOPROG|p — one per line), as a latin1 byte string. */
export function roadmapAuditBytes(file: string): string {
  if (!file || file === '0') return ''; // `my $path = shift or exit 0`
  const raw = readLines(file);
  if (raw === null) return '';
  const L = raw.map((l) => (l.endsWith('\n') ? l.slice(0, -1) : l)); // chomp
  const detail: string[] = [];
  const rowFor = new Set<string>();
  const boxes: Box[] = [];
  const progress = new Set<string>();
  let inTable = false;
  for (let i = 0; i < L.length; i++) {
    const l = L[i] as string;
    const d = detailRe.exec(l);
    if (d) detail.push(d[1] as string);
    const b = boxRe.exec(l);
    if (b) {
      const own = ownPhase(l);
      boxes.push({ tick: b[1] as string, own, text: l });
      if (own !== null) rowFor.add(phaseKey(own));
    }
    if (tableHeadRe.test(l)) inTable = true;
    if (inTable && !l.startsWith('|')) inTable = false;
    if (inTable) {
      const p = progressRe.exec(l);
      if (p) progress.add(phaseKey(p[1] as string));
    }
  }
  const phases = [...new Set(detail)];
  let out = '';
  for (const p of phases) {
    // 999.x = gsd-core's backlog (`/gsd-capture --backlog`): written under
    // `## Backlog` with no checklist or Progress row, by design.
    const key = phaseKey(p);
    const backlog = parseInt(p.split('.')[0] as string, 10) === 999;
    if (!backlog && !rowFor.has(key)) out += `NOROW|${p}\n`;
    if (!backlog && !progress.has(key)) out += `NOPROG|${p}\n`;
    const mine = boxes.find((x) => x.own !== null && phaseKey(x.own) === key);
    if (mine && mine.tick === 'x') continue;
    const re = new RegExp(`-${S}*\\[ \\]${S}*[^\\n]*Phase${S}+${key.split('.').map((part) => `0*${part}`).join('\\.')}[:${SC}]`, 'i');
    const hit = boxes.find((x) => x.tick === ' ' && re.test(x.text));
    if (!hit) continue;
    if (hit.own !== null && phaseKey(hit.own) === key) continue;
    let what: string;
    if (hit.own !== null) what = `Phase ${hit.own}'s`;
    else {
      const t = hit.text.replace(leadTickRe, '');
      what = `a non-phase line, "${t.slice(0, 40)}"`;
    }
    out += `TICK|${p}|${what}\n`;
  }
  return out;
}

/** roadmapAuditBytes as an ordinary (UTF-8 decoded) string. */
export function roadmapAudit(file: string): string {
  return Buffer.from(roadmapAuditBytes(file), 'latin1').toString('utf8');
}

// ── roadmap-rows.pl ─────────────────────────────────────────────────────────

/** Perl's split /\./ (trailing empty fields dropped; "" gives no fields). */
function splitDots(s: string): string[] {
  const parts = s.split('.');
  while (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

/** Perl's numeric value of a string (leading number, else 0). */
function perlNum(s: string): number {
  const m = /^[ \t\n\r\f\v]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
  return m ? Number(m[1]) : 0;
}

/** before: numeric order for "7", "7.1", "10", part by part. */
function before(a: string, b: string): boolean {
  const pa = splitDots(a);
  const pb = splitDots(b);
  for (let i = 0; i < 2; i++) {
    const x = pa[i] === undefined ? -1 : perlNum(pa[i] as string);
    const y = pb[i] === undefined ? -1 : perlNum(pb[i] as string);
    if (x !== y) return x < y;
  }
  return false;
}

/** same: the same phase however padded (2 = 02, 2.1 = 02.1, 2 != 2.1). */
const same = (a: string, b: string): boolean => !before(a, b) && !before(b, a);

/** Perl's quotemeta on a byte string. */
const quotemeta = (s: string): string => s.replace(/[^A-Za-z0-9_]/g, '\\$&');

const rowRe = new RegExp(`^(${S}*)-${S}*\\[[ x]\\]${S}*\\*\\*Phase${S}+${NUM}${S}*:`);
const headRe = new RegExp(`^\\|${S}*Phase${S}*\\|`, 'i');
const bodyRe = new RegExp(`^\\|${S}*\\d`);
const rowNumRe = new RegExp(`^\\|${S}*${NUM}`);
const trimRe = new RegExp(`^${S}+|${S}+$`, 'g');

export type RowsResult = { rc: number; stderr: string; changed: boolean };

/** `perl lib/roadmap-rows.pl <file> <phase>`: adds the checklist and Progress
 *  rows for `phase` when absent, writing the file only when it changed.
 *  `phase` undefined = the usage error. Returns what perl would: exit code
 *  (die: errno, else 255) and stderr. */
export function roadmapRows(file: string, phase?: string): RowsResult {
  if (phase === undefined) return { rc: 255, stderr: 'usage: roadmap-rows.pl <ROADMAP.md> <N>\n', changed: false };
  const rd = readLinesEol(file);
  if (rd === null) return { rc: 2, stderr: `cannot read ${file}\n`, changed: false };
  const L = rd.lines;
  // n and the title are byte strings, as in perl.
  const n = Buffer.from(phase, 'utf8').toString('latin1');
  const titleRe = new RegExp(`^#{2,4}${S}*Phase${S}+${quotemeta(n)}${S}*:${S}*([^\\n]*?)${S}*$`);
  let title: string | undefined;
  for (const l of L) {
    const m = titleRe.exec(l);
    if (m) {
      title = m[1] as string;
      break;
    }
  }
  if (title === undefined) return { rc: 255, stderr: `no '### Phase ${phase}:' heading in ${file}\n`, changed: false };

  let changed = false;

  // checklist row
  const rows: number[] = [];
  for (let i = 0; i < L.length; i++) if (rowRe.test(L[i] as string)) rows.push(i);
  if (rows.length && !rows.some((i) => same((rowRe.exec(L[i] as string) as RegExpExecArray)[2] as string, n))) {
    const last = rows[rows.length - 1] as number;
    let at = last + 1;
    let indent = (rowRe.exec(L[last] as string) as RegExpExecArray)[1] as string;
    for (const i of rows) {
      const m = rowRe.exec(L[i] as string) as RegExpExecArray;
      if (before(n, m[2] as string)) {
        at = i;
        indent = m[1] as string;
        break;
      }
    }
    L.splice(at, 0, `${indent}- [ ] **Phase ${n}: ${title}**\n`);
    changed = true;
  }

  // Progress table row
  const head = L.findIndex((l) => headRe.test(l));
  if (head >= 0) {
    let end = head + 1;
    while (end <= L.length - 1 && (L[end] as string).startsWith('|')) end++;
    const body: number[] = [];
    for (let i = head + 2; i <= end - 1; i++) if (bodyRe.test(L[i] as string)) body.push(i);
    const present = body.some((i) => same((rowNumRe.exec(L[i] as string) as RegExpExecArray)[1] as string, n));
    if (!present) {
      const cols = (L[head] as string)
        .split('|')
        .map((c) => c.replace(trimRe, ''))
        .filter((c) => c.length);
      const cell = title.replace(/\|/g, '/');
      const cells = [`${n}. ${cell}`];
      for (const c of cols.slice(1)) cells.push(/status/i.test(c) ? 'Not started' : /plan/i.test(c) ? '0/TBD' : '-');
      let at = end;
      for (const i of body) {
        const m = rowNumRe.exec(L[i] as string) as RegExpExecArray;
        if (before(n, m[1] as string)) {
          at = i;
          break;
        }
      }
      L.splice(at, 0, `| ${cells.join(' | ')} |\n`);
      changed = true;
    }
  }

  if (changed) {
    try {
      const out = L.join('');
      writeFileSync(file, Buffer.from(rd.eol === '\r\n' ? out.replace(/\n/g, '\r\n') : out, 'latin1'));
    } catch {
      return { rc: 2, stderr: `cannot write ${file}\n`, changed: false };
    }
  }
  return { rc: 0, stderr: '', changed };
}

// Return real filenames so readers can open mixed-case summaries on Linux.
export function matchingSummaries(plans: string[], files: string[]): string[] {
  const byName = new Map(files.filter(f => /-SUMMARY\.md$/i.test(f)).map(f => [f.toLowerCase(), f]));
  const matches: string[] = [];
  for (const plan of plans) {
    const summary = byName.get(plan.toLowerCase().replace(/-plan\.md$/, '-summary.md'));
    if (summary) matches.push(summary);
  }
  return matches;
}

/** Orphan summaries must never stand in for a missing plan result. */
export function planProgress(files: string[]): { done: number; total: number } {
  const plans = files.filter(f => /-PLAN\.md$/i.test(f));
  return { done: matchingSummaries(plans, files).length, total: plans.length };
}

export function allPlansRan(files: string[]): boolean {
  const { done, total } = planProgress(files);
  return total > 0 && done === total;
}

/** the ROADMAP checklist row of phase `n` is there and unticked (`- [ ] **Phase N`) */
export function rowUnticked(text: string, n: string): boolean {
  const norm = (k: string): string => k.replace(/^0+(?=\d)/, '');
  for (const line of text.split('\n')) {
    const m = /^- \[ \] \*\*Phase (\d+(?:\.\d+)?)(?![\d.])/.exec(line);
    if (m && norm(m[1] as string) === norm(n)) return true;
  }
  return false;
}

/**
 * Phases that look done but were never marked complete (doctor T027): ROADMAP's checklist row is
 * "- [ ] **Phase N", its .planning/phases/<N>-* folder has plans and every plan has a SUMMARY, and no
 * phase-N-* branch is open (so it is merged, not in flight). gsd-core ticks the row only when
 * /gsd-verify-work sees verification "passed"; a phase landed with "human_needed" stays unticked,
 * and then gsdt-list, T040 and STATE.md all read it as not done.
 * `text` is ROADMAP.md, `phaseDirs` the names in .planning/phases, `plansOf` lists one folder's files.
 */
export function unmarkedDone(text: string, phaseDirs: string[], plansOf: (dir: string) => string[], branches: string[]): string[] {
  const norm = (k: string): string => k.replace(/^0+(?=\d)/, '');
  const dirOf = new Map<string, string>();
  for (const d of phaseDirs) {
    const m = /^(\d+(?:\.\d+)?)-/.exec(d);
    if (m && !dirOf.has(norm(m[1] as string))) dirOf.set(norm(m[1] as string), d);
  }
  const open = new Set<string>();
  for (const b of branches) {
    const m = /^phase-(\d+(?:\.\d+)?)-/.exec(b);
    if (m) open.add(norm(m[1] as string));
  }
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const m = /^- \[ \] \*\*Phase (\d+(?:\.\d+)?)(?![\d.])/.exec(line);
    if (!m) continue;
    const n = norm(m[1] as string);
    const dir = dirOf.get(n);
    if (dir === undefined || open.has(n) || out.includes(m[1] as string)) continue;
    const files = plansOf(dir);
    if (allPlansRan(files)) out.push(m[1] as string);
  }
  return out;
}

/** The title of a phase's `### Phase N:` heading (numbers compared without zero padding: 04 = 4), or null when it has none. */
export function roadmapPhaseTitle(text: string, n: string): string | null {
  const norm = (k: string): string => k.replace(/^0+(?=\d)/, '');
  for (const line of text.split('\n')) {
    const m = /^### Phase (\d+(?:\.\d+)?):(.*)$/.exec(line.trimEnd());
    if (m && norm(m[1] as string) === norm(n)) return (m[2] as string).trim();
  }
  return null;
}

/** A title as a branch or folder slug ('' when it has no a-z or 0-9). */
export const titleSlug = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
