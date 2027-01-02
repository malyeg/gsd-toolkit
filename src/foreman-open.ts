// src/foreman-open.ts — a plan that is written but not ready to build (planOpen, src/common.ts): its open faults as
// questions to the owner, and the owner's "leave it" written into the plan by code, so that no paid run is needed for
// that. docs/plan-foreman-part3.md, C. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman-2.test.ts.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { PLAN_OPEN, PLAN_OPEN_SAYS, git, isFile, lf } from './common.ts';
import { ownSaid } from './findings.ts';
import { foldedIn } from './group-review.ts';
import { flat, inPlan, lastCommit, ledgerOf, OWNERS } from './planner.ts';
import type { Ask } from './questions.ts';

export type Fault = { file: string; id: string; text: string };
export const LEFT = '## Left as it is: the owner said so';
export const LEFT_SAYS = 'The last look at this plan found these. The owner read them and lets them be: build the plan as it says, and do not mend them on the way.';
/** one question for each fault, with its own words; they hold for these plan files only, so a number that is given anew takes no answer along */
export const openAsks = (n: string, faults: Fault[]): Ask[] => faults.map((f, i) => ({
  text: `The plan of phase ${n} is written, but not ready to build${faults.length > 1 ? ` (${i + 1} of ${faults.length})` : ''}. ${OWNERS.test(f.text) ? 'The planner says that this is yours to decide:' : 'Its last look found this and could not close it:'}\n${f.id}: ${f.text}`,
  findings: [f.id], recommended: 1,
  options: [{ label: 'Mend it', effect: 'the planner changes the plan for this before anything is built' }, { label: 'Leave it as it is', effect: 'the phase is built with this fault, and the plan says that you chose it', leaves_out: [f.id] }],
}));

/** the plans of this phase, as planOpen takes them: a folder may hold another file with that ending */
export const planFile = (p: string, f: string): boolean => new RegExp(`^${p.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`).test(f);
/** Do the words of each question stand as an open fault in the plans of that commit? Else it is about another plan than the owner reads in it. */
export function aboutThese(top: string, pd: string, p: string, commit: string, asked: Ask[]): boolean {
  const rel = path.relative(top, pd), open = git(top, ['ls-tree', '--name-only', '-z', commit, '--', `${rel}/`]).stdout.split('\0').map((x) => path.posix.basename(x)).filter((f) => planFile(p, f)).flatMap((f) => {
    let on = false;
    return lf(git(top, ['show', `${commit}:${rel}/${f}`]).stdout).split('\n').filter((l) => { if (/^(#|<)/.test(l)) on = l === PLAN_OPEN; return on; });
  });
  return asked.every((q) => open.includes(`- ${q.text.split('\n').at(-1) ?? ''}`));
}
/** The planner takes one answer for each number: '' = every fault has its own. */
export const twice = (faults: Fault[]): string => faults.find((f, i) => faults.findIndex((x) => x.id === f.id) !== i)?.id ?? '';
/** Did gsdt-plan work the review in, and is that committed? Its plan names the commit of this very review; a later commit of a plan proves nothing. */
export function reviewIn(top: string, pd: string, p: string): boolean {
  const rel = path.relative(top, pd), sha = lastCommit(top, `${rel}/${p}-REVIEWS.md`); // short, as the planner writes it
  if (sha === '' || git(top, ['status', '--porcelain', '--', rel]).stdout.split('\n').some((l) => /-(PLAN|REVIEWS)\.md"?$/.test(l))) return false;
  // in groups every plan may stay as it was: then only the ledger of the phase says it
  return foldedIn(pd, p) || readdirSync(pd).some((f) => planFile(p, f) && ledgerOf(lf(readFileSync(`${pd}/${f}`, 'utf8'))).split('\n').some((l) => /^### Round \d+ — /.test(l) && l.endsWith(` ${sha}`)));
}
/** The plans and the review as they were at this commit, beside what stands there now. null = a file came, went, or is neither as it was nor as
    `to` makes it: somebody changed them. */
export function sinceAsked(top: string, pd: string, commit: string, to: (f: string, was: string) => string): { f: string; was: string; is: string; now: string }[] | null {
  const about = (f: string): boolean => /-PLAN\.md$|-REVIEWS\.md$/.test(f), rel = path.relative(top, pd);
  const then = git(top, ['ls-tree', '--name-only', '-z', commit, '--', `${rel}/`]).stdout.split('\0').map((x) => path.posix.basename(x)).filter(about).sort();
  if (then.length === 0 || then.join('\0') !== readdirSync(pd).filter(about).sort().join('\0')) return null;
  const all = then.map((f) => {
    const is = isFile(`${pd}/${f}`) ? readFileSync(`${pd}/${f}`, 'utf8') : '', raw = lf(git(top, ['show', `${commit}:${rel}/${f}`]).stdout);
    const was = is.includes('\r\n') ? raw.replace(/\n/g, '\r\n') : raw, now = to(f, was);
    // what somebody staged and took back in the worktree is theirs too
    const staged = lf(git(top, ['show', `:${rel}/${f}`]).stdout);
    return (is === was || is === now) && (staged === raw || staged === lf(now)) ? { f, was, is, now } : null;
  });
  return all.includes(null) ? null : (all as { f: string; was: string; is: string; now: string }[]);
}
/** what only the owner can have said in a plan: a job that writes such a line is caught (ownerFiles) */
export function leftLines(t: string): string[] {
  let on = false;
  return lf(t).split('\n').filter((l) => { if (/^(#|<)/.test(l)) on = l === LEFT; return on && l.trim() !== ''; });
}

/** and the owner's words in them, by fault */
export const leftWords = (t: string): Map<string, string> => new Map(leftLines(t).flatMap((l) => { const m = /^- (F\d+): .* — owner: "(.*)"$/.exec(l); return m === null ? [] : [[m[1] as string, m[2] as string]]; }));

/** The faults that the owner left in this plan. */
export const leftFaults = (file: string, t: string): Fault[] => leftLines(t).flatMap((l) => { const m = /^- (F\d+): (.*) — owner: ".*"$/.exec(l); return m === null ? [] : [{ file, id: m[1] as string, text: m[2] as string }]; });
/** the words of a fault as a plan holds them, without what the program puts in front of them: the same words are the same fault */
export const faultWords = (t: string): string => inPlan(t).replace(/^(?:\((?:left open by the last look at the plan|all plans together)\) )+/, '');

/** The plan file with its open faults left by the owner (`words` by id). A fault that has no word stays open: then the text is as it was. */
export function leftText(text: string, words: Map<string, string>): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', ls = text.split(/\r?\n/), out: string[] = [];
  if (!ls.includes(PLAN_OPEN)) return text;
  let on = false;
  for (const l of ls) {
    if (l === PLAN_OPEN) {
      on = true;
      out.push(LEFT, '', LEFT_SAYS, '');
      continue;
    }
    if (/^(#|<)/.test(l)) {
      if (on) out.push('');
      on = false;
    }
    if (!on) {
      out.push(l);
      continue;
    }
    const m = /^- (F\d+): (.+)$/.exec(l);
    if (m === null) continue;
    const w = words.get(m[1] as string);
    if (w === undefined) return text;
    out.push(`${l} — owner: "${flat(w).replace(/"/g, "'")}"`);
  }
  return `${out.join(eol).replace(/(\r?\n)+$/, '')}${eol}`;
}
/** The same plan as it was before leftText: the program kept it as data, and the owner's "leave it" is no change of what it says. `last`: only the last
    such part, for the one above it was written by the planner already (withLeft). */
export function beforeLeft(text: string, last = false): string {
  const ls = text.split('\n'), bare = (l: string): string => l.replace(/\r$/, ''), from = last ? ls.findLastIndex((l) => bare(l) === LEFT) : 0;
  let on = false;
  return ls.map((l, i) => {
    const t = bare(l), end = l.slice(t.length);
    if (/^(#|<)/.test(t)) on = t === LEFT && i >= from;
    return !on ? l : `${t === LEFT ? PLAN_OPEN : t === LEFT_SAYS ? PLAN_OPEN_SAYS : t.replace(/^(- F\d+: .*) — owner: ".*"$/, '$1')}${end}`;
  }).join('\n');
}
/** one line of that part; an example's id in a plan is read as its outcome (exampleCoverage), so it stands there without the dash */
export const leftLine = (f: Fault, words: string): string => `- ${f.id}: ${f.text} — owner: "${planSaid(words)}"`;
/** the owner's own words, as a plan holds them */
export const planSaid = (words: string): string => ownSaid(words).join('. ').replace(/"/g, "'").replace(/\bEX-(?=\d)/g, 'EX ');
/** A plan that is written anew keeps what the owner left in it: the lines that it does not have yet go into that part, which comes right after the tasks. */
export function withLeft(text: string, lines: string[]): string {
  const more = lines.filter((l) => !leftLines(text).includes(l)), ls = text.split('\n'), at = ls.indexOf(LEFT);
  if (more.length === 0) return text;
  if (at >= 0) ls.splice(at + 4, 0, ...more);
  else ls.splice(ls.includes(PLAN_OPEN) ? ls.indexOf(PLAN_OPEN) : ls.lastIndexOf('</tasks>') + 2, 0, LEFT, '', LEFT_SAYS, '', ...more, '');
  return ls.join('\n');
}
/** the plan without these lines of that part, and without the part when none is left in it */
function withoutLeft(text: string, gone: (l: string) => boolean): string {
  let on = false;
  const ls = text.split('\n').filter((l) => { if (/^(#|<)/.test(l)) on = l.replace(/\r$/, '') === LEFT; return !on || !gone(l.replace(/\r$/, '')); }), t = ls.join('\n');
  return leftLines(t).some((l) => /^- F\d+: /.test(l)) ? t : t.split(/^(?=[#<])/m).filter((p) => !/^.*/.exec(p)?.[0].startsWith(LEFT)).join('');
}
/** Into the plans as they are written now (`files`): what the owner left in the ones before (`was`), and what they said this time. One whose plan is no more goes into the first;
    a no to the screens is no fault of a plan. `over`: this one is mended, or to be mended after all; its line goes, or the builder reads two orders. */
export function keepLeft(files: Map<string, string>, was: Map<string, string>, said: { fault: Fault; words: string }[], over: (x: Fault) => boolean = () => false): void {
  const gone = (l: string): boolean => leftFaults('', `${LEFT}\n${l}`).some(over);
  for (const [f, t] of files) if (leftLines(t).some(gone)) files.set(f, withoutLeft(t, gone));
  const left = [...[...was].flatMap(([file, t]) => leftLines(t).filter((l) => /^- F\d+: /.test(l) && !gone(l)).map((l) => ({ file, l }))), ...said.filter((x) => was.has(x.fault.file)).map((x) => ({ file: x.fault.file, l: leftLine(x.fault, x.words) }))];
  for (const [i, f] of [...files.keys()].entries()) files.set(f, withLeft(files.get(f) as string, left.filter((x) => (files.has(x.file) ? x.file === f : i === 0)).map((x) => x.l)));
}
/**
 * An open fault may only go when a planner closed it or the owner left it. `was` = the open ones before a job that is no planner: each that is open in
 * no plan any more, in its own words, and that the owner did not leave, goes back into its plan (`now`). `gone` = plans that are no more, with what was open in them.
 */
export function reopened(pd: string, was: Fault[]): { files: { file: string; left: string; now: string; ids: string[] }[]; gone: { file: string; ids: string[] }[] } {
  const texts = new Map(readdirSync(pd).filter((f) => f.endsWith('-PLAN.md')).map((f) => [f, readFileSync(`${pd}/${f}`, 'utf8')])), files = [...new Set(was.map((x) => x.file))].sort();
  const open = [...texts.values()].flatMap(openLines), left = [...texts.values()].flatMap(leftLines), taken = new Set(open.map((l) => /^- (F\d+): /.exec(l)?.[1]));
  const lost = was.filter((x) => !open.some((l) => l.replace(/^- F\d+: /, '') === x.text) && !left.some((l) => l.startsWith(`- ${x.id}: ${x.text} — owner: `)));
  const of = (file: string): Fault[] => lost.filter((x) => x.file === file);
  return {
    gone: files.filter((f) => of(f).length > 0 && !texts.has(f)).map((f) => ({ file: f, ids: of(f).map((x) => x.id) })),
    files: files.filter((f) => of(f).length > 0 && texts.has(f)).map((file) => {
      const text = texts.get(file) as string, eol = text.includes('\r\n') ? '\r\n' : '\n', ls = text.split(/\r?\n/), at = ls.indexOf(PLAN_OPEN);
      // a job may have given the number to other words: the planner takes one answer for each
      const lines = of(file).map((x) => { let n = Number(x.id.slice(1)); while (taken.has(`F${n}`)) n++; taken.add(`F${n}`); return `- F${n}: ${x.text}`; });
      if (at >= 0) ls.splice(at + 1, 0, '', ...lines);
      else ls.splice(0, ls.length, ...text.trimEnd().split(/\r?\n/), '', PLAN_OPEN, '', ...lines, '');
      return { file, left: text, now: ls.join(eol), ids: of(file).map((x) => x.id) };
    }),
  };
}
/** Of the faults that were open (`was`), those that stand in no plan any more, and that the owner did not leave. */
export function stillGone(pd: string, was: Fault[]): Fault[] {
  const r = reopened(pd, was);
  return was.filter((f) => [...r.files, ...r.gone].some((x) => x.file === f.file && x.ids.includes(f.id)));
}
/** The same faults as they would go back today. A plan that is gone takes none: then the first one that is not built yet, for the planner looks where it belongs. */
export function backInto(pd: string, p: string, faults: Fault[]): ReturnType<typeof reopened>['files'] {
  const plans = readdirSync(pd).filter((f) => planFile(p, f)).sort(), other = plans.find((f) => !isFile(`${pd}/${f.replace(/PLAN\.md$/, 'SUMMARY.md')}`)) ?? plans[0];
  return other === undefined ? [] : reopened(pd, faults.map((f) => (plans.includes(f.file) ? f : { ...f, file: other }))).files;
}
/** A job took these out of their plan, and the plan is another one since: code cannot tell "mended" from "lost". Own words count as "mend it", and the planner gets them. */
export const goneAsks = (job: string, pd: string, faults: Fault[]): Ask[] => faults.map((f, i) => ({
  text: `An open fault of a plan is gone, and nobody can say for sure that it was mended${faults.length > 1 ? ` (${i + 1} of ${faults.length})` : ''}.\n${f.id}: ${f.text}\nIt stood open in ${f.file} before the job ${job}. That job took it out, which only the planner or you may do, and ${isFile(`${pd}/${f.file}`) ? 'somebody changed that plan since' : 'that plan is gone'}. What holds now?`,
  recommended: 1,
  options: [{ label: 'Mend it', effect: 'it stands open in the plan again, and the planner mends it before anything is built. Or say in your words how: the planner gets them' }, { label: 'It is closed', effect: 'the plan stays as it is now, and you are not asked about this again' }],
}));
/** the open faults of a plan, as their lines stand there */
function openLines(t: string): string[] {
  let on = false;
  return lf(t).split('\n').filter((l) => { if (/^(#|<)/.test(l)) on = l === PLAN_OPEN; return on && /^- F\d+: ./.test(l); });
}
