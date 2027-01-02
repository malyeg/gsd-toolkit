// src/foreman-open.ts — a plan that is written but not ready to build (planOpen, src/common.ts): its open faults as
// questions to the owner, and the owner's "leave it" written into the plan by code, so that no paid run is needed for
// that. docs/plan-foreman-part3.md, C. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman-2.test.ts.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { PLAN_OPEN, git, isFile, lf } from './common.ts';
import { foldedIn } from './group-review.ts';
import { flat, lastCommit, ledgerOf, OWNERS } from './planner.ts';
import type { Ask } from './questions.ts';

export type Fault = { file: string; id: string; text: string };
export const LEFT = '## Left as it is: the owner said so';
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

/** The plan file with its open faults left by the owner (`words` by id). A fault that has no word stays open: then the text is as it was. */
export function leftText(text: string, words: Map<string, string>): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', ls = text.split(/\r?\n/), out: string[] = [];
  if (!ls.includes(PLAN_OPEN)) return text;
  let on = false;
  for (const l of ls) {
    if (l === PLAN_OPEN) {
      on = true;
      out.push(LEFT, '', 'The last look at this plan found these. The owner read them and lets them be: build the plan as it says, and do not mend them on the way.', '');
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
