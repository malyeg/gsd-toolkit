// One policy for the phase flow, strict guards and direct screen commands.
// A file captures evidence and reviewer attribution. It cannot prove independence.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { git, isFile, isPlan, lf, phaseFileNames } from './common.ts';
import { domainHash, domainHashFile, gitIgnored } from './domain.ts';
import { GROUPS_SUFFIX, plannedGroups } from './plan-groups.ts';
import { isGapPlan } from './planning.ts';
import { matchingSummaries } from './roadmap.ts';
import { carried } from './carry.ts';
import { codeForReview, uiField, uiFm, uiProbeDigest } from './ui.ts';

export type ReviewKind = 'validate' | 'audit';
export interface Review {
  file: string;
  problem: string;
  rows: string[];
  template: string;
  /** the current inputs: digest */
  inputs: string;
  /** the current source record: one `source:` line per input, in the digest's order */
  record: string[];
  /** false when inputs: and the record cannot be copied yet (the screen check recorded no capture) */
  copyable: boolean;
  /** the evidence is complete; what is left is a finding someone has to decide or fix */
  finding: boolean;
  /** the rows that block: open at medium or worse, or put off until a group whose turn has come */
  open: string[];
  /** the design review only: findings that the owner put off until a later group, while the build is not there yet; also when the review has another problem */
  held: Held | null;
  /** the findings of `held` whose group has its turn, or was built without the mend */
  due: string[];
  /** why nothing may be built or finished now because of such a finding: it is due, or nobody can read for which group it waits. '' = nothing. Read before any other problem of the review */
  stopped: string;
  /** the design review only: two retests of a mend are on record (`round:` lines); no gate, it only changes what to do next */
  roundsUsed: boolean;
  /** the design review only: what can wait until the build is verified, every other input, answer and finding in order.
   *  spec = the comparison with a changed UI-SPEC; design = DESIGN.md, changed since the build started; both */
  late: '' | 'spec' | 'design' | 'both';
}

export function reviewRequired(dir: string, p: string): boolean {
  return uiField(`${dir}/${p}-LAYOUT.md`, 'design-review') === 'required'
    || isFile(`${dir}/${p}-DESIGN-REVIEW.md`);
}

const prompts = {
  reviewer: 'Name the independent reviewer and their role.',
  patterns: 'Compare the task with a simpler alternative. Include repeated edits.',
  scale: 'Name the data volume, empty state and longest labels tried.',
  recovery: 'Try an error, an interruption, cancel and return. What survived?',
  context: 'Change record or scope. Compare selection, draft and summary.',
  visual: 'Check hierarchy, density, spacing and overlays at relevant widths.',
  access: 'Check keyboard focus, touch, text size and supported languages.',
};
const meaningful = (s: string, min = 3): boolean => s.length >= min && !/^(?:todo|tbd|none|pending|unknown|n\/?a|yes|no|ok|pass(?:ed)?|done|\.\.\.|<.*>)$/i.test(s);

/** a bad look line or a finding settled by its text: the owner's word, or a to-do outside this phase */
const outsideText = (s: string): boolean => {
  const m = /(?:^|;\s*)outside:([^;]*);\s*to-do:(.*)$/i.exec(s);
  return m !== null && meaningful(m[1]!.trim()) && meaningful(m[2]!.trim());
};
/** does this end with the owner's word on it? */
export const ownersWord = (s: string): boolean => /(?:^|;\s*)owner:[^:]*:/i.test(s);
export const settledText = (s: string): boolean => {
  const m = /(?:^|;\s*)owner:([^:]*):(.*)$/i.exec(s);
  return outsideText(s) || (m !== null && meaningful(m[1]!.trim(), 1) && meaningful(m[2]!.trim()));
};
const minor = (severity: string): boolean => severity === 'low' || severity === 'suggestion';
export const cellsOf = (row: string): string[] => row.split('|').map(s => s.trim());
/** a finding that still blocks: open at medium or worse, or a critical one put off */
export const openRow = (row: string): boolean => {
  const c = cellsOf(row);
  return (c[7] === 'open' && !minor(c[1] ?? '')) || (c[7] === 'later' && c[1] === 'critical');
};
/** the group before whose build a finding has to be mended, by the owner's word; 0 = none */
const holdGroup = (row: string): number => Number(/^before group (\d+)$/i.exec(cellsOf(row)[7] ?? '')?.[1] ?? 0);
/**
 * Does a line mean to put a finding off until a group? Of a row that can be read only the state says it (in a phase with groups
 * also a state that nobody knows: a typing mistake); of any other line with cells, a cell that holds nothing but "before group 3".
 */
function holdWords(line: string, planned: boolean): boolean {
  const c = cellsOf(line), state = c[7] ?? '';
  if (c.length < 2 || /^round:/.test(line)) return false;
  if (c.length !== 9 || !/^[A-Z]+-?\d+$/.test(c[0]!)) return c.some((x) => /^bef\w*[ \t]+gr\w*[ \t]*\d*$/i.test(x));
  return /^bef\w*[ \t]+gr/i.test(state) || (planned && !['open', 'fixed', 'accepted', 'later'].includes(state));
}
/** the owner's word for it names the group and its title: when the groups are cut anew, the hold is not moved in silence */
const HOLD_WORD = /^owner: ([^:]+): before group (\d+) "(.+?)": (.+)$/i;
const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** a finding put off for later that the owner has to see */
export const putOffRow = (row: string): boolean => cellsOf(row)[7] === 'later' && !minor(cellsOf(row)[1] ?? '');

/** the ids of the open findings that do not block */
export const smallOpen = (rows: string[]): string[] => rows.map(cellsOf).filter(c => c[7] === 'open' && minor(c[1] ?? '')).map(c => c[0] ?? '');

/** The marks of a design review: did this phase cause the finding? A review with this line has one, and its reason, at the front of each impact cell. */
const MARKS = 'asked, side effect, next door';
const USED = 'Two rounds are used: take the mend back for a smaller cure, or ask the owner';
/** what is wrong with the mark of a row ('' = nothing) */
function markProblem(id: string, impact: string, state: string): string {
  const m = /^(asked|side effect|next door):([^;]*);(.*)$/.exec(impact);
  if (!m || !meaningful(m[2]!.trim(), 2) || !meaningful(m[3]!.trim())) return `${id} needs a mark in its impact cell: asked, side effect or next door, a colon, why, then ; and the impact`;
  // what nobody asked for gets into the design by the owner's word only
  if (m[1] === 'next door') return ['later', 'accepted'].includes(state) ? '' : `${id} is next door: put it off (state later, with a to-do), or record the owner’s word for it (accepted)`;
  return state === 'later' ? `${id} is ${m[1] === 'asked' ? 'asked for' : 'a side effect of this phase'}: never later, mend it or ask the owner` : '';
}

// ── mend it before group <N> ──────────────────────────────────────────────────
/** The lowest group that waits, the findings it waits for, and the one wave that may be built now. */
export type Held = { group: number; ids: string[]; wave: number };
/**
 * May a finding wait for its group? `why` says for each group why not ('' = it may): the hold is good only while the phase is
 * planned in groups, nothing of that group or a later one is built, and the next wave holds only plans of earlier groups.
 * A plan that no group names belongs to the last one, but a gap plan to none: it is the mend of what is built, or of a finding. `unread`: what is wrong with the row itself; that stops the build too,
 * so a mend is never forgotten in silence.
 */
function holds(dir: string, p: string): { wave: number; planned: boolean; why: (group: number) => string; unread: (row: string) => string } {
  let names: string[] = [];
  try {
    names = phaseFileNames(dir);
  } catch { /* no folder: no groups */ }
  const file = path.join(dir, p + GROUPS_SUFFIX), groups = isFile(file) ? plannedGroups(readFileSync(file, 'utf8')) : [];
  const plans = names.filter((n) => isPlan(p, n)).map((n) => ({
    built: matchingSummaries([n], names).length > 0,
    group: groups.find((g) => g.plans.includes(n))?.nr ?? (isGapPlan(readFileSync(path.join(dir, n), 'utf8')) ? 0 : Infinity),
    wave: Number(/^wave:[ \t]*"?(\d+)"?[ \t]*$/m.exec(readFileSync(path.join(dir, n), 'utf8').split(/^---[ \t]*\r?$/m)[1] ?? '')?.[1] ?? NaN),
  }));
  const waits = plans.filter((x) => !x.built), wave = Math.min(...waits.map((x) => x.wave)); // one plan without a wave: NaN, and nothing may wait
  return {
    wave,
    planned: groups.length > 0,
    unread: (row) => {
      const c = cellsOf(row), id = c[0] ?? '', nr = holdGroup(row), g = groups.find((x) => x.nr === nr), word = HOLD_WORD.exec(c[8] ?? '');
      if (c.length !== 9 || nr === 0) return `${id}: nobody can read before which group it is mended. The state is \`before group <N>\`, and no cell holds a |`;
      if (groups.length === 0) return `${id} waits for group ${nr}, but this phase is not planned in groups`;
      if (g === undefined) return `${id} waits for group ${nr}, but there is no group ${nr} with plans`;
      const right = `owner: <who>: before group ${nr} "${g.title.replace(/[|"]/g, ' ')}": <their words>`;
      if (word === null || Number(word[2]) !== nr || !meaningful(word[1]!.trim(), 1) || !meaningful(word[4]!.trim())) return `${id} waits for group ${nr}: its last cell has to say ${right}`;
      if (plain(word[3]!) !== plain(g.title)) return `${id} waits for group ${nr} "${word[3]}", and group ${nr} is "${g.title}" now: ask the user before which group it is mended, then write ${right}`;
      return Number.isNaN(wave) ? `${id} waits for group ${nr}, but a plan does not say its wave` : '';
    },
    why: (group) => {
      if (plans.some((x) => x.built && x.group !== Infinity && x.group >= group)) return `group ${group} is being built already`;
      return waits.length === 0 || waits.some((x) => x.wave === wave && x.group >= group) ? 'its turn is now' : '';
    },
  };
}

/** The rows that wait for a group, taken along into another version of the review: `to` with each of them in it. Without this the owner's
    word is lost when the review goes back to an older one, or a job makes it anew. The same finding
    is the one with the same screen and impact. `newer`: `to` was written after the word, so what it says is fixed is fixed, and a finding in
    other words is the same one when its number, severity, screen and steps are. In doubt the row stands there twice: a hold on a finding
    that the owner did not see would let it through. */
export function carryHolds(from: string, to: string, newer: boolean): string {
  const rows = lf(from).split('\n').map((l) => l.trim()), held = rows.filter((l) => holdWords(l, false));
  const ls = lf(to).split('\n'), at = ls.findIndex((l) => /^## Findings[ \t]*$/.test(l)), next = at < 0 ? -1 : ls.findIndex((l, i) => i > at && /^#{1,6} /.test(l));
  const head = at < 0 ? [...ls, '', '## Findings'] : ls.slice(0, at + 1), tail = next < 0 ? [] : ls.slice(next), list = at < 0 ? [] : ls.slice(at + 1, next < 0 ? undefined : next);
  while (list.length > 0 && list.at(-1)!.trim() === '') list.pop();
  if (list.length === 0) list.push('');
  let changed = false;
  const sameCells = (x: string[], y: string[], at: number[]): boolean => x.length === 9 && y.length === 9 && at.every((i) => plain(x[i]!) === plain(y[i]!));
  // mended since: the older review does not know it yet
  if (!newer) list.forEach((l, i) => {
    const done = holdGroup(l) > 0 ? rows.map(cellsOf).find((x) => x[7] === 'fixed' && sameCells(x, cellsOf(l), [2, 5])) : undefined;
    if (done !== undefined) { list[i] = [...cellsOf(l).slice(0, 7), done[7], done[8]].join(' | '); changed = true; }
  });
  for (const row of held) {
    const c = cellsOf(row), cells = list.map(cellsOf);
    if (list.some((l) => l.trim() === row)) continue;
    const sure = cells.findIndex((x) => sameCells(x, c, [2, 5])), i = sure >= 0 || !newer ? sure : cells.findIndex((x) => sameCells(x, c, [0, 1, 2, 3]));
    if (i >= 0) {
      const x = cells[i]!;
      if (holdGroup(list[i]!) > 0 || (newer && ['fixed', 'accepted'].includes(x[7]!))) continue;
      list[i] = [...(newer ? x : [x[0]!, ...c.slice(1)]).slice(0, 7), c[7], c[8]].join(' | ');
    } else {
      const taken = cells.map((x) => x[0] ?? ''), letters = /^[A-Z]+-?/.exec(c[0] ?? '')?.[0] ?? '';
      let nr = 1;
      while (taken.includes(`${letters}${nr}`) || held.some((h) => cellsOf(h)[0] === `${letters}${nr}`)) nr++;
      list.push(letters !== '' && taken.includes(c[0]!) ? [`${letters}${nr}`, ...c.slice(1)].join(' | ') : row);
    }
    changed = true;
  }
  if (!changed) return to;
  const text = [...head.map((l) => (/^findings:[ \t]*none[ \t]*$/.test(l) ? 'findings: listed' : l)), ...list, '', ...tail].join('\n');
  return to.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
}

/** `others` = pass over the rows that block, to see whether everything else is in order; `marked` = a design review with marks */
/** May a finding wait for this group now? '' = yes, else why not: the foreman offers only what is taken here. */
export function mayWait(dir: string, p: string, group: number): string {
  const h = holds(dir, p);
  return !h.planned ? 'the phase is not planned in groups' : Number.isNaN(h.wave) ? 'a plan does not say its wave' : h.why(group);
}

function findingsProblem(rows: string[], declared: string, pre: boolean, others = false, marked = false, used = false, build: ReturnType<typeof holds> | null = null): string {
  if (declared === 'none' && !rows.length) return '';
  if (declared !== 'listed' || !rows.length) return 'set findings: none or findings: listed with one row per issue';
  const ids = new Set<string>();
  for (const row of rows) {
    const cells = row.split('|').map(s => s.trim());
    const [id = '', severity = '', , , , , , state = '', evidence = ''] = cells;
    if (cells.length !== 9 || !/^[A-Z]+-?\d+$/.test(id) || ids.has(id)
        || !['critical', 'high', 'medium', 'low', 'suggestion'].includes(severity)
        || (!['open', 'fixed', 'accepted', ...(pre && !marked ? [] : ['later'])].includes(state) && !(pre && holdGroup(row) > 0)) || cells.slice(2, 7).some(s => !meaningful(s, 1))) {
      return 'malformed or duplicate finding in row ' + (ids.size + 1);
    }
    ids.add(id);
    const group = holdGroup(row), odd = group > 0 ? build?.unread(row) ?? '' : '';
    if (odd !== '') return odd;
    const mark = marked ? markProblem(id, cells[5] ?? '', state) : '';
    if (mark) return mark;
    if (state === 'open' && !others && !['low', 'suggestion'].includes(severity)) return `${id} is open (${severity}). ${used ? USED : 'Fix and retest or record the owner’s explicit exception'}`;
    if (state === 'later' && !outsideText(evidence)) return `${id} needs outside: why this phase did not cause it; to-do: where it is saved`;
    const due = group > 0 ? build?.why(group) ?? '' : '';
    if (due !== '' && !others) return `${id} (${severity}) was to be mended before group ${group}, and ${due}. ${used ? USED : 'Fix and retest'}`;
    if (others && (openRow(row) || due !== '')) continue;
    if (state === 'later' && severity === 'critical') return `${id} is critical: fix it, or record the owner’s explicit exception`;
    if (state === 'fixed' && (!meaningful(evidence) || HOLD_WORD.test(evidence))) return `${id} needs retest evidence`;
    if (state === 'accepted' && HOLD_WORD.test(evidence)) return `${id}: that is the owner’s word to mend it before a group. To leave it as it is takes a new one: owner: name: decision and reason`;
    if (state === 'accepted') {
      const decision = /^owner: ([^:]+): (.+)$/i.exec(evidence);
      if (!decision || !meaningful(decision[1]!.trim(), 1) || !meaningful(decision[2]!.trim())) {
        return `${id} needs owner: name: decision and reason`;
      }
    }
  }
  return '';
}

// ── the source record ─────────────────────────────────────────────────────────
// One line per entry of the snapshot behind inputs:, in its order:
//   source: <label> <the entry as JSON>
// The JSON is the entry itself (a [path, hash] pair or a live string), so the
// record re-hashes to inputs: by the same function. The label is a fixed word;
// it is checked against the entry's place, never trusted. The record only
// names inputs to look at: it never narrows a review or refreshes a digest.
type Entry = { label: string; value: unknown };
const LABEL_WORDS: Record<string, string> = {
  layout: 'layout', requirements: 'requirements', 'design-system': 'design system', sketch: 'sketch',
  capture: 'capture', code: 'code', probes: 'probes',
};
const LABEL_ORDER = Object.keys(LABEL_WORDS);
const FULL = 'full review';
const recordLine = (e: Entry): string => `source: ${e.label} ${JSON.stringify(e.value)}`;
const digest = (entries: Entry[]): string => domainHash(JSON.stringify(entries.map(e => e.value)));
const isPair = (v: unknown): v is [string, string] =>
  Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string';

/** The stored record, or null when it is missing, malformed, out of place or does not reproduce `inputs`. */
function storedRecord(lines: string[], pre: boolean, inputs: string): Entry[] | null {
  if (!lines.length || !inputs) return null;
  const entries: Entry[] = [];
  for (const l of lines) {
    const m = /^source: ([a-z-]+) (.+)$/.exec(l.trimEnd());
    if (!m) return null;
    try {
      entries.push({ label: m[1]!, value: JSON.parse(m[2]!) });
    } catch {
      return null;
    }
  }
  // the places: layout, requirements, design-system, sketch…, then (audit) capture, code[, probes]
  const want = ['layout', 'requirements', 'design-system'];
  let i = 0;
  for (; i < 3; i++) if (entries[i]?.label !== want[i] || !isPair(entries[i]!.value)) return null;
  for (; entries[i]?.label === 'sketch'; i++) if (!isPair(entries[i]!.value)) return null;
  const live = pre ? [] : ['capture', 'code', 'probes'];
  for (const label of live) {
    const e = entries[i];
    if (!e && label === 'probes') break;
    if (e?.label !== label || typeof e.value !== 'string' || (label === 'probes' && !e.value)) return null;
    i++;
  }
  if (i !== entries.length) return null;
  const keys = new Set(entries.map(entryKey));
  if (keys.size !== entries.length) return null;
  return digest(entries) === inputs ? entries : null;
}
const entryKey = (e: Entry): string => e.label === 'sketch' && isPair(e.value) ? 'sketch\0' + e.value[0] : e.label;

/** the phase's plans and how many of them are built. From the first one on, DESIGN.md changes because the plans say so */
/** a plan of the phase waits for its build: what it changes in the screens can still be refused, also when others are built */
export const plansWait = (dir: string, p: string): boolean => { const b = builtPlans(dir, p); return b.done < b.total; };
export function builtPlans(dir: string, p: string): { done: number; total: number } {
  let names: string[] = [];
  try {
    names = phaseFileNames(dir);
  } catch {
    return { done: 0, total: 0 };
  }
  const plans = names.filter(x => x.startsWith(p + '-') && /^\d.*-PLAN\.md$/.test(x.slice(p.length + 1)));
  return { done: matchingSummaries(plans, names).length, total: plans.length };
}
/** the record differs from the inputs in DESIGN.md and in nothing else */
function onlyDesign(before: Entry[], now: Entry[]): boolean {
  if (before.length !== now.length) return false;
  const moved = now.filter((e, i) => entryKey(e) !== entryKey(before[i]!) || JSON.stringify(e.value) !== JSON.stringify(before[i]!.value));
  return moved.length === 1 && moved[0]!.label === 'design-system';
}

/** `changed: …; added: …; removed: …; full review` — fixed words only (never a `|`). */
function recordNames(before: Entry[], now: Entry[], fulls: number, late: boolean): string {
  const old = new Map(before.map(e => [entryKey(e), JSON.stringify(e.value)]));
  const cur = new Map(now.map(e => [entryKey(e), JSON.stringify(e.value)]));
  const label = (k: string): string => k.split('\0')[0]!;
  const sets = { changed: new Set<string>(), added: new Set<string>(), removed: new Set<string>() };
  for (const [k, v] of cur) {
    if (!old.has(k)) sets.added.add(label(k));
    else if (old.get(k) !== v) sets.changed.add(label(k));
  }
  for (const k of old.keys()) if (!cur.has(k)) sets.removed.add(label(k));
  const parts = Object.entries(sets).filter(([, s]) => s.size)
    .map(([what, s]) => `${what}: ${LABEL_ORDER.filter(l => s.has(l)).map(l => LABEL_WORDS[l]).join(', ')}`);
  // two full audits are done (one, when the phase is past secure: its late round, or when the pictures are the same) and only the build moved: the repairs are retested, not the whole again
  const built = !sets.added.size && !sets.removed.size && [...sets.changed].every(l => ['capture', 'code', 'probes'].includes(l));
  return parts.length ? `${parts.join('; ')}; ${built && fulls >= (late || [...sets.changed].every(l => l === 'code') ? 1 : 2) ? 'retest' : FULL}` : '';
}

/** the layout without its `moves:` lines: which spots are not compared is found after the build, and says nothing about the design */
function layoutHash(f: string): string {
  try {
    return domainHash(readFileSync(f, 'utf8').split('\n').filter((l) => !/^moves:/.test(l)).join('\n'));
  } catch {
    return '';
  }
}

export function inspectReview(repo: string, dir: string, p: string, kind: ReviewKind): Review {
  const pre = kind === 'validate';
  const prefix = path.join(dir, p + '-');
  const file = prefix + (pre ? 'DESIGN-REVIEW.md' : 'UX-AUDIT.md');
  const layout = prefix + 'LAYOUT.md';
  const sketch = uiField(layout, 'sketch');
  const spec = domainHashFile(prefix + 'UI-SPEC.md') || 'pending';
  const check = prefix + 'UI-CHECK.md';
  const capture = uiFm(check, 'capture');
  const probes = pre ? '' : uiProbeDigest(check);
  const sources = [layout, prefix + 'SPEC.md', path.join(repo, '.planning/design/DESIGN.md')];
  if (sketch && !/^skip\b/.test(sketch)) {
    // Include the actual prototype. A winner label can survive a redesign.
    const files = git(repo, ['--literal-pathspecs', 'ls-files', '-z', '-co', '--exclude-standard', '--', sketch]);
    if (files.status === 0) {
      for (const f of files.stdout.split('\0').filter(Boolean).sort()) {
        if (/\.(?:html?|jsx?|tsx?|css|md|json|svg)$/i.test(f)) sources.push(path.join(repo, f));
      }
    }
  }
  const fileLabel = ['layout', 'requirements', 'design-system'];
  const snapshot: Entry[] = sources.map((f, i) => ({
    label: fileLabel[i] ?? 'sketch',
    value: [path.relative(repo, f).split(path.sep).join('/'), i === 0 ? layoutHash(f) : domainHashFile(f)],
  }));
  if (!pre) {
    snapshot.push({ label: 'capture', value: capture }, { label: 'code', value: codeForReview(dir, p, uiFm(check, 'code')) });
    if (probes) snapshot.push({ label: 'probes', value: probes });
  }
  // the audit of a check whose product files and pictures were the same (src/carry.ts): its `code` stands for the one of now
  if (!pre && isFile(file)) {
    const had = /^source: code "([0-9a-f+]+|[0-9a-f]+\+none)"\r?$/m.exec(readFileSync(file, 'utf8'))?.[1], at = snapshot.find((e) => e.label === 'code')!;
    if (had !== undefined && carried(check).some((c) => codeForReview(dir, p, c) === had)) at.value = had;
  }
  const inputs = digest(snapshot);
  const record = snapshot.map(recordLine);
  const template = [
    '# ' + (pre ? 'Independent design review' : 'Exploratory screen audit'),
    '', 'inputs: ' + inputs, ...record, 'spec: ' + spec, ...(pre ? [] : ['capture: ' + capture]), '',
    ...(pre ? ['After the UI specification is written, describe which decisions you compared and any corrections.', 'comparison: pending', '']
      : ['Describe an unscripted task you tried in the running app, the choices you made and the result.', 'exploration:', '']),
    ...(pre ? [] : ['A full audit, once its evidence is written, adds a line of its own: `full:` and the capture.', '']),
    'Record what happened, including mistakes. Use isolated test data.',
    'Explain any inapplicable check. Keep each answer on its own line.', '',
    ...Object.entries(prompts).flatMap(([key, prompt]) => [prompt, key + ':', '']),
    'Set findings to none or listed. Put one unbulleted row per issue below the heading.',
    'ID | severity | screen | steps | evidence | impact | remedy | state | retest or owner: name: reason',
    'Use critical, high, medium, low or suggestion. State is open, fixed or accepted.',
    ...(pre && isFile(prefix.slice(0, -1) + GROUPS_SUFFIX) ? ['When the owner says so, a finding about screens that a later group builds has the state `before group <N>` and the last cell `owner: name: before group <N> "<its title>": their words`: the groups before it are built, group N waits for the mend'] : []),
    ...(pre ? ['Each impact cell begins with a mark and why: `asked:` (it breaks what was agreed), `side effect:` (this phase makes something worse) or `next door:`',
      '(there before, or a wish nobody asked for), then `;` and the impact. Next door is later; its last cell says outside: why; to-do: where it is saved',
      'After each retest of a mend add a line above findings: `round: <n> | what was mended | what the retest found`. Two at most', 'marks: ' + MARKS] : ['A real finding this phase did not cause, and that is not critical, can be later. Its last cell then says outside: why; to-do: where it is saved']),
    'findings:', '', '## Findings', '',
  ].join('\n');
  const rows: string[] = [];
  let blocks: string[] = [], held: Held | null = null, due: string[] = [], stopped = '';
  const result = (problem: string, copyable = true, more: { finding?: boolean; roundsUsed?: boolean; late?: Review['late'] } = {}): Review =>
    ({ file, problem, rows, template, inputs, record, copyable, finding: false, open: blocks, held, due, stopped, roundsUsed: false, late: '', ...more });
  if (!isFile(file)) return result('missing ' + path.basename(file));
  if (gitIgnored(repo, file)) return result(path.basename(file) + ' is ignored by Git');
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const sections = text.split(/^## Findings[ \t]*$/m), meant = pre && text.split('\n').some((l) => holdWords(l, false));
  const build = pre && (meant || isFile(path.join(dir, p + GROUPS_SUFFIX))) ? holds(dir, p) : null;
  if (sections.length !== 2) {
    if (meant || build?.planned) stopped = `${path.basename(file)} has no single ## Findings section, so nobody can read which finding waits for which group`;
    return result('expected exactly one ## Findings section');
  }
  rows.push(...sections[1]!.split('\n').map(l => l.trim()).filter(Boolean));
  const late = (group: number): string => build?.why(group) ?? '', turn = rows.filter((x) => holdGroup(x) > 0 && late(holdGroup(x)) !== '');
  blocks = rows.filter((x) => openRow(x) || turn.includes(x));
  due = turn.map((x) => cellsOf(x)[0] ?? '');
  // also a line outside the list, and in a phase in groups a broken row: it may be such a finding. The list ends at the next heading
  const list = sections[1]!.split(/^#{1,6} /m)[0]!.split('\n').map((l) => l.trim());
  const lost = build === null ? undefined : text.split('\n').find((l) => holdWords(l, false) && !list.includes(l.trim()))
    ?? list.find((x) => holdWords(x, build.planned) && build.unread(x) !== '') ?? (build.planned ? list.find((x) => x.includes('|') && cellsOf(x).length !== 9) : undefined);
  if (lost !== undefined) stopped = build!.unread(lost.trim()) || `${cellsOf(lost)[0]} waits for a group, but stands outside the list under ## Findings`;
  else if (turn.length > 0) stopped = turn.map((x) => `${cellsOf(x)[0]} was to be mended before group ${holdGroup(x)}, and ${late(holdGroup(x))}`).join('; ');
  const waiting = rows.map(holdGroup).filter((n) => n > 0 && late(n) === '');
  if (build !== null && waiting.length > 0) {
    const group = Math.min(...waiting);
    held = { group, ids: rows.filter((x) => holdGroup(x) === group).map((x) => cellsOf(x)[0] ?? ''), wave: build.wave };
  }
  const field = (key: string): string => {
    const matches = sections[0]!.split('\n').filter(l => l.startsWith(key + ':'));
    return matches.length === 1 ? matches[0]!.slice(key.length + 1).trim() : '';
  };
  const specProblem = field('spec') !== spec ? 'Check the UI specification against the reviewed design before updating spec: ' + spec : '';
  const storedInputs = field('inputs');
  const evidence = Object.keys(prompts).find(key => !meaningful(field(key)));
  const said = sections[0]!.split('\n').filter(l => /^[^a-z]*marks[^a-z]*:/i.test(l)); // also one that was indented or changed
  const marked = pre && said.length > 0; // no such line: a review from before the marks
  const roundsUsed = marked && blocks.length > 0 && sections[0]!.split('\n').filter(l => /^round:/.test(l)).length >= 2;
  const finding = marked && (said.length > 1 || said[0]!.trimEnd() !== `marks: ${MARKS}`) ? `expected one line \`marks: ${MARKS}\`` : findingsProblem(rows, field('findings'), pre, false, marked, roundsUsed, build);
  // a finding whose turn has come is no doubt about what was compared before: DESIGN.md changed by the build is still only that
  const onlyDue = turn.length > 0 && blocks.length === turn.length && findingsProblem(rows, field('findings'), pre, true, marked, false, build) === '';
  const settled = pre && !evidence && (!finding || onlyDue) && spec !== 'pending' && meaningful(field('comparison'));
  if (!pre && !capture) {
    // the check holds no capture: nothing to retest against or copy; a new screen check comes first
    const stale = `stale review (the screen check recorded no capture; ${FULL}). Run gsdt-screens check ${p.replace(/^0+(?=\d)/, '')} again before updating the audit`;
    return result(specProblem ? `${stale}. ${specProblem}` : stale, false);
  }
  if (storedInputs !== inputs || (!pre && field('capture') !== capture)) {
    // The names only say where to look first: the review stays full and every check below still applies.
    let names = '';
    // the inputs are the same: only the review's own capture line is off (missing, twice or another); no input changed
    if (storedInputs === inputs) names = `the capture line does not match the check; ${FULL}`;
    else {
      const stored = storedRecord(sections[0]!.split('\n').filter(l => l.startsWith('source:')), pre, storedInputs);
      const fulls = new Set(pre ? [] : sections[0]!.split('\n').filter(l => l.startsWith('full:')).map(l => l.slice(5).trim()).filter(Boolean));
      if (stored && settled && onlyDesign(stored, snapshot) && builtPlans(dir, p).done > 0) {
        const late = `stale review (changed: design system; the build changed it). After the build, compare only the changed lines of DESIGN.md with the reviewed design, once. Then update inputs: ${inputs}`;
        return result(specProblem ? `${late}. ${specProblem}` : late, true, { late: specProblem ? 'both' : 'design' });
      }
      if (stored) names = recordNames(stored, snapshot, fulls.size, isFile(prefix + 'SECURITY.md'));
    }
    const stale = `stale review (${names || 'no per-input record; ' + FULL}). Retest changes before updating inputs: ${inputs}${pre ? '' : ' and capture: ' + capture}${roundsUsed ? `. ${USED}` : ''}`;
    return result(specProblem ? `${stale}. ${specProblem}` : stale, true, { roundsUsed });
  }
  if (specProblem) return result(specProblem, true, { late: settled ? 'spec' : '' });
  if (evidence) return result('needs evidence for ' + evidence);
  if (pre && spec !== 'pending' && !meaningful(field('comparison'))) {
    return result('needs comparison of the UI specification with the reviewed design');
  }
  if (!pre && !meaningful(field('exploration'))) return result('needs evidence of unscripted exploration');
  return result(finding, true, { roundsUsed, finding: blocks.length > 0 && findingsProblem(rows, field('findings'), pre, true, marked, false, build) === '' });
}

/** Create only on explicit request. A changed input must never erase prior findings. */
export function prepareReview(repo: string, review: Review): void {
  if (!isFile(review.file)) {
    if (gitIgnored(repo, review.file)) throw new Error(path.basename(review.file) + ' is ignored by Git');
    writeFileSync(review.file, review.template, { flag: 'wx' });
  }
}
