// Explicit, checkout-local consolidation. The old command-name migration runs separately.
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { confProviders, eolOf, git, isFile, lf, toEol } from './common.ts';
import { ownedBlockPattern, ownedMarkersValid, providerEntryBlock, providerListValidate } from './provider.ts';
import { instructionPaths, legacyInstructionNames, warnAgentsChanges, worktreeAdvice } from './instruction-worktrees.ts';
import { claudeOverrides, instructionImports } from './instruction-files.ts';
import { err, out } from './stdio.ts';

function source(file: string): string | undefined {
  const st = lstatSync(file, {throwIfNoEntry: false});
  if (!st) return undefined;
  if (!st.isFile()) throw new Error(`expected a regular file, no symlinks: ${file}`);
  if (!ownedMarkersValid(file, 'provider')) throw new Error(`repair ambiguous provider markers in ${file}`);
  const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readFileSync(file));
  if (text.includes('\0') || /^(?:<{7}|>{7})/m.test(text)) throw new Error(`review binary data or merge markers in ${file}`);
  return text;
}

type Policy = { name: string; text: string };

function readPolicies(repo: string): Policy[] {
  const names = legacyInstructionNames(repo);
  if (new Set(names.map(name => name.toLowerCase())).size !== names.length) {
    throw new Error('multiple CLAUDE.md case variants in one location. Reconcile them manually before migration');
  }
  return names.map(name => {
    const folder = name.split('/')[0];
    if (name.includes('/') && !lstatSync(`${repo}/${folder}`).isDirectory()) {
      throw new Error(`review the symlink at ${folder} before migrating ${name}`);
    }
    const text = source(`${repo}/${name}`);
    if (text === undefined) throw new Error(`${name} disappeared during migration`);
    return { name, text };
  });
}

function consolidate(repo: string, agents: string, policies: Policy[]): string {
  const eol = eolOf(agents || policies[0]!.text);
  const current = agents.replace(ownedBlockPattern('provider'), '');
  const shared = instructionImports(current);
  if (shared.agents || shared.ambiguous || shared.claude) {
    throw new Error('review the instruction import in AGENTS.md before migration to avoid a broken or recursive import');
  }
  let result = current;
  function append(text: string) {
    if (result && !result.endsWith('\n')) result += eol;
    if (result && !result.endsWith(eol + eol)) result += eol;
    result += toEol(lf(text), eol);
  }
  // Remove only identical whole policies. Similar paragraphs can have different scope.
  const policy = (text: string) => lf(text).replace(/^\n+|\n+$/g, '');
  const included = new Set([policy(current)]);
  for (const { name, text } of policies) {
    const legacy = instructionImports(text.replace(ownedBlockPattern('provider'), ''), name.includes('/'));
    if (legacy.ambiguous || legacy.claude) throw new Error(`review the instruction import in ${name} before migration`);
    const incoming = legacy.withoutImport;
    if (incoming.trim() && !included.has(policy(incoming))) append(incoming);
    included.add(policy(incoming));
  }
  if (isFile(`${repo}/.gsd/INSTRUCTIONS.md`)) {
    const providers = confProviders(repo).replace(/\s/g, '');
    const invalid = providerListValidate(providers);
    if (invalid) throw new Error(invalid.message);
    append(providerEntryBlock(providers));
  }
  return result;
}

// Preview and apply must agree on safety. Inspect all paths, even a tracked
// file removed on disk, without refreshing the index from a read-only preview.
function blockers(repo: string, names: string[], hasAgents: boolean): string[] {
  const problems: string[] = [];
  const index = git(repo, ['ls-files', '-v', '-z', ...instructionPaths]);
  if (index.status !== 0) return ['Cannot verify the Git index.'];
  const entries = index.stdout.split('\0').filter(Boolean);
  const inputs = hasAgents ? [...names, 'AGENTS.md'] : names;
  for (const file of inputs) {
    if (entries.includes('H ' + file)) continue;
    if (entries.some(e => e.slice(2) === file)) {
      problems.push(`Check the Git index for hidden changes or conflicts in ${file}.`);
    } else if (git(repo, ['check-ignore', '--quiet', '--', file]).status === 0) {
      problems.push(`${file} is ignored. Review private content and move it aside before migrating project rules.`);
    } else {
      problems.push(`${file} is untracked. Review it and commit only shared rules, or move the file aside. Inputs must be tracked before migration.`);
    }
  }
  if (entries.some(e => !inputs.includes(e.slice(2)))) problems.push('Review missing or differently named instruction files in the Git index.');
  const status = git(repo, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no', ...instructionPaths]);
  if (status.status !== 0) problems.push('Cannot verify uncommitted changes.');
  for (const line of status.stdout.trimEnd().split('\n').filter(Boolean)) {
    problems.push(`${line.slice(3)} has uncommitted changes. Review and commit or set them aside first.`);
  }
  if (!hasAgents && git(repo, ['check-ignore', '--quiet', '--', 'AGENTS.md']).status !== 1) {
    problems.push('AGENTS.md must not be ignored.');
  }
  return problems;
}

export function migrateInstructions(repo: string, apply: boolean): number {
  const a = `${repo}/AGENTS.md`;
  try {
    const policies = readPolicies(repo);
    if (!policies.length) {
      warnAgentsChanges(repo);
      out('No project CLAUDE.md to migrate.\n');
      return 0;
    }
    const names = policies.map(p => p.name);
    const agents = source(a);
    const problems = blockers(repo, names, agents !== undefined);
    const plan = worktreeAdvice(repo);
    // A clean branch off the legacy base can host the one repository migration.
    if (plan && plan.kind !== 'base') {
      if (apply) throw new Error(plan.fix);
      out(`Checkout: ${repo}\n${plan.fix}\n`);
      warnAgentsChanges(repo);
      for (const issue of problems) out(`Blocked: ${issue}\n`);
      return 1;
    }
    const local = `${repo}/CLAUDE.local.md`;
    if (isFile(local) && instructionImports(readFileSync(local, 'utf8')).claude) {
      throw new Error('review the CLAUDE.md import in CLAUDE.local.md before removing project instructions');
    }
    const result = consolidate(repo, agents ?? '', policies);
    warnAgentsChanges(repo, result);
    const bytes = Buffer.byteLength(result);
    if (bytes > 32 * 1024) problems.push('Over 32 KiB. Move reference material to linked docs before applying.');
    out(`Checkout: ${repo}\n`);
    if (!isFile(`${repo}/.gsd/INSTRUCTIONS.md`)) {
      out('No .gsd/INSTRUCTIONS.md. Run gsdt-init --no-launch after migration to generate the toolkit block.\n');
    }
    for (const name of claudeOverrides(repo)) {
      out(`⚠ ${name} can prevent Claude from loading AGENTS.md. Check /memory and the Project instructions setting.\n`);
    }
    if (!apply) {
      out(`Combine ${names.join(', ')} into AGENTS.md (${bytes} bytes). Review conflicts and provider-specific rules before applying.\n\n${result}\n`);
      for (const issue of problems) out(`Blocked: ${issue}\n`);
      if (!problems.length) out('To apply, run gsdt-migrate --instructions --apply in this checkout.\n');
      return 1;
    }
    if (problems.length) throw new Error(problems.join('\n'));

    // Publish the complete result first. Even if an unlink fails, all original
    // files remain recoverable from the untouched index.
    const tmp = mkdtempSync(`${repo}/.gsdt-instructions-`);
    try {
      const modeFrom = agents === undefined ? `${repo}/${names[0]}` : a;
      writeFileSync(`${tmp}/AGENTS.md`, result, {mode: lstatSync(modeFrom).mode & 0o777});
      const latest = readPolicies(repo);
      if (source(a) !== agents || latest.length !== policies.length ||
          latest.some((p, i) => p.name !== policies[i]?.name || p.text !== policies[i]?.text)) {
        throw new Error('instruction files changed during migration');
      }
      renameSync(`${tmp}/AGENTS.md`, a);
      for (const name of names) unlinkSync(`${repo}/${name}`);
    } finally {
      rmSync(tmp, {recursive: true, force: true});
    }
    out(`Combined instructions in AGENTS.md and removed ${names.join(', ')}. Review before staging. No commit made.\n`);
    return 0;
  } catch (e) {
    err(`✖ ${e instanceof Error ? e.message : String(e)}\n`);
    return 2;
  }
}
