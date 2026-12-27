// src/context.ts — port of lib/context.sh: what GSD adds to an agent's context,
// for gsdt-doctor. lib/context.sh stays while a bash caller needs it (none left
// after P5: only the old doctor oracle in tests/fixtures/p5-old-bins/).
//
// Every session lists each installed skill's and agent's name and description;
// gsd-core installs ~75 skills and ~35 agents. A skill's full text loads only
// when it runs, so only the listing is counted. Tokens are estimated as
// characters / 4. Reads files only; node runs only to read gsd-core's own
// skill-group list (clusters.cjs), never anything that changes state.
import { relUnder, spawnSyncX as spawnSync } from './spawn.ts';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { chomp, claudeConfigured, commandOnPath, confGet, git, isDir, isFile, phaseFileNames, wordCount } from './common.ts';
import { compactResolve, providerSkillRoot } from './provider.ts';
import { matchingSummaries } from './roadmap.ts';
import { uiGates } from './ui.ts';
import { strayFiles, type Stray } from './phase-files.ts';

/** GSD_CONTEXT_BIG_KIB — a GSD planning file, or AGENTS.md, over this is noted */
export const CONTEXT_BIG_KIB = 32;

/** a CLAUDE.md over this is noted: Claude loads it whole at the start of every session */
export const CLAUDE_MD_BIG_KIB = 16;
/** Claude's memory index (MEMORY.md) over this is noted: it should be one short line per memory */
export const CLAUDE_MEMORY_BIG_KIB = 8;

/**
 * Bytes of the "Technology Stack" block gsd-core writes into a CLAUDE.md
 * (`<!-- GSD:stack-start … -->` to `<!-- GSD:stack-end -->`), 0 when none.
 * gsd-core copies nearly all of research/STACK.md into it, so it is often most of the file.
 */
export function gsdStackBlockBytes(text: string): number {
  const a = text.indexOf('<!-- GSD:stack-start');
  if (a < 0) return 0;
  const b = text.indexOf('<!-- GSD:stack-end -->', a);
  if (b < 0) return 0;
  return Buffer.byteLength(text.slice(a, b), 'utf8');
}

/** planning_max_kib default: a planning file over this is a warning (or, strict, stops gsdt-start) */
export const PLANNING_MAX_KIB = 64;

/** The planning files GSD reads at nearly every step. */
export const PLANNING_READ_FILES = ['ROADMAP.md', 'REQUIREMENTS.md', 'STATE.md', 'PROJECT.md'] as const;

export type PlanningSize = {
  mode: 'warn' | 'strict' | 'off';
  /** the limit in KiB (`planning_max_kib`, else PLANNING_MAX_KIB) */
  limit: number;
  /** files over the limit, biggest first */
  big: { rel: string; bytes: number }[];
};

/** `planning_size` and `planning_max_kib` from .gsd.conf, and the planning files over the limit. */
export function planningSize(main: string): PlanningSize {
  const m = confGet(main, 'planning_size');
  const mode = m === 'strict' || m === 'off' ? m : 'warn';
  const raw = confGet(main, 'planning_max_kib');
  const limit = /^[0-9]+$/.test(raw) && Number.parseInt(raw, 10) > 0 ? Number.parseInt(raw, 10) : PLANNING_MAX_KIB;
  const big: { rel: string; bytes: number }[] = [];
  if (mode !== 'off') {
    for (const f of PLANNING_READ_FILES) {
      const rel = `.planning/${f}`;
      let bytes = 0;
      try {
        bytes = statSync(`${main}/${rel}`).size;
      } catch {
        continue;
      }
      if (bytes > limit * 1024) big.push({ rel, bytes });
    }
    big.sort((a, b) => b.bytes - a.bytes);
  }
  return { mode, limit, big };
}

// ── files of a phase that are too big (docs/plan-big-phases.md, "The first small piece") ──
// Words only: no gate looks at this, and no file is changed.

export type SizeLine = {
  /** the path in the checkout */
  rel: string;
  size: number;
  limit: number;
  unit: 'KiB' | 'words';
  bytes: number;
  /** what is said about it; plans are said together (sizeLines) */
  line: string;
};

const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** Where a builder's memory is squeezed: what this session was started with, else the project's; 0 = the CLI's own */
function compactPoint(repo: string): number {
  const own = process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? '';
  if (/^[1-9][0-9]*$/.test(own)) return Number(own);
  const c = compactResolve(repo);
  return c.ok ? Number(c.value) : 0;
}

/**
 * The most words of a plan that one builder can hold, 0 = not known. A builder uses about 140,000 tokens whatever its
 * plan says, and about 15,000 for each 1,000 words of it; 20 leaves room. Measured on Claude builders only.
 */
function planWords(repo: string): number {
  const at = compactPoint(repo);
  return at === 0 || !claudeConfigured(repo) ? 0 : Math.max(1000, Math.floor((at - 140000) / 20));
}

/** A smaller limit cannot be met by splitting: in the saved plans one task alone took up to 5,300 words. */
const SPLITTABLE = 6000;
/** The most words that gsdt-plan lets a plan have, 0 = no limit: planWords, where a plan over it can be split. Below that the flow only warns. */
export function planWordsMost(repo: string): number {
  const most = planWords(repo);
  return most >= SPLITTABLE ? most : 0;
}

/** The name in a `## Name ##` line, null = no such heading. Plain steps: one pattern for all of it takes minutes on a long run of spaces. */
function headingName(l: string): string | null {
  if (!/^##\s/.test(l)) return null;
  const s = l.slice(2).trim();
  let end = s.length;
  while (end > 0 && s[end - 1] === '#') end--;
  // the closing ones stand alone; the # of "C#" is part of the name
  const name = end === 0 || /\s/.test(s[end - 1] as string) ? s.slice(0, end) : s;
  return name.slice(0, 40).replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
}

/** ` ; biggest parts: Words 64, Layout 19`: the two biggest `##` parts, in KiB; '' with none of 1 KiB */
function biggestParts(text: string): string {
  const parts: { name: string; bytes: number }[] = [];
  let fence = false;
  for (const l of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const name = fence ? null : headingName(l);
    if (name !== null) parts.push({ name, bytes: 0 });
    const last = parts[parts.length - 1];
    if (last !== undefined) last.bytes += Buffer.byteLength(l, 'utf8') + 1;
  }
  const top = parts.sort((a, b) => b.bytes - a.bytes).slice(0, 2).filter((p) => p.bytes >= 1024);
  return top.length === 0 ? '' : `; biggest parts: ${top.map((p) => `${p.name} ${Math.floor(p.bytes / 1024)}`).join(', ')}`;
}

/** The pages a UI-SPEC has a `## Page: /path` heading for, [] = none; one inside a code block or a comment is an example */
export function specPages(text: string): string[] {
  let fence = false;
  return [...new Set(text.replace(/<!--[\s\S]*?-->|<pre\b[\s\S]*?<\/pre>/gi, '').split('\n').flatMap((l) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const page = fence ? null : /^##[ \t]+Page:[ \t]*`?([^\s`]+)/i.exec(l);
    return page === null ? [] : [page[1] as string];
  }))];
}

/** A UI-SPEC over this many words says how to read it: 105 saved ones have 4,752 in the middle, 25 are over it. */
const SPEC_WORDS = 8000;
const specCure = (text: string): string => (specPages(text).length > 0
  ? 'Read it by heading: "## Shared" and your page, and another page before you change something on it'
  : 'It has no page headings: read only the parts this step needs, and at the next ui-phase write what holds for all pages under "## Shared" and each page under "## Page: /path". An agreed spec stays as it is');

/** Files no gate, hash or yes of the owner rests on: a part of them may go to another file. */
const MOVABLE = /-(RESEARCH|PATTERNS|DISCUSSION-LOG)\.md$/;

function sizeCure(name: string): string {
  const look = /^0*([0-9]+(?:\.[0-9]+)?)-UI-LOOK\.md$/.exec(name);
  if (look) return `Once every line has its answer, gsdt-ui look ${look[1]} moves the ok lines into a file beside it`;
  if (name === 'DESIGN.md') return 'Each step with screens reads it: the gsdt-compact skill shows what can go';
  if (MOVABLE.test(name)) return 'Put the parts that few steps need, word for word, into a file beside it and name that file here';
  return 'Read it by heading, only the parts this step needs: one read gives about 100 KiB';
}

/** The files of the phase folder `pd` ('' = none) and DESIGN.md that are over the limit, biggest first; a plan that is
 *  not built yet goes by its words. `planning_size = off`: nothing. */
export function phaseSizes(repo: string, pd: string): SizeLine[] {
  const { mode, limit } = planningSize(repo);
  if (mode === 'off') return [];
  let names: string[] = [];
  try {
    names = pd === '' ? [] : phaseFileNames(pd).filter((n) => /\.md$/i.test(n)).sort();
  } catch {
    /* no folder yet */
  }
  const most = planWords(repo);
  const files: SizeLine[] = [];
  const plans: SizeLine[] = [];
  for (const file of [...names.map((n) => `${pd}/${n}`), `${repo}/.planning/design/DESIGN.md`]) {
    const name = file.slice(file.lastIndexOf('/') + 1);
    try {
      const st = statSync(file);
      if (!st.isFile() || name.endsWith('-UI-LOOK-ok.md')) continue; // the side file: no step reads it
      const rel = relUnder(repo, file);
      const isPlan = /^[0-9]+(\.[0-9]+)?-[0-9].*-PLAN\.md$/.test(name); // the flow's pattern
      if (isPlan && matchingSummaries([name], names).length > 0) continue; // built: nothing to split any more
      if (isPlan && most > 0) {
        // a word and its space are two bytes at least: a smaller file is not read
        if (st.size < 2 * most) continue;
        const size = wordCount(readFileSync(file, 'utf8'));
        if (size > most) plans.push({ rel, size, limit: most, unit: 'words', bytes: st.size, line: `${name.replace(/-PLAN\.md$/i, '')} (${thousands(size)})` });
        continue;
      }
      const spec = name.endsWith('-UI-SPEC.md') && st.size >= 2 * SPEC_WORDS ? readFileSync(file, 'utf8') : '', words = wordCount(spec);
      if (words > SPEC_WORDS) files.push({ rel, size: words, limit: SPEC_WORDS, unit: 'words', bytes: st.size, line: `${name} has ${thousands(words)} words (limit ${thousands(SPEC_WORDS)})${biggestParts(spec)}. ${specCure(spec)}` });
      else if (st.size > limit * 1024) {
        const size = Math.floor(st.size / 1024);
        files.push({ rel, size, limit, unit: 'KiB', bytes: st.size, line: `${name} is ${size} KiB (limit ${limit})${biggestParts(readFileSync(file, 'utf8'))}. ${sizeCure(name)}` });
      }
    } catch {
      /* gone, or not readable: nothing to say */
    }
  }
  return [...plans.sort((a, b) => b.size - a.size), ...files.sort((a, b) => Math.floor(b.bytes / 1024) - Math.floor(a.bytes / 1024))];
}

/** What is said about them: all plans in one line, each other file in its own. */
export function sizeLines(repo: string, sizes: SizeLine[]): string[] {
  const isPlan = (s: SizeLine): boolean => s.rel.endsWith('-PLAN.md') && s.unit === 'words';
  const plans = sizes.filter(isPlan);
  const at = ` with a compact point of ${thousands(compactPoint(repo))}`;
  const one = plans.length === 1;
  return [
    ...(plans.length > 0 ? [`${plans.length} ${one ? 'plan is' : 'plans are'} over ${thousands(plans[0]!.limit)} words, about the most one builder can hold${at}: ${plans.map((p) => p.line).join(', ')}. Split ${one ? 'it' : 'them'} into smaller plans before the build`] : []),
    ...sizes.filter((s) => !isPlan(s)).map((s) => s.line),
  ];
}

/** The files of the phase folder `pd` ('' = none) that are not on the list of src/phase-files.ts. */
export function phaseStrays(repo: string, pd: string): (Stray & { rel: string })[] {
  if (pd === '') return [];
  try {
    return strayFiles(phaseFileNames(pd), confGet(repo, 'phase_files')).map((s) => ({ ...s, rel: relUnder(repo, `${pd}/${s.name}`) }));
  } catch {
    return []; // no folder yet
  }
}

/** Those whose key was not said yet in this worktree, and remembers them. The list is in git's own folder, so it is
 *  never a change of the project. */
function notSaid<T>(repo: string, items: T[], key: (item: T) => string): T[] {
  if (items.length === 0) return [];
  const dir = git(repo, ['rev-parse', '--absolute-git-dir']);
  if (dir.status !== 0) return items;
  const file = `${chomp(dir.stdout)}/gsdt-sizes-said`;
  let said: string[] = [];
  try {
    said = readFileSync(file, 'utf8').split('\n').filter((l) => l !== '');
  } catch {
    /* the first time */
  }
  const fresh = items.filter((s) => !said.includes(key(s)));
  if (fresh.length > 0) {
    try {
      writeFileSync(file, [...said, ...fresh.map(key)].map((l) => `${l}\n`).join(''));
    } catch {
      /* not writable: said again the next time */
    }
  }
  return fresh;
}

/** each file once for each size */
export const sizesNotSaid = (repo: string, sizes: SizeLine[]): SizeLine[] => notSaid(repo, sizes, (s) => `${s.size}\t${s.rel}`);

/** a file that is not on the list: once, however it grows */
export const straysNotSaid = <T extends { rel: string }>(repo: string, strays: T[]): T[] => notSaid(repo, strays, (s) => `extra\t${s.rel.replace(/[\r\n]/g, ' ')}`); // a record is one line

/** "~32.6k tokens" from a byte count (characters / 4) */
function approxTokens(bytes: number): string {
  const t = bytes / 4;
  return t >= 1000 ? `~${(t / 1000).toFixed(1)}k tokens` : `~${Math.floor(t)} tokens`;
}

/** The lines gsdt-start and gsdt-flow-next print when planning files are over the limit ([] when none). */
export function planningSizeNotice(s: PlanningSize): string[] {
  if (s.big.length === 0) return [];
  const total = s.big.reduce((n, f) => n + f.bytes, 0);
  const files = s.big.map((f) => `${f.rel} ${Math.floor(f.bytes / 1024)} KiB`).join(', ');
  return [
    `⚠ planning files over ${s.limit} KiB: ${files} (${approxTokens(total)}) — GSD reads them at nearly every step, so every session pays for them.`,
    '  Archive what has shipped: /gsd-complete-milestone (a milestone can end at any phase: put a "## vX.Y <name>" heading above its first phase in ROADMAP.md).',
    `  .gsd.conf: planning_max_kib = <KiB> moves the limit; planning_size = strict makes gsdt-start refuse a new phase, off silences this.`,
  ];
}

/** gsd_core_required_skills — names without gsd-: what the flow and gsdt-init run */
export function coreRequiredSkills(repo: string): string[] {
  const s = 'new-project ingest-docs discuss-phase plan-phase review execute-phase code-review verify-work validate-phase secure-phase ui-phase ui-review'.split(
    ' ',
  );
  if (uiGates(repo) !== 'off') s.push('sketch');
  return s;
}

/** gsd_agent_home — claude|codex → the agent's config folder (null for any other name) */
export function agentHome(agent: string): string | null {
  const nz = (v: string | undefined): string | undefined => (v === undefined || v === '' ? undefined : v);
  if (agent === 'claude') return nz(process.env.CLAUDE_CONFIG_DIR) ?? `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.claude`;
  if (agent === 'codex') return nz(process.env.CODEX_HOME) ?? `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.codex`;
  return null;
}

/** `ls -d "$d"/gsd-*\/` succeeds: some gsd-* entry that is a folder */
function hasGsdDir(d: string): boolean {
  try {
    return readdirSync(d).some((n) => n.startsWith('gsd-') && isDir(`${d}/${n}`));
  } catch {
    return false;
  }
}

/** gsd_core_skill_dir — the folder holding gsd-core's gsd-* skills for an agent (null when none) */
export function coreSkillDir(agent: string): string | null {
  const home = agentHome(agent);
  const cands = [providerSkillRoot(agent) ?? '', `${home ?? ''}/skills`];
  for (const d of cands) {
    if (d === '/skills' || d === '') continue;
    if (hasGsdDir(d)) return d;
  }
  return null;
}

/** awk's length() as the BSD awk and mawk do it: bytes (the file is read as latin1, one char per byte) */
const chars = (s: string): number => s.length;

/**
 * gsd_listing_size — [files, chars] of what an agent lists every session for
 * these files: name, description and when_to_use in a Markdown front matter
 * (indented continuation lines included), or name/description lines in a
 * .toml agent. A file with no line at all is not counted (awk never sees it).
 */
export function listingSize(files: string[]): [number, number] {
  let n = 0;
  let c = 0;
  for (const f of files) {
    let text: string;
    try {
      text = readFileSync(f, 'latin1');
    } catch {
      continue; // awk: "can't open file", the rest goes on
    }
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    if (lines.length === 0) continue;
    n++;
    const toml = /\.toml$/.test(f);
    let fm = 0;
    let k = false;
    lines.forEach((line, i) => {
      if (toml) {
        if (/^(name|description)[ \t]*=/.test(line)) c += chars(line) + 1;
        return;
      }
      if (i === 0 && /^---/.test(line)) {
        fm = 1;
        return;
      }
      if (fm === 1 && /^---/.test(line)) {
        fm = 2;
        return;
      }
      if (fm !== 1) return;
      if (/^(name|description|when_to_use):/.test(line)) {
        k = true;
        c += chars(line) + 1;
        return;
      }
      if (/^[A-Za-z_-]+:/.test(line)) {
        k = false;
        return;
      }
      if (k && /^[ \t]/.test(line)) c += chars(line) + 1;
    });
  }
  return [n, c];
}

/** gsd_tokens_fmt — chars → "~1.2k tokens" / "~300 tokens" */
export function tokensFmt(c: number): string {
  const t = Math.floor(c / 4);
  if (t >= 1000) return `~${Math.floor(t / 1000)}.${Math.floor((t % 1000) / 100)}k tokens`;
  return `~${t} tokens`;
}

export type Cluster = { group: string; on: boolean; skills: string[] };

const CLUSTER_JS = `
    const [f, s] = process.argv.slice(1);
    const C = require(f).CLUSTERS || {};
    let off = [];
    try { off = JSON.parse(require("fs").readFileSync(s, "utf8")).disabledClusters || []; } catch (e) {}
    for (const [k, v] of Object.entries(C)) console.log(k + " " + (off.includes(k) ? "off" : "on") + " " + v.join(" "));
  `;

/**
 * gsd_core_clusters — gsd-core's skill groups; off = disabled in
 * <agent home>/.gsd-surface.json (what /gsd-surface writes). Read from
 * gsd-core's clusters.cjs by a child node (as the bash did); [] without node
 * or that file.
 */
export function coreClusters(home: string): Cluster[] {
  const node = commandOnPath('node');
  if (node === null) return [];
  let f = '';
  const claude = process.env.CLAUDE_CONFIG_DIR || `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.claude`;
  for (const c of [`${home}/gsd-core/bin/lib/clusters.cjs`, `${claude}/gsd-core/bin/lib/clusters.cjs`]) {
    if (isFile(c)) {
      f = c;
      break;
    }
  }
  if (f === '') return [];
  const r = spawnSync(node, ['-e', CLUSTER_JS, f, `${home}/.gsd-surface.json`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const out: Cluster[] = [];
  for (const line of (r.stdout ?? '').split('\n')) {
    // read -r g st rest (default IFS)
    const m = /^[ \t]*(\S+)(?:[ \t]+(\S+)(?:[ \t]+(.*?))?)?[ \t]*$/.exec(line);
    if (!m) continue;
    const [, g, st = '', rest = ''] = m;
    out.push({ group: g as string, on: st === 'on', skills: rest.split(/[ \t]+/).filter((x) => x !== '') });
  }
  return out;
}

/**
 * gsd_core_hideable — groups the toolkit does not need that still have skills
 * installed: [group, skills, chars]. A group is hideable only when none of its
 * skills is required (gsd-core removes every skill of a disabled group).
 */
export function coreHideable(repo: string, agent: string): Array<[string, number, number]> {
  const sd = coreSkillDir(agent);
  if (sd === null) return [];
  const home = agentHome(agent) as string;
  const req = new Set(coreRequiredSkills(repo));
  const out: Array<[string, number, number]> = [];
  for (const cl of coreClusters(home)) {
    if (!cl.on) continue;
    if (cl.skills.some((s) => req.has(s))) continue;
    const files = cl.skills.map((s) => `${sd}/gsd-${s}/SKILL.md`).filter(isFile);
    if (files.length === 0) continue;
    const [n, c] = listingSize(files);
    out.push([cl.group, n, c]);
  }
  return out;
}

/** gsd_core_missing_skills — required skills missing from a skill folder, as gsd-<name> */
export function coreMissingSkills(repo: string, skillDir: string): string[] {
  return coreRequiredSkills(repo)
    .filter((s) => !isFile(`${skillDir}/gsd-${s}/SKILL.md`))
    .map((s) => `gsd-${s}`);
}

/**
 * gsd_core_groups_for — the disabled groups that hold these skills ("gsd-x
 * gsd-y" → "g1 g2"), or '' when one of them is in no disabled group.
 */
export function coreGroupsFor(home: string, missing: string): string {
  const groups: string[] = [];
  const clusters = coreClusters(home);
  for (const s of missing.split(/[ \t\n]+/).filter((x) => x !== '')) {
    const bare = s.startsWith('gsd-') ? s.slice(4) : s;
    const found = clusters.find((cl) => !cl.on && cl.skills.includes(bare));
    if (!found) return '';
    if (!groups.includes(found.group)) groups.push(found.group);
  }
  return groups.join(' ');
}
