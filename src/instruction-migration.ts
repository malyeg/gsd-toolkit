// Explicit, checkout-local consolidation. The old command-name migration runs separately.
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { chomp, confProviders, eolOf, git, isFile, lf, toEol } from './common.ts';
import { ownedBlockPattern, ownedMarkersValid, providerEntryBlock, providerListValidate, shellQuote } from './provider.ts';
import { instructionPaths, legacyInstructionNames, agentsChangeWarning, worktreeAdvice } from './instruction-worktrees.ts';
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

function configuredBlock(repo: string): string {
  if (!isFile(`${repo}/.gsd/INSTRUCTIONS.md`)) return '';
  const providers = confProviders(repo).replace(/\s/g, '');
  const invalid = providerListValidate(providers);
  if (invalid) throw new Error(invalid.message);
  return providerEntryBlock(providers);
}

// Markers alone are insufficient. Even a one-line edit inside them is local policy.
function generatedOnly(text: string, block: string): boolean {
  if (!block) return false;
  const body = lf(text).replace(/^\n+|\n+$/g, '');
  if (body === block.trimEnd() || body === providerEntryBlock('claude').trimEnd()) return true;
  // Exact Claude template from v0.26.0, before the --auto workflow change.
  return createHash('sha256').update(body).digest('hex') === 'd0c325dd9412f7b3018b1c1972f851ab06a7ae0d2f004e0f26df10ed664d61f3';
}

function consolidate(block: string, agents: string, policies: Policy[]): string {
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
  if (block) append(block);
  return result;
}

// Preview and apply must agree on safety. Inspect all paths, even a tracked
// file removed on disk, without refreshing the index from a read-only preview.
function preflight(repo: string, policies: Policy[], hasAgents: boolean, block: string) {
  const backups: Policy[] = [];
  const names = policies.map(p => p.name);
  const problems: string[] = [];
  const index = git(repo, ['ls-files', '-v', '-z', ...instructionPaths]);
  if (index.status !== 0) throw new Error('Cannot verify the Git index.');
  const entries = index.stdout.split('\0').filter(Boolean);
  const inputs = hasAgents ? [...names, 'AGENTS.md'] : names;
  for (const file of inputs) {
    if (entries.includes('H ' + file)) continue;
    const policy = policies.find(p => p.name === file);
    if (entries.some(e => e.slice(2) === file)) {
      problems.push(`Check the Git index for hidden changes or conflicts in ${file}.`);
    } else if (policy && generatedOnly(policy.text, block)) {
      backups.push(policy);
    } else if (git(repo, ['check-ignore', '--quiet', '--', file]).status === 0) {
      problems.push(`${file} is ignored. Review private content and move it aside before migrating project rules.`);
    } else {
      problems.push(`${file} is untracked. Review it, then commit only shared rules or move it aside.`);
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
  return {problems, backups};
}

function backupGenerated(repo: string, backups: Policy[]): string {
  if (!backups.length) return '';
  const gitDir = git(repo, ['rev-parse', '--absolute-git-dir']);
  if (gitDir.status !== 0 || !chomp(gitDir.stdout)) throw new Error('Cannot locate the Git directory for instruction backups.');
  const dir = mkdtempSync(`${chomp(gitDir.stdout)}/gsdt-instructions-`);
  let message = '';
  for (const {name, text} of backups) {
    const file = `${dir}/${name}`;
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, text, {flag: 'wx', mode: 0o600});
    message += `Backup: ${file}\n`;
  }
  return message;
}

type Options = {apply: boolean; verbose: boolean; explicitRepo: boolean};

export function migrateInstructions(repo: string, {apply, verbose, explicitRepo}: Options): number {
  const a = `${repo}/AGENTS.md`;
  let backupMessage = '';
  try {
    const policies = readPolicies(repo);
    if (!policies.length) {
      out('No project CLAUDE.md to migrate.\n' + agentsChangeWarning(repo));
      return 0;
    }
    const names = policies.map(p => p.name);
    const agents = source(a);
    const block = configuredBlock(repo);
    const {problems, backups} = preflight(repo, policies, agents !== undefined, block);
    const generated = backups.map(p => p.name);
    const plan = worktreeAdvice(repo, undefined, generated);
    if (plan && plan.kind !== 'base') problems.unshift(plan.fix);
    const local = `${repo}/CLAUDE.local.md`;
    if (isFile(local) && instructionImports(readFileSync(local, 'utf8')).claude) {
      throw new Error('review the CLAUDE.md import in CLAUDE.local.md before removing project instructions');
    }
    const result = consolidate(block, agents ?? '', policies);
    if (Buffer.byteLength(result) > 32 * 1024) problems.push('Over 32 KiB. Move reference material to linked docs before applying.');
    if (apply && problems.length) throw new Error(problems.join('\n'));

    let notes = agentsChangeWarning(repo, result);
    if (!block) notes += 'Run gsdt-init --no-launch after migration to generate the toolkit block.\n';
    for (const name of claudeOverrides(repo)) {
      notes += `⚠ ${name} can prevent Claude from loading AGENTS.md. Check /memory.\n`;
    }
    if (!apply) {
      if (problems.length) {
        for (const issue of problems) out(`Blocked: ${issue}\n`);
      } else {
        out(`Ready to combine ${names.join(', ')} into AGENTS.md. No files changed.\n`);
        if (generated.length) out(`Will back up generated ${generated.join(', ')} automatically.\n`);
        const target = explicitRepo ? ' --repo ' + shellQuote(repo) : '';
        out(`Run gsdt-migrate --instructions --apply${target}\n`);
        if (!verbose) out('Use --verbose to preview the full file.\n');
      }
      out(notes);
      if (verbose) out(`\n${result}\n`);
      return 1;
    }

    // Save local originals before publishing. Tracked files remain in the untouched index.
    const tmp = mkdtempSync(`${repo}/.gsdt-instructions-`);
    try {
      const modeFrom = agents === undefined ? `${repo}/${names[0]}` : a;
      writeFileSync(`${tmp}/AGENTS.md`, result, {mode: lstatSync(modeFrom).mode & 0o777});
      backupMessage = backupGenerated(repo, backups);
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
    out(`Migrated ${names.join(', ')} to AGENTS.md. Changes are unstaged.\n${backupMessage}${notes}`);
    return 0;
  } catch (e) {
    err(`✖ ${e instanceof Error ? e.message : String(e)}\n${backupMessage}`);
    return 2;
  }
}
