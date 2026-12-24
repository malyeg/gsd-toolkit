// gsdt-stack — the project's tech stack, the owner's choice (docs/plan-stack-choice.md):
// `.planning/STACK-CHOICE.md`, its stub (init), its state (status) and the owner's yes (approve).
// Runs in the main checkout (the planning session) and in a phase worktree (the Foundation
// phase's `stack` step). The know-how is the gsdt-stack skill; the format, the states and the
// step are src/stack.ts. Launcher: bin/gsdt-stack -> src/launch.mjs stack.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chomp, git, isDir, isFile, lf } from '../common.ts';
import { ownerOnly } from '../questions.ts';
import { cli, place, readText, runCli, say } from '../domain-cli.ts';
import { domainToday } from '../domain.ts';
import { STACK_FILE, STACK_STUB_TEXT, stackParse, stackRead, stackWhat } from '../stack.ts';
import type { StackDoc, StackState } from '../stack.ts';
import { err, out } from '../stdio.ts';

export const HELP = `
gsdt-stack — the project's tech stack: the owner's choice, written down in
.planning/STACK-CHOICE.md and approved by the owner.

gsd-core's research writes .planning/research/STACK.md: a proposal, never the
decision. The owner chooses each part (the gsdt-stack skill says how to show
the options); gsdt-flow-next names the step in the Foundation phase.

Usage:
  gsdt-stack init      write the stub of .planning/STACK-CHOICE.md (never
                       over a file that is filled)
  gsdt-stack status [--json]
                       the state in words, the parts, what is still open
  gsdt-stack approve [--by "<who / the owner's words>"]
                       after the owner's yes: write approved: (the date and
                       who) and hash: (of the parts, so a later change shows)

  --repo   the checkout to work in (default: the current one)

The file, one line per part, under ## Parts:
  - <part>: <choice> — <why, one line> (options: <a> | <b> | <c>)
and under ## Open what is still to prove (a spike, and the fallback).

Runs in the main checkout (the planning session) and in a phase worktree.

Exit: 0 done; 1 wrong place, missing file or refused; 64 usage.
`;

const C = cli('gsdt-stack');
const { die, usage } = C;

/** `key: value` on the first such line before the first ## heading (added under the title when missing) */
function setTop(text: string, key: string, value: string): string {
  const ls = lf(text).split('\n');
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i] as string;
    if (/^##[ \t]/.test(l)) break;
    if (new RegExp(`^${key}:`).test(l)) {
      ls[i] = `${key}: ${value}`;
      return ls.join('\n');
    }
  }
  const t = ls.findIndex((l) => /^# /.test(l));
  ls.splice(t + 1, 0, '', `${key}: ${value}`);
  return ls.join('\n');
}

const jstr = (s: string): string => JSON.stringify(s);

function doInit(repo: string): number {
  const { top } = place(C, repo);
  const f = `${top}/${STACK_FILE}`;
  if (!isDir(`${top}/.planning`)) die(`no .planning/ in ${top} yet — gsd-core makes it (the planning session's first files); run gsdt-stack init after that`);
  if (isFile(f)) {
    const { state, doc } = stackRead(top);
    if (doc.stub) {
      say(`✔ ${STACK_FILE} is already there (still the stub) — fill it with the owner (the gsdt-stack skill), then delete its stub line`);
      return 0;
    }
    die(`${STACK_FILE} is already there and is not the stub (${stackWhat(state)}): not overwritten. See: gsdt-stack status`);
  }
  mkdirSync(`${top}/.planning`, { recursive: true });
  writeFileSync(f, STACK_STUB_TEXT);
  say(`✔ ${STACK_FILE} (stub) written`);
  say('  Next, with the owner (the gsdt-stack skill): ask for their givens first, then show 2–3 options per part');
  say('  with your pick and why, fill one line per part under ## Parts, delete the stub line, and after');
  say('  the owner\'s yes: gsdt-stack approve --by "<who / their words>"');
  return 0;
}

function statusJson(state: StackState, d: StackDoc): string {
  const parts = d.parts.map((p) => `{"part":${jstr(p.part)},"choice":${jstr(p.choice)},"why":${jstr(p.why)},"options":[${p.options.map(jstr).join(',')}]}`);
  return `{"file":${jstr(STACK_FILE)},"state":${jstr(state)},"what":${jstr(stackWhat(state))},"approved":${jstr(d.approved)},"parts":[${parts.join(',')}],"bad":[${d.bad.map(jstr).join(',')}],"open":[${d.open.map(jstr).join(',')}]}\n`;
}

function doStatus(repo: string, json: boolean): number {
  const { top } = place(C, repo);
  const { state, doc } = stackRead(top);
  if (json) {
    out(statusJson(state, doc));
    return 0;
  }
  const mark = state === 'ok' ? '✔' : '⚠';
  say(`${mark} ${STACK_FILE}: ${stackWhat(state)}${state === 'ok' ? ` (${doc.approved})` : ''}`);
  if (state === 'missing') {
    say('  Next: gsdt-stack init, then fill it with the owner (the gsdt-stack skill)');
    return 0;
  }
  if (doc.parts.length > 0) {
    say('  Parts:');
    for (const p of doc.parts) say(`    ${p.part}: ${p.choice}${p.why !== '' ? ` — ${p.why}` : ''}${p.options.length > 0 ? ` (options: ${p.options.join(' | ')})` : ''}`);
  }
  for (const b of doc.bad) say(`  ✖ not a part line (- <part>: <choice> — <why> (options: …)): ${b}`);
  if (doc.open.length > 0) {
    say('  Open:');
    for (const o of doc.open) say(`    ${o}`);
  }
  switch (state) {
    case 'stub':
      say(`  Next: fill it with the owner (the gsdt-stack skill)${doc.stub ? ', then delete its stub line' : ''}`);
      break;
    case 'unapproved':
      say('  Next: show the owner the choices; only after their yes: gsdt-stack approve --by "<who / their words>"');
      break;
    case 'changed':
      say(`  Next: show the owner what changed (git diff -- ${STACK_FILE}: old → new, and what switching costs); after their yes: gsdt-stack approve`);
      break;
  }
  return 0;
}

function doApprove(repo: string, by0: string): number {
  const { top } = place(C, repo);
  const f = `${top}/${STACK_FILE}`;
  if (!isFile(f)) die(`no ${STACK_FILE}: nothing to approve. First gsdt-stack init, then fill it with the owner (the gsdt-stack skill)`);
  const text = readText(f);
  const d: StackDoc = stackParse(text);
  if (d.stub) die(`${STACK_FILE} is still the stub (its stub line is there): fill it with the owner, delete the stub line, then approve`);
  if (d.bad.length > 0) die(`${STACK_FILE} has ${d.bad.length} line(s) under ## Parts that are not a part with a choice (- <part>: <choice> — <why> (options: …)): ${d.bad[0]}${d.bad.length > 1 ? ` (and ${d.bad.length - 1} more)` : ''}`);
  if (d.parts.length === 0) die(`${STACK_FILE} has no part under ## Parts: fill it with the owner first`);
  if (d.approved !== '' && d.hash === d.partsHash) {
    say(`✔ ${STACK_FILE} is approved as it is (${d.approved}) — nothing to do`);
    return 0;
  }
  const again = d.approved !== '';
  let by = by0.trim().replace(/\s+/g, ' ');
  if (by === '') {
    const n = git(top, ['config', 'user.name']);
    by = n.status === 0 ? chomp(n.stdout).trim() : '';
    if (by === '') by = 'the owner';
  }
  let t = setTop(text, 'approved', `${domainToday()} ${by}`);
  t = setTop(t, 'hash', d.partsHash);
  writeFileSync(f, t);
  say(`✔ ${STACK_FILE} ${again ? 'approved again, with the change' : 'approved'} (${domainToday()} ${by}; ${d.parts.length} part(s), hash ${d.partsHash.slice(0, 12)}…) — commit it`);
  say('  Record the choice where gsd-core reads decisions: PROJECT.md Key Decisions (the planning session) or the phase\'s CONTEXT.md (Foundation)');
  return 0;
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
  let by = '';
  let bySet = false;
  const need = (i: number, what: string): string => {
    const v = args[i + 1];
    if (v === undefined) usage(`${args[i]} needs ${what}`);
    return v as string;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo':
        repo = need(i++, 'a path');
        break;
      case '--json':
        json = true;
        break;
      case '--by':
        by = need(i++, 'who said yes (or their words)');
        bySet = true;
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        usage(a.startsWith('-') ? `unknown option: ${a}` : `unexpected argument: ${a}`);
    }
  }
  if (json && sub !== 'status') usage('--json goes with status');
  if (bySet && sub !== 'approve') usage('--by goes with approve');
  switch (sub) {
    case 'init':
      return doInit(repo);
    case 'status':
      return doStatus(repo, json);
    case 'approve': {
      const no = ownerOnly('gsdt-stack approve');
      return no === '' ? doApprove(repo, by) : (err(`✖ ${no}\n`), 1);
    }
    default:
      return usage(`unknown subcommand: ${sub} (init, status, approve)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
