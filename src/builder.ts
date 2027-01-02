// src/builder.ts — where the rules of our own small builder (agents/gsdt-builder.md) come from in gsd-core: docs/plan-thin-builder.md.
// Code compares those parts with the ones we wrote from, so a new rule there is seen at the build and not after it. Tests: tests/ts/p28-builder.test.ts.
import { createHash } from 'node:crypto';
import { lf } from './common.ts';

/** the gsd-core that the builder's rules were written from */
export const SEEN = '1.26.0';
export type Rule = { /** under ~/.claude */ file: string; /** its first and last line; '' = the whole file */ from: string; to: string; /** the sentence of ours that stands for it */ ours: string; hash: string };
const E = 'agents/gsd-executor.md', R = 'gsd-core/references', part = (name: string, ours: string, hash: string): Rule => ({ file: E, from: `<${name}>`, to: `</${name}>`, ours, hash });
export const RULES: Rule[] = [
  part('documentation_lookup', 'never `npx --yes`', 'b01df06b959d'),
  part('project_context', 'the rule of CLAUDE.md or AGENTS.md wins over the plan', '8980f9081f8c'),
  part('worktree_metadata_capture', '"expected_base":"<HEAD of the start>"', '46e938a81388'),
  { file: E, from: 'For each task:', to: '</step>', ours: 'after its commit run its checks once more from end to end', hash: 'b22628d9cc27' },
  part('deviation_rules', 'mend it, test it, go on, and write it down as `[Rule 1 - Bug]`', 'ff792c4a37ad'),
  part('analysis_paralysis_guard', 'After five looks in a row without writing or running anything', 'a60e838f9b51'),
  part('authentication_gates', 'Stop for a person, type `human-action`', '5785cfe98dea'),
  part('tdd_execution', 'also follow `gsd-core/references/execute-mvp-tdd.md`', 'ff584c01d368'),
  part('task_commit_protocol', 'Add each file by its name. Never `git add .` or `-A`', '5fdadbd36017'),
  part('destructive_git_prohibition', '`git push`, `git clean`, `git stash`, `git reset --hard`', '98edb078c805'),
  part('summary_creation', 'list it under `## Known Stubs`', '798ffdfa6ff4'),
  part('self_check', 'Add `## Self-Check: PASSED`', 'cc90ececc3a1'),
  part('final_commit', 'An answer `skipped: true` is fine', 'b585a372c2b5'),
  part('completion_format', '## PLAN COMPLETE', 'fda1c4c4a86f'),
  { file: 'gsd-core/workflows/execute-phase.md', from: 'subagent_type="{EXECUTOR_TYPE}",', to: '</success_criteria>', ours: 'The order that started you was written for another builder', hash: '72e1822fad46' },
  { file: 'gsd-core/workflows/execute-plan.md', from: '<step name="git_commit_metadata">', to: '</step>', ours: 'Commit it at once, no words in between', hash: '906b7e98ec1a' },
  { file: 'gsd-core/workflows/execute-plan.md', from: '- **HARD GATE — acceptance_criteria', to: 'A task with failing acceptance', ours: 'After two tries that did not help', hash: '2e11a9d110b1' },
  { file: `${R}/tdd.md`, from: '## Red-Green-Refactor Cycle', to: '</execution_flow>', ours: 'must say `RED_EVIDENCE_OK`', hash: 'b743034e10fa' },
  { file: `${R}/tdd.md`, from: '### Fail-Fast Rules', to: '### Executor Gate Validation', ours: 'A test that passes before there is code', hash: '32ad61451b0e' },
  { file: `${R}/worktree-path-safety.md`, from: '', to: '', ours: 'A command that names a folder outside your worktree would test other code', hash: 'b789be296794' },
  { file: 'gsd-core/templates/summary.md', from: '## File Template', to: '<frontmatter_guidance>', ours: 'patterns-established: []', hash: '111526f7dfcc' },
  { file: 'gsd-core/templates/summary.md', from: '<coverage_guidance>', to: '</coverage_guidance>', ours: 'human_judgment: false', hash: 'af4fc939c919' },
];

/** from the first line that begins with `from` to the next one that begins with `to`, both with it; null = not there */
export function partOf(text: string, from: string, to: string): string | null {
  if (from === '') return lf(text).trim();
  const ls = lf(text).split('\n').map((l) => l.trimEnd()), a = ls.findIndex((l) => l.trim().startsWith(from)), b = ls.findIndex((l, i) => i > a && l.trim().startsWith(to));
  return a < 0 || b < 0 ? null : ls.slice(a, b + 1).join('\n');
}
/** the installer writes the folder it installs into: that is no other rule */
export const hashPart = (x: string): string => createHash('sha256').update(lf(x).trim().replace(/(?:\$HOME|\$\{HOME\}|~|\.|\/[^\s"'`(){}]*?)\/\.claude\//g, '~/.claude/')).digest('hex').slice(0, 12);

/** The parts of gsd-core that are no more what our builder was written from, in words. `read`: a file under ~/.claude, null = not there. */
export function rulesChanged(read: (file: string) => string | null, rules: Rule[] = RULES): string[] {
  if (rules.every((r) => read(r.file) === null)) return ['gsd-core was not found, so nobody knows if its rules changed'];
  return rules.flatMap((r) => {
    const t = read(r.file), now = t === null ? null : partOf(t, r.from, r.to);
    return now !== null && hashPart(now) === r.hash ? [] : [`${r.file}${r.from === '' ? '' : `, from "${r.from}" to "${r.to}"`}${now === null ? ' (not there any more)' : ''}`];
  });
}
