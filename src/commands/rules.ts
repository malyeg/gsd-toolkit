// gsdt-rules — print the GSD toolkit's rules for the INSTALLED release (port of
// bin/gsdt-rules). Launcher: bin/gsdt-rules → src/launch.mjs rules.
//
// `--hook` is the Claude and Codex SessionStart hook and must never break a session:
// stdin is read (only its cwd is used), nothing goes to stderr, and it always returns 0.
import { stepMemory } from '../memory-recall.ts';
import { legacyInstructionProblem } from '../instruction-files.ts';
import { createHash } from 'node:crypto';
import { readFileSync, readSync } from 'node:fs';
import path from 'node:path';
import { skillFileOf, skillNames, chomp, findMain, flowMode, base, wtdir, confProviders, isDir, isFile, toolkitRepo } from '../common.ts';
import { modelValidate, repoValues, rulesText, REVIEW_PROVIDER_AMBIGUOUS, sessionProvider } from '../provider.ts';
import { HELPER_CLAUDE, HELPER_CODEX, HELPER_OTHER } from '../rules-text.ts';
import { uiGates } from '../ui.ts';
import { domainSeeded } from '../domain.ts';
import { confGet } from '../common.ts';
import { gsdVersion } from '../version.ts';
import { reservedPhases } from '../reserved.ts';
import { coreDir } from '../core.ts';
import { frontmatterValues } from '../planning.ts';

// What `gsdt-rules --help` prints: the comment block at the top of the bash
// script (lines 2.. up to `set -uo`, "# " stripped). Kept verbatim.
export const HELP = `
gsdt-rules — print the GSD toolkit's rules for the INSTALLED release.

A set-up repo's .gsd/INSTRUCTIONS.md holds only its values and a short
core; the rules themselves come from here, so a release changes them in
every repo through gsdt-update, with no step in each repo.

  Claude Code: a user-level SessionStart hook (lib/install.sh) runs
               \`gsdt-rules --hook\`, which loads the output into the session.
  Codex:       a user-level SessionStart hook in ~/.codex/hooks.json (gsdt-setup
               --agent codex; approved once with /hooks) does the same; the
               AGENTS.md entry also says to run \`gsdt-rules\` first.
  custom:      the AGENTS.md entry says to run \`gsdt-rules\` first.

Usage:
  gsdt-rules [--repo DIR]   the rules; in a repo with .gsd.conf also its
                           values, and the screens paragraph only when
                           ui_gates is not off. Outside one: all the rules.
  gsdt-rules --hook         for the Claude and Codex hooks: reads the hook's
                           stdin (only its cwd), prints the rules with a header in
                           a repo with .gsd.conf, nothing elsewhere; always
                           exits 0.
  gsdt-rules skill <name>   print the path of a packaged skill's SKILL.md.
                           An unknown name exits 64.
  gsdt-rules skill <name> --version
                           print the SHA-256 of the packaged skill
  gsdt-rules skill <name> --part <part>
                           one part of a skill split into SKILL.md and
                           parts.md (gsdt-domain, gsdt-design, gsdt-quality,
                           gsdt-ux): the shared SKILL.md text, then the part,
                           then the shared parts that apply to it. An unknown part, or a
                           skill with no parts.md, exits 64.
  gsdt-rules step <step>    what one flow step asks (the step= name of
                           gsdt-flow-next), plus the shared parts that apply to
                           it: one part of the gsdt-flow skill's steps.md, so a
                           session never loads them all. An unknown step exits 64.
  gsdt-rules helper [--provider claude|codex|custom]
                           how to start a fresh helper (a step that says
                           "a fresh helper"), for the agent that asks: a
                           subagent in Claude, a new \`codex exec\` process in
                           Codex (with -m <model> when .gsd.conf has
                           codex_helper_model), both when the agent is not
                           known; --provider picks the paragraph; exit 0, a
                           bad argument exits 64
  gsdt-rules builder <plan file>
                           what the prompt of a builder says about gsd-core's
                           checkpoints.md: its path, to be read in full before
                           the start, or why it is left out, when the plan says
                           autonomous: true and has no checkpoint and no tracer
                           task. A plan it cannot read gets the path. Exit 1
                           when that text is not there or cannot be read
  -h, --help               show this help
`;

/** `cat` on a pipe: read stdin to its end (the hook payload), ignoring every error. */
function drainStdin(): string {
  if (process.stdin.isTTY) return '';
  const buf = Buffer.alloc(65536);
  const parts: Buffer[] = [];
  for (let tries = 0; tries < 100000; ) {
    try {
      const n = readSync(0, buf, 0, buf.length, null);
      if (n === 0) return Buffer.concat(parts).toString('utf8');
      parts.push(Buffer.from(buf.subarray(0, n)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EAGAIN') {
        tries++;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
        continue;
      }
      return Buffer.concat(parts).toString('utf8'); // EOF-like errors (EBADF, closed pipe, …)
    }
  }
  return Buffer.concat(parts).toString('utf8');
}

/** the payload's `cwd` (Codex's SessionStart sends one; so does Claude's), '' when there is none */
export function payloadCwd(text: string): string {
  try {
    const p = JSON.parse(text) as unknown;
    if (p !== null && typeof p === 'object' && !Array.isArray(p)) {
      const c = (p as Record<string, unknown>).cwd;
      if (typeof c === 'string') return c;
    }
  } catch {
    // not JSON: no cwd
  }
  return '';
}

const out = (s: string): void => {
  process.stdout.write(s);
};
const err = (s: string): void => {
  process.stderr.write(s);
};

export type Rules = { text: string; exit: number; stderr: string };

/**
 * The output for a repo (or '' = no --repo): everything gsdt-rules prints
 * before the optional hook header, or why it prints nothing. `null` text =
 * "no set-up repo" for --hook.
 */
export function rulesFor(repo: string, hook: boolean): Rules {
  let m = findMain(repo || '.');
  if (m === '' || !toolkitRepo(m)) m = '';
  if (hook && m === '') return { text: '', exit: 0, stderr: '' };
  const problem = legacyInstructionProblem(repo, m);
  if (problem) {
    // SessionStart always succeeds. Give the agent the migration request instead of workflow rules.
    return hook ? { text: `Stop GSD work. ${problem}\n`, exit: 0, stderr: '' }
      : { text: '', exit: 1, stderr: `${problem}\n` };
  }
  if (m === '') {
    if (repo !== '' && !isDir(repo)) return { text: '', exit: 2, stderr: `gsdt-rules: no such directory: ${repo}\n` };
    return { text: rulesText('on'), exit: 0, stderr: '' };
  }
  const ui = uiGates(m);
  const providers = confProviders(m);
  // no roadmap yet = the session that makes it: it is told what the roadmap starts with
  // and how to read the project's source documents
  const fresh = !isFile(`${m}/.planning/ROADMAP.md`);
  const text = chomp(
    rulesText(ui === 'off' ? 'off' : 'on', confGet(m, 'study') !== 'off' && domainSeeded(m), fresh ? reservedPhases(m) : [], fresh) +
      repoValues(providers, providers.split(',')[0] as string, base(m), wtdir(m), ui, flowMode(m)),
  );
  return { text: `${hook ? `GSD toolkit rules (gsdt-rules, gsd-toolkit ${gsdVersion()}) — follow them in this repo; .gsd/INSTRUCTIONS.md has its settings.\n\n` : ''}${text}\n`, exit: 0, stderr: '' };
}

/**
 * `gsdt-rules helper`: THE answer to "how do I start a fresh helper here", for `agent`
 * (`sessionProvider`: claude, codex, or anything else = not known: both paragraphs and the line for
 * an agent with neither). `model` = `.gsd.conf` `codex_helper_model` ('' or `default` = the session's
 * model, no -m); a value that is not one model id is left out, with a line that says so.
 */
export function helperText(agent: string, model: string): string {
  const bad = model !== '' && modelValidate('codex', model) !== null;
  const m = model === '' || model === 'default' || bad ? '' : ` -m ${model}`;
  const codex =
    HELPER_CODEX.replace('@@MODEL@@', m) + (bad ? `- codex_helper_model in .gsd.conf is not one model id (${model}): left out, the session's model is used.\n` : '');
  if (agent === 'claude') return HELPER_CLAUDE;
  if (agent === 'codex') return codex;
  return `${HELPER_CLAUDE}\n${codex}\n${HELPER_OTHER}`;
}

function helperMain(argv: string[]): number {
  let agent = sessionProvider();
  if (argv.length === 2 && argv[0] === '--provider' && ['claude', 'codex', 'custom'].includes(argv[1] as string)) agent = argv[1] as string;
  else if (argv.length > 0) {
    err('gsdt-rules: helper [--provider claude|codex|custom] (see --help)\n');
    return 64;
  }
  if (agent === 'ambiguous') {
    err(`gsdt-rules helper: ${REVIEW_PROVIDER_AMBIGUOUS}, or select the current agent with --provider.\n`);
    return 64;
  }
  // know-how, not repo state: outside a set-up repo there is no key, so no -m
  const m = findMain('.');
  const model = m !== '' && toolkitRepo(m) ? confGet(m, 'codex_helper_model') : '';
  out(helperText(agent, model));
  return 0;
}

/** May this plan's builder go without the text about checkpoints? Only when the plan can be read and says so in every place. */
export function noCheckpoint(plan: string): boolean {
  const t = plan.replace(/\r\n/g, '\n'), top = /^---\n[\s\S]*?\n---\n/.exec(t)?.[0];
  return top !== undefined && (frontmatterValues(top.split('\n')).get('autonomous') ?? '').replace(/\s#.*$/, '').trim() === 'true'
    && /<task[\s>]/.test(t) && !/checkpoint:|\btype\s*=\s*["']?(checkpoint|tracer)|\bgate\s*=/i.test(t);
}
/** `gsdt-rules builder <plan file>`: what the session puts into a builder's prompt in the place of checkpoints.md. A path and not the
    text: sessions hand gsd-core's files on by path anyway, and the text would only fill the session. */
function builderMain(argv: string[]): number {
  if (argv.length !== 1 || (argv[0] as string).startsWith('-')) {
    err('gsdt-rules: builder <plan file> (see --help)\n');
    return 64;
  }
  const agent = sessionProvider(), dir = coreDir(agent === 'codex' ? 'codex' : 'claude') as string, file = path.resolve(dir, 'gsd-core', 'references', 'checkpoints.md');
  const read = (f: string): string => {
    try {
      return readFileSync(f, 'utf8');
    } catch {
      return '';
    }
  };
  // the builder reads it by this path: so it has to be there, with words in it
  if (read(file).trim() === '') {
    err(`gsdt-rules builder: ${file} is not there or cannot be read. Do what gsd-core's own words say about checkpoints.md.\n`);
    return 1;
  }
  const plan = argv[0] as string;
  out(`## checkpoints.md\n\n${noCheckpoint(read(plan))
    ? `Left out on purpose, nothing is missing: ${path.basename(plan)} is autonomous and has no checkpoint and no tracer task. When you have to stop for a person after all (a login, a decision), read ${file} first.`
    : `Read ${file} in full before you start. If you cannot, stop and report it.`}\n`);
  return 0;
}

export function skillVersion(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** One part of the flow skill's steps.md: its step names (from the backticks of the heading), or the
 * steps it applies to (its `applies:` line) when it is a shared part. */
export interface FlowStepPart {
  steps: string[];
  applies: string[];
  text: string;
}

/** Split steps.md at its `## ` headings. */
export function flowStepParts(text: string): FlowStepPart[] {
  const parts: FlowStepPart[] = [];
  for (const chunk of text.replace(/\r\n/g, '\n').split(/^(?=## )/m)) {
    if (!chunk.startsWith('## ')) continue;
    const head = chunk.slice(0, chunk.indexOf('\n') < 0 ? chunk.length : chunk.indexOf('\n'));
    const steps = [...head.matchAll(/`([a-z-]+)`/g)].map((m) => m[1] as string);
    const ap = /^applies: (.+)$/m.exec(chunk);
    const applies = steps.length === 0 && ap ? (ap[1] as string).split(',').map((x) => x.trim()).filter((x) => x !== '') : [];
    parts.push({ steps, applies, text: `${chunk.trimEnd()}\n` });
  }
  return parts;
}

/** One part of a skill's parts.md: its name (the first backticked word of its heading), or the parts
 * it applies to (its `applies:` line) when it is a shared part. */
export interface SkillPart {
  name: string;
  applies: string[];
  text: string;
}

/** Split a skill's parts.md at its `## ` headings. */
export function skillParts(text: string): SkillPart[] {
  const parts: SkillPart[] = [];
  for (const chunk of text.replace(/\r\n/g, '\n').split(/^(?=## )/m)) {
    if (!chunk.startsWith('## ')) continue;
    const name = /^## `([a-z-]+)`/.exec(chunk)?.[1] ?? '';
    const ap = /^applies: (.+)$/m.exec(chunk);
    const applies = name === '' && ap ? (ap[1] as string).split(',').map((x) => x.trim()).filter((x) => x !== '') : [];
    parts.push({ name, applies, text: `${chunk.trimEnd()}\n` });
  }
  return parts;
}

/** Once a part is selected, its invocation menu has served its purpose. */
const skillBody = (text: string): string => text
  .replace(/\r\n/g, '\n')
  .replace(/^---\n[\s\S]*?\n---\n+/, '')
  .replace(/^<!-- part-menu -->\n[\s\S]*?^<!-- \/part-menu -->\n+/m, '');

function skillPartMain(name: string, part: string): number {
  const design = name === 'gsdt-design';
  const references = new Map([
    ['usability', 'Interaction and usability'], ['forms', 'Forms and task surfaces'],
    ['visual', 'Visual quality and density'], ['accessibility', 'Accessibility and internationalization'],
    ['scenarios', 'Audit with realistic conditions'], ['patterns', 'Reusable anti-patterns'],
  ]);
  if (design && references.has(part)) {
    const source = path.join(path.dirname(skillFileOf(name)), 'standards.md');
    const text = readFileSync(source, 'utf8').replace(/\r\n/g, '\n');
    const section = text.split(/^(?=## )/m).find(s => s.startsWith('## ' + references.get(part) + '\n'));
    if (!section) { err(`gsdt-rules: missing design reference ${part}\n`); return 1; }
    out(section.trimEnd() + '\n');
    return 0;
  }
  const selected = design && part === 'layout' ? 'design' : part;
  const file = skillFileOf(design ? 'gsdt-ux' : name);
  const pfile = path.join(path.dirname(file), 'parts.md');
  if (!isFile(pfile)) {
    err(`gsdt-rules: skill ${name} has no parts; print the whole skill: gsdt-rules skill ${name}\n`);
    return 64;
  }
  let parts: SkillPart[];
  let body: string;
  try {
    parts = skillParts(readFileSync(pfile, 'utf8'));
    body = skillBody(readFileSync(file, 'utf8'));
  } catch (e) {
    err(`gsdt-rules: could not read ${pfile} (${(e as Error).message})\n`);
    return 1;
  }
  const own = parts.filter((p) => p.name !== '' && p.name === selected);
  if (own.length === 0) {
    const known = parts.map((p) => p.name === 'design' && design ? 'layout' : p.name).filter((n) => n !== '');
    if (design) known.push(...references.keys());
    err(`gsdt-rules: skill ${name} --part <part>: ${part === '' ? 'a part is needed' : `no part named ${part}`}; the parts are ${known.join(', ')}\n`);
    return 64;
  }
  out([`${body.trimEnd()}\n`, ...own, ...parts.filter((p) => p.applies.includes(selected))].map((p) => (typeof p === 'string' ? p : p.text)).join('\n'));
  return 0;
}

function stepMain(argv: string[]): number {
  const name = argv[0] ?? '';
  const file = path.join(path.dirname(skillFileOf('gsdt-flow')), 'steps.md');
  let parts: FlowStepPart[];
  try {
    parts = flowStepParts(readFileSync(file, 'utf8'));
  } catch (e) {
    err(`gsdt-rules: could not read ${file} (${(e as Error).message})\n`);
    return 1;
  }
  const own = parts.filter((p) => p.steps.includes(name));
  if (argv.length !== 1 || own.length === 0) {
    const known = parts.flatMap((p) => p.steps);
    err(`gsdt-rules: step <step>: ${name === '' ? 'a step is needed' : `no step named ${name}`}; the steps are ${known.join(', ')}\n`);
    return 64;
  }
  out([...own, ...parts.filter((p) => p.applies.includes(name))].map((p) => p.text).join('\n') + stepMemory(name));
  return 0;
}

export function main(argv: string[]): number {
  if (argv[0] === 'helper') return helperMain(argv.slice(1));
  if (argv[0] === 'builder') return builderMain(argv.slice(1));
  if (argv[0] === 'step') return stepMain(argv.slice(1));
  if (argv[0] === 'skill') {
    const name = argv[1] ?? '';
    const known = skillNames();
    const version = argv.length === 3 && argv[2] === '--version';
    const part = (argv.length === 3 || argv.length === 4) && argv[2] === '--part';
    if ((argv.length !== 2 && !version && !part) || !known.includes(name)) {
      err(`gsdt-rules: skill <name>: ${name === '' ? 'a name is needed' : `no skill named ${name}`}; the skills are ${known.join(', ')}\n`);
      return 64;
    }
    if (part) return skillPartMain(name, argv[3] ?? '');
    const file = skillFileOf(name);
    try {
      out(`${version ? skillVersion(file) : file}\n`);
      return 0;
    } catch (e) {
      err(`gsdt-rules: could not read ${file} (${(e as Error).message})\n`);
      return 1;
    }
  }
  let repo = '';
  let hook = false;
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    if (a === '--repo') {
      if (argv.length - i < 2) {
        err('gsdt-rules: --repo needs a directory\n');
        return 2;
      }
      repo = argv[i + 1] as string;
      i += 2;
    } else if (a === '--hook') {
      hook = true;
      i++;
    } else if (a === '-h' || a === '--help') {
      out(HELP);
      return 0;
    } else {
      err(`gsdt-rules: unknown argument: ${a} (see --help)\n`);
      return 2;
    }
  }
  if (!hook) {
    const r = rulesFor(repo, false);
    out(r.text);
    err(r.stderr);
    return r.exit;
  }
  // Never let the hook break a session: no stdin wait, no error output, exit 0.
  try {
    const payload = drainStdin();
    process.stderr.write = (() => true) as typeof process.stderr.write;
    // Claude: CLAUDE_PROJECT_DIR; Codex sets no variable for a hook: the payload's cwd
    const r = rulesFor(repo || process.env.CLAUDE_PROJECT_DIR || payloadCwd(payload) || process.cwd(), true);
    out(r.text);
  } catch {
    // nothing to say
  }
  return 0;
}
