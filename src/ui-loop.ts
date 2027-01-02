// The limits on repeating checks (docs/plan-loop-limits.md).
// They decide who may start another repair. They never close a step: the gates
// in ui.ts, design-review.ts and gsd-core's verifier keep their own answers.
import { FITTED_NOWHERE, PLACES } from './spots.ts';
import { createHash } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { git, isFile } from './common.ts';
import { builtPlans, inspectReview, openRow, putOffRow, reviewRequired, settledText } from './design-review.ts';
import { domainToday } from './domain.ts';
import { frontmatterValues, isGapPlan } from './planning.ts';
import { relUnder } from './spawn.ts';
import { unseenChanges } from './ui-changes.ts';
import { uiAgree, uiCheckList, uiCheckState, uiFm, uiGates, uiLookAnswers, uiLookState } from './ui.ts';

/** repair rounds, and gap rounds, before the owner chooses */
export const ROUND_LIMIT = 2;

const text = (f: string): string => {
  try {
    return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
};
const uiFieldLine = (t: string, key: string): string => new RegExp(`^${key}:(.*)$`, 'm').exec(t)?.[1]?.trim() ?? '';
const auditRows = (dir: string, p: string): string[] =>
  (text(`${dir}/${p}-UX-AUDIT.md`).split(/^## Findings[ \t]*$/m)[1] ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
/** the bad look lines of the current capture: [`/rooms 375 R3`, what was written]; a later answer to the same line wins */
function badLines(dir: string, p: string): [string, string][] {
  const f = `${dir}/${p}-UI-LOOK.md`;
  if (uiFm(f, 'capture') === '' || uiFm(f, 'capture') !== uiFm(`${dir}/${p}-UI-CHECK.md`, 'capture')) return [];
  const last = new Map<string, [string, string]>();
  for (const a of uiLookAnswers(f)) {
    const [page, w, id, verdict, ...rest] = a.split('|');
    if (Buffer.byteLength(rest.join('|'), 'utf8') < 3) continue; // no answer, as in uiLookState
    last.set(`${page} ${w} ${id}`, [verdict ?? '', rest.join('|')]);
  }
  return [...last].filter(([, [verdict]]) => verdict === 'bad').map(([k, [, said]]) => [k, said]);
}

/** what the look and the live audit left open on the checked build, one short line each; an audit of another build says nothing about it */
export function openItems(dir: string, p: string): string[] {
  const audit = text(`${dir}/${p}-UX-AUDIT.md`);
  const check = `${dir}/${p}-UI-CHECK.md`;
  // the same pictures can come from other code: the audit's own record names the code it saw
  const code = /^source: code (.*)$/m.exec(audit)?.[1]?.trim() ?? '';
  const audited = uiFieldLine(audit, 'capture') === uiFm(check, 'capture') && (code === '' || code === JSON.stringify(uiFm(check, 'code')));
  return [
    ...badLines(dir, p).filter(([, said]) => !settledText(said)).map(([k, said]) => `${k}: ${said}`),
    ...(audited ? auditRows(dir, p) : []).filter(openRow).map((r) => r.split('|').slice(0, 4).map((c) => c.trim()).join(', ')),
  ];
}

/** what the owner has to see at the yes: put-off findings (medium or worse) and settled bad look lines */
export function putOffItems(dir: string, p: string): string[] {
  return [
    ...badLines(dir, p).filter(([, said]) => settledText(said)).map(([k, said]) => `${k}: ${said}`),
    ...auditRows(dir, p).filter(putOffRow),
  ];
}
/** the digest of putOffItems; '' = nothing was put off */
export function putOffDigest(dir: string, p: string): string {
  const items = putOffItems(dir, p);
  return items.length ? createHash('sha256').update(JSON.stringify(items)).digest('hex') : '';
}

/** what a design review put off (medium or worse): the owner sees it at the yes to the screens */
export function designPutOff(dir: string, p: string): string[] {
  const t = text(`${dir}/${p}-DESIGN-REVIEW.md`);
  // a review from before the marks could put nothing off
  return /^marks:/m.test(t) ? (t.split(/^## Findings[ \t]*$/m)[1] ?? '').split('\n').map((l) => l.trim()).filter(putOffRow) : [];
}
/** the digest of designPutOff; '' = nothing was put off */
export function designPutOffDigest(dir: string, p: string): string {
  const items = designPutOff(dir, p);
  return items.length ? createHash('sha256').update(JSON.stringify(items)).digest('hex') : '';
}

// ── what was on the sheet at the yes ────────────────────────────────────────
/** The lines of the visual review that call something serious. It has no fixed form, so a line counts unless all it says is that there is none. */
export function seriousInReview(dir: string, p: string): string[] {
  const none = /\b(?:no|not a|without|zero|0)\s+(?:\w+\s+)?(?:blocker|critical)s?\b|\b(?:blocker|critical)s?\b[*\s]*[:|=]\s*(?:0|none|no)\b/gi;
  // "Critical paths: all fine" names what was looked at; anything else said about them counts
  const fine = /^[-*\d.\s|]*critical\s+(?:user\s+)?(?:paths?|flows?|journeys?|jobs?|screens?|pages?|tasks?|actions?)[*\s]*[:|][*\s]*(?:all\s+)?(?:fine|ok|okay|good|pass|passed|works?|working|covered|clear)[.\s|*]*$/i;
  return [...new Set(text(`${dir}/${p}-UI-REVIEW.md`).split('\n').map((l) => l.trim()).filter((l) => !fine.test(l)).filter((l) => /\bblocker|\bcritical\b/i.test(l.replace(none, ''))))];
}
/** check | page | width | target stay whole; of the message only its numbers go, and the reason stays */
const waivedKey = (x: string): string => {
  const c = x.split(' | '), said = c.slice(4).join(' | '), at = said.lastIndexOf(' — waived: ');
  return at < 0 ? x : [...c.slice(0, 4), said.slice(0, at).replace(/\d+(?:[.,]\d+)*/g, '#') + said.slice(at)].join(' | ');
};
/** Every point the sheet shows the owner beside the pictures, with a key that stays the same from run to run. */
function sheetPoints(dir: string, p: string): { key: string; text: string; /** its key in a yes from before */ old?: string }[] {
  const check = `${dir}/${p}-UI-CHECK.md`;
  return [
    ...putOffItems(dir, p).map((x) => {
      const c = x.split('|').map((y) => y.trim());
      // a row of the audit without its evidence: a retest told anew is the same point
      return { key: c.length >= 9 ? c.filter((_, i) => i !== 4).join('|') : x.trim(), text: x };
    }),
    ...seriousInReview(dir, p).map((x) => ({ key: `review|${x}`, text: `the visual review: ${x}` })),
    ...unseenChanges(dir, p).map((x) => ({ key: `no picture|${x.file}|${x.blob}|${x.words}`, text: `in no picture: ${x.file}: ${x.words}` })),
    // the mark is the point, not the values that it held today
    ...uiCheckList(check, 'Not compared').map((x) => ({ key: `Not compared|${x.replace(PLACES, '')}`, text: `not compared, because it changes by itself: ${x}` })),
    ...uiCheckList(check, FITTED_NOWHERE).map((x) => ({ key: `Not compared|${x}`, text: `marked as changing by itself, but it fitted nowhere, so it is compared: ${x}` })),
    // what was waived is the finding at its place: 3.9:1 today and 4.1:1 tomorrow are one point
    ...uiCheckList(check, 'Waived').map((x) => ({ key: `Waived|${waivedKey(x)}`, text: `waived: ${x}`, old: `Waived|${x}` })),
    ...uiCheckList(check, 'Not checked').map((x) => ({ key: `Not checked|${x}`, text: `not checked: ${x}` })),
  ];
}
const pointHash = (key: string): string => createHash('sha256').update(key).digest('hex').slice(0, 16);
/** the `listed:` line of the approval */
export const sheetListed = (dir: string, p: string): string => sheetPoints(dir, p).map((x) => pointHash(x.key)).join(' ') || 'none';
/** the points that are not in that line */
export function newOnSheet(dir: string, p: string, listed: string): string[] {
  const known = new Set(listed.split(' '));
  return sheetPoints(dir, p).filter((x) => !known.has(pointHash(x.key)) && !(x.old !== undefined && known.has(pointHash(x.old)))).map((x) => x.text);
}

// ── the record of repairs: <P>-UI-ROUNDS.md ─────────────────────────────────
// repair: <n> | <date> | <capture> | <code> | <who allowed it, or -> | <what was open>
// yes: <date> | <capture>          the owner's yes to the screens ends the count
const roundsFile = (dir: string, p: string): string => `${dir}/${p}-UI-ROUNDS.md`;
function repairs(dir: string, p: string): string[][] {
  let out: string[][] = [];
  for (const l of text(roundsFile(dir, p)).split('\n')) {
    if (l.startsWith('yes:')) out = [];
    else if (l.startsWith('repair:')) out.push(l.slice(7).split('|').map((c) => c.trim()));
  }
  return out;
}
export const repairsUsed = (dir: string, p: string): number => repairs(dir, p).length;
const build = (dir: string, p: string): string =>
  ['capture', 'code'].map((k) => uiFm(`${dir}/${p}-UI-CHECK.md`, k) || '-').join(' | ');
/** true when a repair of the build the last check saw is already recorded */
export function repairRecorded(dir: string, p: string): boolean {
  const last = repairs(dir, p).at(-1);
  return last !== undefined && `${last[2]} | ${last[3]}` === build(dir, p);
}
export function recordRepair(dir: string, p: string, by: string): void {
  const f = roundsFile(dir, p);
  const cell = (s: string): string => s.replace(/[|\s]+/g, ' ').trim();
  if (!isFile(f)) writeFileSync(f, `# Repair rounds of the screens\n\nWritten by gsdt-ui repair. After ${ROUND_LIMIT} rounds the owner chooses.\n\n`);
  const ids = openItems(dir, p).map((x) => cell(x.split(/[:,]/)[0]!));
  appendFileSync(f, `repair: ${repairsUsed(dir, p) + 1} | ${domainToday()} | ${build(dir, p)} | ${cell(by) || '-'} | ${ids.join(', ')}\n`);
}
export function recordYes(dir: string, p: string): void {
  if (repairsUsed(dir, p) > 0) appendFileSync(roundsFile(dir, p), `yes: ${domainToday()} | ${uiFm(`${dir}/${p}-UI-CHECK.md`, 'capture')}\n`);
}
/** before a new check: the build changed after a judgment that left something open, and nobody recorded the repair */
export function recordUnasked(repo: string, dir: string, p: string): boolean {
  if (uiCheckState(repo, dir, p) !== 'stale' || repairRecorded(dir, p) || openItems(dir, p).length === 0) return false;
  recordRepair(dir, p, 'not asked first');
  return true;
}
/** why a repair cannot start yet: both reports of the checked build come first, so one repair covers everything; '' = ready */
export function repairWaits(repo: string, dir: string, p: string, n: string): string {
  const look = uiLookState(repo, dir, p);
  if (look !== 'bad' && look !== 'complete') return `finish the look first (${look}), so one repair covers everything: gsdt-ui look ${n}`;
  const audit = reviewRequired(dir, p) && uiGates(repo) !== 'off' ? inspectReview(repo, dir, p, 'audit') : null;
  if (audit !== null && audit.problem !== '' && !audit.finding) return `finish the live audit of this build first, so one repair covers everything: ${audit.problem}`;
  return '';
}
/** the owner's stop for a step with something open, '' while a repair may start or a report is not finished */
export function repairStop(repo: string, dir: string, p: string, n: string): string {
  const open = openItems(dir, p);
  if (open.length === 0 || repairsUsed(dir, p) < ROUND_LIMIT || repairRecorded(dir, p) || repairWaits(repo, dir, p, n) !== '') return '';
  return `${ROUND_LIMIT} repair rounds are used. Change nothing. Show the owner what is left, in plain words, each with your pick — ${open.join('; ')}. `
    + `For each: one more round (gsdt-ui repair ${n} --by "<who: their words>"), a to-do when this phase did not cause it and it is not critical, or accept it. Only on the owner's word`;
}

// ── the changed words are agreed once, with the final pictures ──────────────
/** true when only the words of <P>-UI-SPEC.md (and DESIGN.md, changed by the build) wait for a comparison or a yes, and nothing is left to plan, build or verify */
export function uiAgreeLate(repo: string, dir: string, p: string): boolean {
  const { done, total } = builtPlans(dir, p);
  if (total === 0 || done < total) return false;
  const status = uiFm(`${dir}/${p}-VERIFICATION.md`, 'status');
  if (status !== 'passed' && status !== 'human_needed') return false;
  const agreed = uiAgree(repo, dir, p, true);
  if (agreed.state !== 'ok' && agreed.state !== 'changed') return false;
  const review = reviewRequired(dir, p) ? inspectReview(repo, dir, p, 'validate') : null;
  if (review !== null && review.problem !== '' && review.late === '') return false;
  return agreed.open || (review !== null && review.problem !== '');
}
/** Why the owner cannot be asked for the yes to the screens yet: the design review saw another text ('' = nothing). gsdt-ui agree refuses for the same reason, so the review comes first. */
export function agreeWaits(repo: string, dir: string, p: string): string {
  if (!reviewRequired(dir, p) || uiGates(repo) === 'off') return '';
  const review = inspectReview(repo, dir, p, 'validate');
  return review.late === 'design' ? '' : review.problem; // DESIGN.md changed by the build is compared after it
}
/** true when the design review can wait: DESIGN.md changed since the build started, or the words above. It stays open: approval and a strict finish ask for it */
export function designReviewLate(repo: string, dir: string, p: string): boolean {
  return inspectReview(repo, dir, p, 'validate').late === 'design' || uiAgreeLate(repo, dir, p);
}

// ── gap rounds ──────────────────────────────────────────────────────────────
/**
 * How many reports with gaps were answered by a gap plan. Counted by the reports, so several
 * plans or commits of one round count once, and plans made after UAT not at all. Squashed
 * history counts too few: the stop then comes later, never too early.
 */
export function gapRounds(repo: string, dir: string, p: string): number {
  const rel = relUnder(repo, dir);
  const report = `${rel}/${p}-VERIFICATION.md`;
  const log = git(repo, ['-c', 'core.quotePath=false', '--literal-pathspecs', 'log', '--reverse', '--format=@%H', '--name-status', '--no-renames', '--', rel]);
  if (log.status !== 0) return 0;
  let rounds = 0;
  let waiting = false;
  const answer = (): void => {
    if (waiting) rounds++;
    waiting = false;
  };
  const seen = new Set<string>();
  for (const part of log.stdout.split(/^@/m).filter(Boolean)) {
    const [sha = '', ...files] = part.split('\n').filter(Boolean);
    const at = (f: string): string => git(repo, ['show', `${sha}:${f}`]).stdout;
    const changed = files.map((l) => l.split('\t')).filter(([s]) => s !== 'D').map(([, f = '']) => f);
    for (const f of changed) {
      if (!f.startsWith(`${rel}/${p}-`) || !f.endsWith('-PLAN.md') || seen.has(f)) continue;
      seen.add(f);
      if (isGapPlan(at(f))) answer();
    }
    if (changed.includes(report)) waiting = frontmatterValues(at(report).split('\n')).get('status') === 'gaps_found';
  }
  const fresh = readdirSync(dir).filter((x) => x.startsWith(`${p}-`) && x.endsWith('-PLAN.md') && !seen.has(`${rel}/${x}`));
  if (fresh.some((x) => isGapPlan(text(`${dir}/${x}`)))) answer();
  return rounds;
}
/** how a gap is left out of the phase, on the owner's word only */
export const LEAVE_GAP = "write the owner's decision into the promise of the plan that made it, save a to-do, then a fresh gsd-verifier checks the phase again and writes the report";
/** the owner's stop when verification still finds gaps after the allowance, '' before */
export function gapStop(repo: string, dir: string, p: string, n: string): string {
  if (gapRounds(repo, dir, p) < ROUND_LIMIT) return '';
  return `${ROUND_LIMIT} gap rounds are used and ${p}-VERIFICATION.md still reports gaps. Change nothing. Show the owner each gap in plain words with your pick. `
    + `One more round: /gsd-plan-phase ${n} --gaps, then /gsd-execute-phase ${n} --gaps-only. Leave it out of this phase: ${LEAVE_GAP}. Only on the owner's word; nobody edits the report's status`;
}
