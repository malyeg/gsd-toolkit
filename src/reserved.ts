// The reserved phases: what a NEW project's roadmap starts with, before any feature phase.
//   "Foundation"     an empty repo: the stack, the folder layout, the base data model, the tests,
//                    CI, the pre-merge check — what every later phase builds on.
//   "Design system"  a project with screens whose .planning/design/DESIGN.md is not filled yet.
// Phases run side by side in their own worktrees: without these two, each one makes its own
// skeleton and its own styles, and they clash at the merge.
//
// gsd-core writes the roadmap (its roadmapper, inside /gsd-new-project), so the toolkit never
// writes these phases itself. `reservedPhases` is THE answer to "which phases are reserved":
// `gsdt-rules` tells the planning session (while there is no ROADMAP.md), and `gsdt-init` checks
// the roadmap when that session closes (`reservedProblems`). Never re-derive it in a caller.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { uiDesignState, uiGates } from './ui.ts';

export const RESERVED_FOUNDATION = 'Foundation';
export const RESERVED_DESIGN = 'Design system';

// "Has code" is gsd-core's own answer (`is_brownfield` of `init new-project`: a code file within
// three folders, or a package file at the top), so the planning session and the toolkit agree on
// what an empty repo is. Copied from gsd-core's bin/lib/onboard-projection.cjs; keep it in step.
const CODE_EXTENSIONS = new Set(
  '.ts .tsx .js .jsx .mjs .cjs .py .go .rs .swift .java .kt .kts .c .cpp .cc .h .hpp .cs .rb .php .dart .m .mm .scala .groovy .lua .r .R .zig .ex .exs .clj'.split(' '),
);
const CODE_SCAN_SKIP_DIRS = new Set('node_modules .git .planning .claude .codex __pycache__ target dist build .next .nuxt .svelte-kit coverage vendor .venv venv'.split(' '));
const PACKAGE_FILES =
  'package.json requirements.txt pyproject.toml Cargo.toml go.mod Package.swift build.gradle build.gradle.kts pom.xml Gemfile composer.json pubspec.yaml CMakeLists.txt Makefile build.zig mix.exs project.clj'.split(
    ' ',
  );

function hasCodeFiles(dir: string, depth = 0): boolean {
  if (depth > 3) return false;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const e of entries) {
    if (e.isFile() && CODE_EXTENSIONS.has(path.extname(e.name))) return true;
    if (e.isDirectory() && !CODE_SCAN_SKIP_DIRS.has(e.name) && hasCodeFiles(path.join(dir, e.name), depth + 1)) return true;
  }
  return false;
}

/** true when the repo already holds a project (code, or a package file): no Foundation phase */
export function repoHasCode(repo: string): boolean {
  return hasCodeFiles(repo) || PACKAGE_FILES.some((f) => existsSync(path.join(repo, f)));
}

/** The reserved phase names for this repo, in roadmap order ([] = none). */
export function reservedPhases(repo: string): string[] {
  const names: string[] = [];
  if (!repoHasCode(repo)) names.push(RESERVED_FOUNDATION);
  if (uiGates(repo) !== 'off' && uiDesignState(repo) !== 'ok') names.push(RESERVED_DESIGN);
  return names;
}

/** `phase 1 "Foundation" and phase 2 "Design system"` — the one way the list is written */
export function reservedList(names: string[]): string {
  return names.map((n, i) => `phase ${i + 1} "${n}"`).join(' and ');
}

// A title counts when it names the phase: "Foundation", "Project foundation", "Design System & Tokens".
const TITLE_RE: Record<string, RegExp> = {
  [RESERVED_FOUNDATION]: /\bfoundations?\b/i,
  [RESERVED_DESIGN]: /\bdesign[ -]systems?\b/i,
};

/** The roadmap's phases in the order they are written, backlog (999.x) left out. */
export function roadmapPhaseTitles(roadmap: string): { n: string; title: string }[] {
  const phases: { n: string; title: string }[] = [];
  for (const l of roadmap.split('\n')) {
    const m = /^#{2,4} Phase ([0-9]+(?:\.[0-9]+)?):[ \t]*(.*?)[ \t]*$/.exec(l);
    if (m && Number.parseInt(m[1] as string, 10) !== 999) phases.push({ n: m[1] as string, title: m[2] as string });
  }
  return phases;
}

/** true when a roadmap title names the reserved phase (`RESERVED_FOUNDATION`, `RESERVED_DESIGN`) */
export function isReservedTitle(name: string, title: string): boolean {
  const re = TITLE_RE[name];
  return re !== undefined && re.test(title);
}

/** The number of the roadmap's reserved phase `name` while its checklist row is not ticked ('' = none). */
export function roadmapReservedPhase(roadmap: string, name: string): string {
  const norm = (k: string): string => k.replace(/^0+(?=\d)/, '');
  const lines = roadmap.split('\n');
  for (const p of roadmapPhaseTitles(roadmap)) {
    if (!isReservedTitle(name, p.title)) continue;
    const ticked = lines.some((l) => {
      const m = /^- \[[xX]\] \*\*Phase (\d+(?:\.\d+)?)(?![\d.])/.exec(l);
      return m !== null && norm(m[1] as string) === norm(p.n);
    });
    if (!ticked) return p.n;
  }
  return '';
}

/** The number of the roadmap's "Design system" phase while its checklist row is not ticked ('' = none): what doctor's T080 fix starts. */
export function roadmapDesignPhase(roadmap: string): string {
  return roadmapReservedPhase(roadmap, RESERVED_DESIGN);
}

/** The roadmap's "Foundation" phase while its checklist row is not ticked ('' = none): what doctor's T093 fix starts. */
export function roadmapFoundationPhase(roadmap: string): string {
  return roadmapReservedPhase(roadmap, RESERVED_FOUNDATION);
}

/** One line per reserved phase the roadmap does not have in its place ([] = the roadmap is right). */
export function reservedProblems(roadmap: string, names: string[]): string[] {
  const phases = roadmapPhaseTitles(roadmap);
  const problems: string[] = [];
  names.forEach((name, i) => {
    const p = phases[i];
    if (p === undefined) problems.push(`phase ${i + 1} should be "${name}" — the roadmap has no such phase`);
    else if (!(TITLE_RE[name] as RegExp).test(p.title)) problems.push(`phase ${i + 1} should be "${name}" — it is "${p.title}"`);
  });
  return problems;
}
