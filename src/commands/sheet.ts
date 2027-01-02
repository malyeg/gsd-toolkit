// gsdt-sheet <plan> — the short sheet of one plan for its builder: docs/plan-thin-builder.md. Only reads the checkout and
// writes the sheet into its Git folder, so nothing of it is ever committed. The sheet: src/sheet.ts. Launcher: bin/gsdt-sheet.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { rulesChanged } from '../builder.ts';
import { coreDir } from '../core.ts';
import { chomp, git, isFile, lf } from '../common.ts';
import { cli, place, readText, runCli, say } from '../domain-cli.ts';
import { phaseItemsOn } from '../planner.ts';
import { sheetOf } from '../sheet.ts';
import { out } from '../stdio.ts';

export const HELP = `
gsdt-sheet — the short sheet of one plan, for the builder that builds it
(a test: docs/plan-thin-builder.md; no command of the flow calls it yet).

Usage:
  gsdt-sheet <plan>     11-10, or the path of a PLAN.md

  --repo   the checkout to work in (default: the current one)

It holds what the numbers in the plan say (AC#, EDGE#, EX- ...), the shared
part of the UI-SPEC and the plan's own pages, what the code files offer and the
lines around each place that the plan names, what earlier plans left, which
papers it stands in for, and what could not be found. Made by code, no AI.

It prints the sheet's path, its length and what it did not find. The file is in
the Git folder of the checkout: it is never committed. Make it right before the
build, so the line numbers are true.

Exit: 0 made; 1 no such plan; 64 usage.
`;
/** letters, about 15,000 tokens: with 45,000 no big plan had room for what earlier plans left */
const MOST = 60_000;
const C = cli('gsdt-sheet');

/** The commit that last changed what the plan says; '' = it is not committed like that yet. Only the line that names the builder added is no change: the plan still speaks of the code of its own day. */
function writtenAt(top: string, file: string): string {
  const says = (x: string): string => lf(x).replace(/^agent_hint:.*\n/m, ''), at = (h: string): string => { const r = git(top, ['show', `${h}:${file}`]); return r.status === 0 ? says(r.stdout) : ''; };
  let text = says(readText(`${top}/${file}`)), from = '';
  for (const h of chomp(git(top, ['log', '--format=%H', '--', file]).stdout).split('\n').filter((x) => x !== '')) {
    const t = at(h);
    if (t !== text) break;
    text = t; from = h;
  }
  return from;
}

/** Earlier plans in the order they were built: an earlier phase first, then by the `wave:` of their plan, one wave as listed. When a plan of a phase says none, that phase stays as listed: nobody knows its order. */
function asBuilt<T extends { path: string }>(top: string, all: T[]): T[] {
  const rows = all.map((s) => {
    const plan = `${top}/${s.path.replace(/-SUMMARY\.md$/, '-PLAN.md')}`, wave = /^wave:[ \t]*["']?(\d+)/m.exec(isFile(plan) ? /^---\n([\s\S]*?)\n---/.exec(lf(readText(plan)))?.[1] ?? '' : '')?.[1];
    return { s, phase: parseFloat(path.basename(s.path)), wave: wave === undefined ? NaN : parseInt(wave, 10) };
  });
  const known = (p: number): boolean => rows.every((r) => r.phase !== p || !Number.isNaN(r.wave));
  return rows.sort((a, b) => (a.phase !== b.phase ? a.phase - b.phase || 0 : known(a.phase) ? a.wave - b.wave : 0)).map((r) => r.s);
}

function make(repo: string, arg: string): number {
  const id = /^(\d+(?:\.\d+)?)-(\d+[\w.-]*?)(?:-PLAN\.md)?$/.exec(path.basename(arg));
  if (id === null || (arg.includes('/') && !/-PLAN\.md$/.test(arg))) C.usage(`no plan: ${arg} (for example: gsdt-sheet 11-10)`);
  const [, P, k] = id as unknown as [string, string, string], name = `${P}-${k}`, { top } = place(C, repo);
  const to = path.resolve(top, chomp(git(top, ['rev-parse', '--git-path', `gsdt-sheets/${name}.md`]).stdout));
  // an older sheet is never read for a new one
  rmSync(to, { force: true });
  const phases = `${top}/.planning/phases`, dirs = existsSync(phases) ? readdirSync(phases).filter((x) => isFile(`${phases}/${x}/${name}-PLAN.md`)) : [];
  if (dirs.length !== 1) C.die(`${dirs.length === 0 ? `no plan ${name} under .planning/phases/` : `plan ${name} stands in ${dirs.join(' and ')}`}: no sheet was made. Read the files that the plan lists under <context> yourself`);
  const pd = `${phases}/${dirs[0]}`, text = readText(`${pd}/${name}-PLAN.md`);
  const listed = [...(/<context>([\s\S]*?)<\/context>/.exec(text)?.[1] ?? '').matchAll(/^@(\S+)/gm)].map((m) => m[1] as string);
  const there = listed.filter((f) => isFile(`${top}/${f}`)).map((f) => ({ path: f, text: readText(`${top}/${f}`) })), sum = (f: { path: string }): boolean => /-SUMMARY\.md$/.test(f.path);
  const day = writtenAt(top, `.planning/phases/${dirs[0]}/${name}-PLAN.md`), now = (f: string): string | null => (isFile(`${top}/${f}`) ? readText(`${top}/${f}`) : null);
  const own = `${top}/.claude`, core = isFile(`${own}/gsd-core/VERSION`) ? own : coreDir('claude');
  const s = sheetOf({
    plan: name, text, most: MOST, items: phaseItemsOn(top, pd, P, P.split('.').map((x) => String(parseInt(x, 10))).join('.')),
    papers: there.filter((f) => !sum(f)), summaries: asBuilt(top, there.filter(sum)), gone: listed.filter((f) => !isFile(`${top}/${f}`)),
    rules: rulesChanged((f) => (core !== null && isFile(`${core}/${f}`) ? readText(`${core}/${f}`) : null)),
    read: now, then: day === '' ? now : (f) => { const r = git(top, ['show', `${day}:${f}`]); return r.status === 0 ? r.stdout : null; },
  });
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, s.text);
  say(`Sheet: ${to}`);
  say(`${s.text.length} letters, in place of ${there.reduce((n, f) => n + lf(f.text).length, 0)} letters of papers`);
  if (s.missing.length > 0) say(`Not found: ${s.missing.join('; ')}`);
  return 0;
}

function run(argv: string[]): number {
  let repo = '';
  const plans: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === '-h' || a === '--help') { out(HELP); return 0; }
    if (a === '--repo') repo = argv[++i] ?? C.usage('--repo needs a path');
    else if (a.startsWith('-')) C.usage(`unknown option: ${a}`);
    else plans.push(a);
  }
  if (plans.length !== 1) C.usage('needs one plan, for example: gsdt-sheet 11-10');
  return make(repo, plans[0] as string);
}

export const main = (argv: string[]): number | Promise<number> => runCli(() => run(argv));
