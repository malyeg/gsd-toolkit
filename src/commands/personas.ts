// gsdt-personas — the project's personas (docs/plan-film.md §1): `.planning/PERSONAS.md`, its
// stub (init), its state (status) and its people for a step to paste (show: the layout step's
// `user:` line, docs/plan-film.md §5). The people who use the app, their world and the caption
// rules; the videos of each phase (gsdt-film) are played by them. Nobody approves the file. Runs
// in the main checkout or any worktree: it reads the checkout it stands in. The format and the
// states are src/personas.ts. Launcher: bin/gsdt-personas -> src/launch.mjs personas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { isDir, isFile } from '../common.ts';
import { cli, place, runCli, say } from '../domain-cli.ts';
import { PERSONAS_FILE, PERSONAS_STUB_TEXT, personaFind, personaLine, personasProblems, personasRead, personasWhat } from '../personas.ts';
import type { Person, Personas, PersonasState } from '../personas.ts';
import { out } from '../stdio.ts';

export const HELP = `
gsdt-personas — the project's personas, in .planning/PERSONAS.md: the people
who use the app, their world, and the rules for captions.

The videos of each phase (gsdt-film) are played by these people, with data
from their world; the screen design takes its user from them, and the owner
test (gsdt-accept) plays them. The agent drafts the file from the knowledge
base; nobody approves it; edit it whenever you like.

Usage:
  gsdt-personas init   write the stub of .planning/PERSONAS.md (never over a
                       file that is filled)
  gsdt-personas status [--json]
                       the state in words, the people, the counts, and what
                       is wrong with the file (each with its line)
  gsdt-personas show [<Name>] [--json]
                       the people (or the one called <Name>, any case), one
                       line each in the file's shape, to paste; --json: the
                       parsed people (or person)

  --repo   the checkout to work in (default: the current one)

The file:
  ## People
  - <Name>: <role> — jobs: <job>, <job>; device: <device>; language: <code>
                             (name[<version>]: <name> — the name a version's
                             captions show; steps keep the name)
  ## World
  - <kind>: <value>          (real-looking: names, places, prices, dates)
  ## Rules
  - <prose for the agent>
  - never say: <word>, <word>    (refused in a caption, whole words)
  ## Film                    (only when the project asks for other versions)
  versions: <name>, <name>   (lower case; one video, the base, by default)
  - <name>: locale=<tag>; scheme=dark|light; do: <step>
                             (how the browser is put into it; do: steps run
                             off camera after each scene's sign-in)
A name is the id: unique, compared without case. No secrets here.

Runs in the main checkout or any worktree (it reads the checkout it is in).

Exit: 0 done (status: 0 also when the file is missing or still the stub — a
state, not a failure); 1 refused (init over a filled file, no .planning/,
show <Name> of no person), or status found problems in the file (two people
with one name, a person with no role, a line that is not a person or a world
line, a listed version with no line); 3 show: no people to show — reason=no-personas (the file is missing or
still the stub); 64 usage.
`;

const C = cli('gsdt-personas');
const { die, usage } = C;
const jstr = (s: string): string => JSON.stringify(s);

function doInit(repo: string): number {
  const { top } = place(C, repo);
  const f = `${top}/${PERSONAS_FILE}`;
  if (!isDir(`${top}/.planning`)) die(`no .planning/ in ${top} yet — set the project up first (gsdt-init), then gsdt-personas init`);
  if (isFile(f)) {
    const { state, doc } = personasRead(top);
    if (doc.stub) {
      say(`✔ ${PERSONAS_FILE} is already there (still the stub) — fill it from the knowledge base, then delete its stub line`);
      return 0;
    }
    die(`${PERSONAS_FILE} is already there and is not the stub (${personasWhat(state)}): not overwritten. See: gsdt-personas status`);
  }
  mkdirSync(`${top}/.planning`, { recursive: true });
  writeFileSync(f, PERSONAS_STUB_TEXT);
  say(`✔ ${PERSONAS_FILE} (stub) written`);
  say('  Next: fill the people, their world and the caption rules from the knowledge base (.planning/domain/),');
  say('  with real-looking values, never test data; delete the stub line. Nobody needs to approve it.');
  return 0;
}

function statusJson(state: PersonasState, d: Personas): string {
  const people = d.people.map(personJson);
  const problems = personasProblems(d).map((p) => `{"line":${p.line},"msg":${jstr(p.msg)}}`);
  return `{"file":${jstr(PERSONAS_FILE)},"state":${jstr(state)},"what":${jstr(personasWhat(state))},"people":[${people.join(',')}],"world":${d.world.length},"rules":${d.rules.length},"neverSay":[${d.neverSay.map(jstr).join(',')}],"versions":[${d.versions.map(jstr).join(',')}],"versionLines":${versionLinesJson(d)},"problems":[${problems.join(',')}]}\n`;
}

function versionLinesJson(d: Personas): string {
  return `[${d.versionLines.map((v) => `{"name":${jstr(v.name)},"locale":${jstr(v.locale)},"scheme":${jstr(v.scheme)},"do":[${v.steps.map((s) => jstr(`${s.verb}: ${s.arg}`)).join(',')}],"line":${v.line}}`).join(',')}]`;
}

/** a version line in words: `ar (locale=ar-EG; do: click: العربية)` */
function versionWords(d: Personas, name: string): string {
  const v = d.versionLines.find((x) => x.name === name);
  if (!v) return `${name} (no line)`;
  const parts = [...(v.locale !== '' ? [`locale=${v.locale}`] : []), ...(v.scheme !== '' ? [`scheme=${v.scheme}`] : []), ...v.steps.map((s) => `do: ${s.verb}: ${s.arg}`)];
  return `${name} (${parts.join('; ')})`;
}

function personJson(p: Person): string {
  return `{"name":${jstr(p.name)},"role":${jstr(p.role)},"jobs":[${p.jobs.map(jstr).join(',')}],"device":${jstr(p.device)},"language":${jstr(p.language)},"names":${JSON.stringify(p.names)},"other":${JSON.stringify(p.other)},"line":${p.line}}`;
}

function doShow(repo: string, name: string, json: boolean): number {
  const { top } = place(C, repo);
  const { state, doc } = personasRead(top);
  if (state !== 'ok') die(`no people to show — reason=no-personas: ${PERSONAS_FILE} is ${personasWhat(state)} (gsdt-personas init, then fill it from the knowledge base)`, 3);
  if (name !== '') {
    const p = personaFind(doc, name);
    if (p === null) die(`${name} is not in ${PERSONAS_FILE} (people: ${doc.people.map((x) => x.name).join(', ')})`);
    out(json ? `${personJson(p as Person)}\n` : `${personaLine(p as Person)}\n`);
    return 0;
  }
  out(json ? `{"file":${jstr(PERSONAS_FILE)},"people":[${doc.people.map(personJson).join(',')}],"versionLines":${versionLinesJson(doc)}}\n` : doc.people.map((p) => `${personaLine(p)}\n`).join(''));
  return 0;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function doStatus(repo: string, json: boolean): number {
  const { top } = place(C, repo);
  const { state, doc } = personasRead(top);
  const problems = personasProblems(doc);
  const rc = problems.length > 0 ? 1 : 0;
  if (json) {
    out(statusJson(state, doc));
    return rc;
  }
  const mark = state === 'ok' && rc === 0 ? '✔' : '⚠';
  const counts = state === 'ok' ? ` — ${plural(doc.people.length, 'person', 'people')}, ${plural(doc.world.length, 'world line', 'world lines')}, ${plural(doc.rules.length, 'rule', 'rules')}` : '';
  say(`${mark} ${PERSONAS_FILE}: ${personasWhat(state)}${counts}`);
  if (state === 'missing') {
    say('  Next: gsdt-personas init, then fill it from the knowledge base');
    return 0;
  }
  if (doc.people.length > 0) {
    say('  People:');
    for (const p of doc.people) say(`    ${p.name}: ${p.role}${p.jobs.length > 0 ? ` (jobs: ${p.jobs.join(', ')})` : ''}`);
  }
  if (doc.neverSay.length > 0) say(`  Captions never say: ${doc.neverSay.join(', ')}`);
  if (doc.versions.length > 0) say(`  Versions: ${doc.versions.map((n) => versionWords(doc, n)).join(', ')}`);
  for (const p of problems) say(`  ✖ ${PERSONAS_FILE}:${p.line}: ${p.msg}`);
  if (state === 'stub') say(`  Next: fill it from the knowledge base${doc.stub ? ', then delete its stub line' : ''}`);
  return rc;
}

function run(argv: string[]): number {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  let repo = '';
  let json = false;
  const names: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo': {
        const v = args[++i];
        if (v === undefined) usage('--repo needs a path');
        repo = v as string;
        break;
      }
      case '--json':
        json = true;
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-') || sub !== 'show') usage(a.startsWith('-') ? `unknown option: ${a}` : `unexpected argument: ${a}`);
        names.push(a);
    }
  }
  if (json && sub !== 'status' && sub !== 'show') usage('--json goes with status or show');
  if (names.length > 1) usage(`show takes one name at most (${names.join(', ')})`);
  switch (sub) {
    case 'init':
      return doInit(repo);
    case 'status':
      return doStatus(repo, json);
    case 'show':
      return doShow(repo, names[0] ?? '', json);
    default:
      return usage(`unknown subcommand: ${sub} (init, status, show)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
