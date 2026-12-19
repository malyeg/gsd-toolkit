// Explicit, checkout-local consolidation. The old command-name migration runs separately.
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { confProviders, eolOf, git, isFile, lf, toEol } from './common.ts';
import { ownedBlockPattern, ownedMarkersValid, providerEntryBlock, providerListValidate } from './provider.ts';
import { legacyInstructionNames, worktreeAdvice } from './instruction-worktrees.ts';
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

function consolidate(repo: string, agents: string, claude: string): string {
  const eol = eolOf(agents || claude);
  const current = agents.replace(ownedBlockPattern('provider'), '');
  const legacy = instructionImports(claude.replace(ownedBlockPattern('provider'), ''));
  const incoming = legacy.withoutImport;
  const shared = instructionImports(current);
  if (shared.agents || shared.ambiguous || shared.claude || legacy.ambiguous || legacy.claude) {
    throw new Error('review the instruction import before migration to avoid a broken or recursive import');
  }
  let result = current;
  function append(text: string) {
    if (result && !result.endsWith('\n')) result += eol;
    if (result && !result.endsWith(eol + eol)) result += eol;
    result += toEol(lf(text), eol);
  }
  // Remove only identical whole policies. Similar paragraphs can have different scope.
  const policy = (text: string) => lf(text).replace(/^\n+|\n+$/g, '');
  if (incoming.trim() && policy(current) !== policy(incoming)) append(incoming);
  if (isFile(`${repo}/.gsd/INSTRUCTIONS.md`)) {
    const providers = confProviders(repo).replace(/\s/g, '');
    const invalid = providerListValidate(providers);
    if (invalid) throw new Error(invalid.message);
    append(providerEntryBlock(providers));
  }
  return result;
}

export function migrateInstructions(repo: string, apply: boolean): number {
  const a = `${repo}/AGENTS.md`;
  try {
    const names = legacyInstructionNames(repo);
    if (names.length > 1) throw new Error('multiple CLAUDE.md case variants. Reconcile them manually before migration');
    const name = names[0] ?? 'CLAUDE.md';
    const c = `${repo}/${name}`;
    const claude = source(c);
    if (claude === undefined) {
      out('No root CLAUDE.md to migrate.\n');
      return 0;
    }
    const plan = worktreeAdvice(repo);
    // A clean branch off the legacy base can host the one repository migration.
    if (plan && plan.kind !== 'base') {
      if (apply) throw new Error(plan.fix);
      out(`Checkout: ${repo}\n${plan.fix}\n`);
      return 1;
    }
    for (const name of ['.claude/CLAUDE.md', 'CLAUDE.local.md']) {
      const override = `${repo}/${name}`;
      if (isFile(override) && instructionImports(readFileSync(override, 'utf8')).claude) {
        throw new Error(`review the CLAUDE.md import in ${name} before removing the root file`);
      }
    }
    const agents = source(a);
    const result = consolidate(repo, agents ?? '', claude);
    const bytes = Buffer.byteLength(result);
    const large = bytes > 32 * 1024;
    out(`Checkout: ${repo}\n`);
    if (!isFile(`${repo}/.gsd/INSTRUCTIONS.md`)) {
      out('No .gsd/INSTRUCTIONS.md. Run gsdt-init --no-launch after migration to generate the toolkit block.\n');
    }
    for (const name of claudeOverrides(repo)) {
      out(`⚠ ${name} can prevent Claude from loading AGENTS.md. Check /memory and the Project instructions setting.\n`);
    }
    if (!apply) {
      out(`Replace root ${name} and AGENTS.md with this AGENTS.md (${bytes} bytes). Review conflicts and provider-specific rules before applying.\n\n${result}\n`);
      out(large ? 'Over 32 KiB. Move reference material to linked docs before applying.\n' : 'To apply, run gsdt-migrate --instructions --apply in this checkout.\n');
      return 1;
    }
    if (large) throw new Error('over the default Codex limit of 32 KiB. Move reference material to linked docs before migration');
    for (const file of agents === undefined ? [name] : [name, 'AGENTS.md']) {
      const index = git(repo, ['ls-files', '-v', '--error-unmatch', '--', file]);
      if (index.status !== 0) throw new Error(`${file} must be tracked before migration`);
      if (index.stdout.trimEnd() !== `H ${file}`) throw new Error(`check the Git index for hidden changes or conflicts in ${file}`);
    }
    const status = git(repo, ['status', '--porcelain', '--', name, 'AGENTS.md']);
    if (status.status !== 0 || status.stdout) throw new Error('check for uncommitted changes in CLAUDE.md and AGENTS.md before migration');
    if (agents === undefined && git(repo, ['check-ignore', '--quiet', '--', 'AGENTS.md']).status !== 1) throw new Error('AGENTS.md must not be ignored');

    // Publish the complete result first, on the same filesystem. Even if removal
    // fails, both original files remain recoverable from the untouched index.
    const tmp = mkdtempSync(`${repo}/.gsdt-instructions-`);
    try {
      writeFileSync(`${tmp}/AGENTS.md`, result, {mode: lstatSync(agents === undefined ? c : a).mode & 0o777});
      if (source(a) !== agents || source(c) !== claude) throw new Error('instruction files changed during migration');
      renameSync(`${tmp}/AGENTS.md`, a);
      unlinkSync(c);
    } finally {
      rmSync(tmp, {recursive: true, force: true});
    }
    out('Combined instructions in AGENTS.md and removed root CLAUDE.md. Review both policies before staging. No commit made.\n');
    return 0;
  } catch (e) {
    err(`✖ ${e instanceof Error ? e.message : String(e)}\n`);
    return 2;
  }
}
